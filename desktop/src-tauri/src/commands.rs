use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;

use portable_pty::PtySize;

use tauri::ipc::Channel;
use tauri::{AppHandle, State};
use uuid::Uuid;

use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::models::{
    Analytics, Bootstrap, CommandRequest, QueueConfig, RunEvent, RunRecord, RunRequest,
    RuntimeInfo, ScriptDetail, ScriptMeta, TerminalEvent, TerminalOpenRequest,
    TerminalSessionInfo,
};
use crate::runner::{self, RunSpec};
use crate::security::{hash_password, verify_password};
use crate::state::AppState;
use crate::terminal;
use crate::workspace::{
    self, create_workspace_dir, detect_bash, detect_shell, ensure_script_extension,
    list_scripts, prepare_script_command, prepare_shell_command, resolve_rel, seed_workspace,
    ShellChoice, SCRIPT_EXTENSIONS,
};

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

fn load_scripts(state: &AppState) -> AppResult<Vec<ScriptMeta>> {
    let workspace = state.workspace_path();
    if !workspace.is_dir() {
        return Ok(Vec::new());
    }
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::msg("Database is unavailable"))?;
    let favorites = db.favorites()?;
    let locked: std::collections::HashSet<String> = db.locked_paths()?.into_keys().collect();
    Ok(list_scripts(&workspace, &favorites, &locked))
}

fn find_meta(state: &AppState, clean: &str) -> AppResult<ScriptMeta> {
    load_scripts(state)?
        .into_iter()
        .find(|s| s.path == clean)
        .ok_or_else(|| AppError::NotFound(format!("Script not found: {clean}")))
}

fn build_runtime(state: &AppState) -> RuntimeInfo {
    let shell = detect_shell();
    let bash = detect_bash().map(|p| p.to_string_lossy().to_string());
    let workspace = state.workspace_path();
    RuntimeInfo {
        platform: std::env::consts::OS.to_string(),
        os_label: match std::env::consts::OS {
            "windows" => "Windows".into(),
            "macos" => "macOS".into(),
            "linux" => "Linux".into(),
            other => other.to_string(),
        },
        shell: shell.label,
        shell_path: Some(shell.path),
        bash_path: bash,
        workspace_path: workspace.to_string_lossy().to_string(),
        default_workspace_path: state
            .default_workspace
            .to_string_lossy()
            .to_string(),
        needs_workspace_setup: state.needs_workspace_setup(),
        data_dir: state.data_dir.to_string_lossy().to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

pub fn build_bootstrap(state: &AppState) -> AppResult<Bootstrap> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::msg("Database is unavailable"))?;
    let favorites = db.favorites()?;
    let locked: std::collections::HashSet<String> = db.locked_paths()?.into_keys().collect();
    let workspace = state.workspace_path();
    let scripts = if workspace.is_dir() {
        list_scripts(&workspace, &favorites, &locked)
    } else {
        Vec::new()
    };
    let folders = if workspace.is_dir() {
        workspace::list_folders(&workspace)
    } else {
        Vec::new()
    };
    drop(db);
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::msg("Database is unavailable"))?;
    let runs = db.list_runs(300)?;
    let analytics = db.analytics()?;
    let queue = load_queue(&db, &workspace);
    drop(db);
    Ok(Bootstrap {
        runtime: build_runtime(state),
        scripts,
        folders,
        runs,
        analytics,
        queue,
    })
}

async fn verify_password_async(hash: String, password: String) -> bool {
    tokio::task::spawn_blocking(move || verify_password(&hash, &password))
        .await
        .unwrap_or(false)
}

async fn hash_password_async(password: String) -> AppResult<String> {
    tokio::task::spawn_blocking(move || hash_password(&password))
        .await
        .map_err(|e| AppError::msg(format!("Password hashing failed: {e}")))?
}

const MAX_ENV_VARS: usize = 64;
const MAX_ENV_KEY_CHARS: usize = 64;
const MAX_ENV_VALUE_CHARS: usize = 8_000;
const MAX_ENV_TOTAL_CHARS: usize = 16_000;
const MAX_QUEUE_STEPS: usize = 100;
const MAX_ARGS_TEMPLATE_CHARS: usize = 10_000;

fn is_valid_env_key(key: &str) -> bool {
    let mut chars = key.chars();
    match chars.next() {
        Some(c) if c.is_ascii_alphabetic() || c == '_' => {}
        _ => return false,
    }
    chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// Shared Exe Queue variables are passed to child processes as environment
/// variables, so validate names and sizes before they cross the process boundary.
fn validate_env_map(env: &BTreeMap<String, String>) -> AppResult<()> {
    if env.len() > MAX_ENV_VARS {
        return Err(AppError::msg(format!(
            "Too many shared variables (maximum {MAX_ENV_VARS})"
        )));
    }
    let mut total_chars = 0usize;
    for (key, value) in env {
        if key.chars().count() > MAX_ENV_KEY_CHARS || !is_valid_env_key(key) {
            return Err(AppError::msg(format!(
                "Invalid variable name '{key}'. Use letters, numbers, and underscores, starting with a letter or underscore."
            )));
        }
        if value.contains('\0') {
            return Err(AppError::msg(format!(
                "Variable '{key}' contains a null character"
            )));
        }
        let chars = value.chars().count();
        if chars > MAX_ENV_VALUE_CHARS {
            return Err(AppError::msg(format!(
                "Variable '{key}' is too long (maximum {MAX_ENV_VALUE_CHARS} characters)"
            )));
        }
        total_chars += chars;
        if total_chars > MAX_ENV_TOTAL_CHARS {
            return Err(AppError::msg(format!(
                "Shared variables are too large (maximum {MAX_ENV_TOTAL_CHARS} characters in total)"
            )));
        }
    }
    Ok(())
}

fn validate_queue_config(queue: &QueueConfig) -> AppResult<()> {
    if queue.steps.len() > MAX_QUEUE_STEPS {
        return Err(AppError::msg(format!(
            "An Exe Queue can contain at most {MAX_QUEUE_STEPS} steps"
        )));
    }
    let mut step_ids = HashSet::new();
    for (index, step) in queue.steps.iter().enumerate() {
        let label = index + 1;
        if step.id.trim().is_empty() {
            return Err(AppError::msg(format!("Queue step {label} is missing an id")));
        }
        if !step_ids.insert(step.id.as_str()) {
            return Err(AppError::msg(format!(
                "Queue step {label} has a duplicate id"
            )));
        }
        if step.script_path.trim().is_empty() {
            return Err(AppError::msg(format!(
                "Queue step {label} has no script attached"
            )));
        }
        if step.args_template.chars().count() > MAX_ARGS_TEMPLATE_CHARS {
            return Err(AppError::msg(format!(
                "Arguments for queue step {label} are too long"
            )));
        }
        let capture = step.capture_key.trim();
        if !capture.is_empty()
            && (capture.chars().count() > MAX_ENV_KEY_CHARS || !is_valid_env_key(capture))
        {
            return Err(AppError::msg(format!(
                "Queue step {label} has an invalid capture variable name '{capture}'"
            )));
        }
        if !step.x.is_finite() || !step.y.is_finite() {
            return Err(AppError::msg(format!(
                "Queue step {label} has an invalid canvas position"
            )));
        }
    }
    let mut variable_ids = HashSet::new();
    let mut variable_keys = HashSet::new();
    let mut env = BTreeMap::new();
    for variable in &queue.variables {
        if variable.id.trim().is_empty() {
            return Err(AppError::msg("A shared variable is missing an id"));
        }
        if !variable_ids.insert(variable.id.as_str()) {
            return Err(AppError::msg("Shared variables have duplicate ids"));
        }
        if !variable_keys.insert(variable.key.as_str()) {
            return Err(AppError::msg(format!(
                "Shared variable '{}' is defined more than once",
                variable.key
            )));
        }
        if !variable.x.is_finite() || !variable.y.is_finite() {
            return Err(AppError::msg(format!(
                "Shared variable '{}' has an invalid canvas position",
                variable.key
            )));
        }
        env.insert(variable.key.clone(), variable.value.clone());
    }
    validate_env_map(&env)
}

fn validate_queue_paths(workspace: &Path, queue: &QueueConfig) -> AppResult<()> {
    for step in &queue.steps {
        resolve_rel(workspace, &step.script_path)?;
    }
    Ok(())
}

fn queue_setting_key(workspace: &Path) -> String {
    format!("exe_queue::{}", workspace.to_string_lossy())
}

fn load_queue(db: &Database, workspace: &Path) -> QueueConfig {
    db.get_setting(&queue_setting_key(workspace))
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<QueueConfig>(&raw).ok())
        .unwrap_or_default()
}

fn lock_for(state: &AppState, clean: &str) -> AppResult<Option<String>> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::msg("Database is unavailable"))?;
    Ok(db.lock_hash(clean)?)
}

async fn authorize_if_locked(
    state: &AppState,
    clean: &str,
    password: Option<&str>,
    action: &str,
) -> AppResult<()> {
    if let Some(hash) = lock_for(state, clean)? {
        let Some(password) = password else {
            return Err(AppError::Locked(format!(
                "This script is locked. Enter its password to {action}."
            )));
        };
        if !verify_password_async(hash, password.to_string()).await {
            return Err(AppError::Locked(format!(
                "Incorrect password. Enter it again to {action}."
            )));
        }
    }
    Ok(())
}

#[tauri::command]
pub fn bootstrap(state: State<'_, AppState>) -> AppResult<Bootstrap> {
    build_bootstrap(&state)
}

#[tauri::command]
pub fn refresh_scripts(state: State<'_, AppState>) -> AppResult<Vec<ScriptMeta>> {
    load_scripts(&state)
}

#[tauri::command]
pub fn list_folders(state: State<'_, AppState>) -> AppResult<Vec<String>> {
    let workspace = state.workspace_path();
    if !workspace.is_dir() {
        return Ok(Vec::new());
    }
    Ok(workspace::list_folders(&workspace))
}

#[tauri::command]
pub fn create_folder(state: State<'_, AppState>, path: String) -> AppResult<String> {
    let workspace = state.workspace_path();
    workspace::create_folder(&workspace, &path)
}

#[tauri::command]
pub async fn read_script(
    state: State<'_, AppState>,
    path: String,
    password: Option<String>,
) -> AppResult<ScriptDetail> {
    let workspace = state.workspace_path();
    let (clean, full) = resolve_rel(&workspace, &path)?;
    let meta = find_meta(&state, &clean)?;
    if meta.is_locked {
        let Some(password) = password else {
            return Err(AppError::Locked(
                "This script is locked. Enter its password to open it.".into(),
            ));
        };
        let Some(hash) = lock_for(&state, &clean)? else {
            return Err(AppError::Locked("Lock state changed. Try again.".into()));
        };
        if !verify_password_async(hash, password).await {
            return Err(AppError::Locked(
                "Incorrect password. Enter it again to open this script.".into(),
            ));
        }
    }
    let content = workspace::read_text_file(&full)?;
    Ok(ScriptDetail { meta, content })
}

#[tauri::command]
pub async fn save_script(
    state: State<'_, AppState>,
    path: String,
    content: String,
    password: Option<String>,
) -> AppResult<ScriptMeta> {
    let workspace = state.workspace_path();
    let (clean, full) = resolve_rel(&workspace, &path)?;
    ensure_script_extension(&full)?;
    if !full.is_file() {
        return Err(AppError::NotFound(format!("Script not found: {clean}")));
    }
    authorize_if_locked(&state, &clean, password.as_deref(), "save it").await?;
    fs::write(&full, content)?;
    find_meta(&state, &clean)
}

fn starter_content(path: &Path) -> String {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "ps1" => "# Requires PowerShell\n$ErrorActionPreference = 'Stop'\n\nWrite-Host 'Hello from bashmanager'\n".into(),
        "bat" => "@echo off\r\nsetlocal\r\necho Hello from bashmanager\r\n".into(),
        "cmd" => "@echo off\r\necho Hello from bashmanager\r\n".into(),
        "fish" => "#!/usr/bin/env fish\n\necho 'Hello from bashmanager'\n".into(),
        "zsh" => "#!/usr/bin/env zsh\nset -euo pipefail\n\necho 'Hello from bashmanager'\n".into(),
        _ => "#!/usr/bin/env bash\nset -euo pipefail\n\necho 'Hello from bashmanager'\n".into(),
    }
}

#[tauri::command]
pub fn create_script(
    state: State<'_, AppState>,
    path: String,
    content: Option<String>,
) -> AppResult<ScriptDetail> {
    let workspace = state.workspace_path();
    let (clean, full) = resolve_rel(&workspace, &path)?;
    let ext = full
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !SCRIPT_EXTENSIONS.contains(&ext.as_str()) {
        return Err(AppError::InvalidPath(format!(
            "Choose a script extension: {}",
            SCRIPT_EXTENSIONS.join(", ")
        )));
    }
    if full.exists() {
        return Err(AppError::AlreadyExists(format!(
            "A script already exists at {clean}"
        )));
    }
    if let Some(parent) = full.parent() {
        fs::create_dir_all(parent)?;
    }
    let body = content.unwrap_or_else(|| starter_content(&full));
    fs::write(&full, body)?;
    let meta = find_meta(&state, &clean)?;
    let text = workspace::read_text_file(&full)?;
    Ok(ScriptDetail { meta, content: text })
}

#[tauri::command]
pub async fn delete_script(
    state: State<'_, AppState>,
    path: String,
    password: Option<String>,
) -> AppResult<()> {
    let workspace = state.workspace_path();
    let (clean, full) = resolve_rel(&workspace, &path)?;
    if !full.is_file() {
        return Err(AppError::NotFound(format!("Script not found: {clean}")));
    }
    authorize_if_locked(&state, &clean, password.as_deref(), "delete it").await?;
    fs::remove_file(&full)?;
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::msg("Database is unavailable"))?;
    db.delete_script_metadata(&clean)?;
    Ok(())
}

#[tauri::command]
pub async fn rename_script(
    state: State<'_, AppState>,
    old_path: String,
    new_path: String,
    password: Option<String>,
) -> AppResult<ScriptMeta> {
    let workspace = state.workspace_path();
    let (clean_old, full_old) = resolve_rel(&workspace, &old_path)?;
    let (clean_new, full_new) = resolve_rel(&workspace, &new_path)?;
    ensure_script_extension(&full_new)?;
    if !full_old.is_file() {
        return Err(AppError::NotFound(format!("Script not found: {clean_old}")));
    }
    if full_new.exists() {
        return Err(AppError::AlreadyExists(format!(
            "A script already exists at {clean_new}"
        )));
    }
    authorize_if_locked(&state, &clean_old, password.as_deref(), "rename it").await?;
    if let Some(parent) = full_new.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::rename(&full_old, &full_new)?;
    {
        let db = state
            .db
            .lock()
            .map_err(|_| AppError::msg("Database is unavailable"))?;
        db.rename_script_metadata(&clean_old, &clean_new)?;
    }
    find_meta(&state, &clean_new)
}

#[tauri::command]
pub fn toggle_favorite(state: State<'_, AppState>, path: String) -> AppResult<bool> {
    let workspace = state.workspace_path();
    let (clean, full) = resolve_rel(&workspace, &path)?;
    if !full.is_file() {
        return Err(AppError::NotFound(format!("Script not found: {clean}")));
    }
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::msg("Database is unavailable"))?;
    let favorites = db.favorites()?;
    let next = !favorites.contains(&clean);
    db.set_favorite(&clean, next)?;
    Ok(next)
}

#[tauri::command]
pub async fn set_lock(
    state: State<'_, AppState>,
    path: String,
    password: String,
) -> AppResult<ScriptMeta> {
    let workspace = state.workspace_path();
    let (clean, full) = resolve_rel(&workspace, &path)?;
    if !full.is_file() {
        return Err(AppError::NotFound(format!("Script not found: {clean}")));
    }
    if lock_for(&state, &clean)?.is_some() {
        return Err(AppError::msg(
            "This script is already locked. Remove the existing lock first.",
        ));
    }
    let hash = hash_password_async(password).await?;
    {
        let db = state
            .db
            .lock()
            .map_err(|_| AppError::msg("Database is unavailable"))?;
        db.set_lock(&clean, &hash)?;
    }
    find_meta(&state, &clean)
}

#[tauri::command]
pub async fn remove_lock(
    state: State<'_, AppState>,
    path: String,
    password: String,
) -> AppResult<ScriptMeta> {
    let workspace = state.workspace_path();
    let (clean, full) = resolve_rel(&workspace, &path)?;
    if !full.is_file() {
        return Err(AppError::NotFound(format!("Script not found: {clean}")));
    }
    let Some(hash) = lock_for(&state, &clean)? else {
        return Err(AppError::msg("This script is not locked"));
    };
    if !verify_password_async(hash, password).await {
        return Err(AppError::Locked(
            "Incorrect password. Enter it again to remove the lock.".into(),
        ));
    }
    {
        let db = state
            .db
            .lock()
            .map_err(|_| AppError::msg("Database is unavailable"))?;
        db.remove_lock(&clean)?;
    }
    find_meta(&state, &clean)
}

#[tauri::command]
pub fn save_queue(state: State<'_, AppState>, queue: QueueConfig) -> AppResult<()> {
    validate_queue_config(&queue)?;
    let workspace = state.workspace_path();
    validate_queue_paths(&workspace, &queue)?;
    let raw = serde_json::to_string(&queue)
        .map_err(|e| AppError::msg(format!("Could not serialize Exe Queue: {e}")))?;
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::msg("Database is unavailable"))?;
    db.set_setting(&queue_setting_key(&workspace), &raw)?;
    Ok(())
}

#[tauri::command]
pub fn set_workspace(state: State<'_, AppState>, path: String) -> AppResult<Bootstrap> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err(AppError::InvalidPath("Workspace path cannot be empty".into()));
    }
    let candidate = PathBuf::from(trimmed);
    if !candidate.is_absolute() {
        return Err(AppError::InvalidPath(
            "Workspace path must be an absolute folder path".into(),
        ));
    }
    if candidate.exists() && !candidate.is_dir() {
        return Err(AppError::InvalidPath(
            "Workspace path is not a folder".into(),
        ));
    }
    let is_first_setup = state.needs_workspace_setup();
    let is_suggested = candidate == state.default_workspace;
    let was_empty = !candidate.exists()
        || fs::read_dir(&candidate)
            .map(|mut it| it.next().is_none())
            .unwrap_or(true);
    create_workspace_dir(&candidate)?;
    if is_first_setup && is_suggested && was_empty {
        let _ = seed_default_workspace(&candidate);
    }
    terminal::close_all_terminals(&state);
    {
        let mut slot = state
            .workspace
            .lock()
            .map_err(|_| AppError::msg("Workspace state is unavailable"))?;
        *slot = candidate.clone();
    }
    {
        let db = state
            .db
            .lock()
            .map_err(|_| AppError::msg("Database is unavailable"))?;
        db.set_setting("workspace", &candidate.to_string_lossy())?;
    }
    state.mark_workspace_configured();
    build_bootstrap(&state)
}

#[tauri::command]
pub fn open_workspace_folder(state: State<'_, AppState>) -> AppResult<()> {
    let workspace = state.workspace_path();
    if !workspace.is_dir() {
        return Err(AppError::NotFound("Workspace folder does not exist".into()));
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        Command::new("explorer.exe")
            .arg(&workspace)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open").arg(&workspace).spawn()?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open").arg(&workspace).spawn()?;
    }
    Ok(())
}

#[tauri::command]
pub async fn run_script(
    state: State<'_, AppState>,
    request: RunRequest,
    on_event: Channel<RunEvent>,
) -> AppResult<RunRecord> {
    let workspace = state.workspace_path();
    let (clean, full) = resolve_rel(&workspace, &request.path)?;
    if !full.is_file() {
        return Err(AppError::NotFound(format!("Script not found: {clean}")));
    }
    validate_env_map(&request.env)?;
    authorize_if_locked(
        &state,
        &clean,
        request.password.as_deref(),
        "run it",
    )
    .await?;
    let prepared = prepare_script_command(&workspace, &clean, &full, &request.args)?;
    let cwd = full
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| workspace.clone());
    let run_id = if request.run_id.trim().is_empty() {
        Uuid::new_v4().to_string()
    } else {
        request.run_id
    };
    let spec = RunSpec {
        run_id,
        kind: "script".into(),
        target: clean.clone(),
        title: clean,
        command: prepared.display,
        args: request.args,
        program: prepared.program,
        argv: prepared.args,
        cwd,
        shell_label: prepared.shell_label,
        env: request.env,
        interactive: request.interactive,
    };
    runner::execute_run(&state, spec, on_event).await
}

#[tauri::command]
pub async fn run_command(
    state: State<'_, AppState>,
    request: CommandRequest,
    on_event: Channel<RunEvent>,
) -> AppResult<RunRecord> {
    let command_text = request.command.trim().to_string();
    if command_text.is_empty() {
        return Err(AppError::msg("Enter a command to run"));
    }
    let workspace = state.workspace_path();
    let cwd = match request.cwd.as_deref() {
        Some(cwd) if !cwd.trim().is_empty() => {
            let (_, full) = resolve_rel(&workspace, cwd)?;
            if !full.is_dir() {
                return Err(AppError::InvalidPath(format!(
                    "Working directory does not exist: {cwd}"
                )));
            }
            full
        }
        _ => workspace,
    };
    let shell: ShellChoice = detect_shell();
    let prepared = prepare_shell_command(&shell, &command_text);
    let short_title: String = command_text.chars().take(64).collect();
    let run_id = if request.run_id.trim().is_empty() {
        Uuid::new_v4().to_string()
    } else {
        request.run_id
    };
    let spec = RunSpec {
        run_id,
        kind: "command".into(),
        target: cwd.to_string_lossy().to_string(),
        title: short_title,
        command: command_text,
        args: Vec::new(),
        program: prepared.program,
        argv: prepared.args,
        cwd,
        shell_label: prepared.shell_label,
        env: BTreeMap::new(),
        interactive: false,
    };
    runner::execute_run(&state, spec, on_event).await
}

#[tauri::command]
pub fn write_run_input(
    state: State<'_, AppState>,
    run_id: String,
    data: String,
) -> AppResult<()> {
    let mut pty_runs = state
        .pty_runs
        .lock()
        .map_err(|_| AppError::msg("Terminal registry is unavailable"))?;
    let run = pty_runs
        .get_mut(&run_id)
        .ok_or_else(|| AppError::msg("This run is no longer accepting input"))?;
    run.writer
        .write_all(data.as_bytes())
        .map_err(|e| AppError::msg(format!("Could not send input to process: {e}")))?;
    run.writer
        .flush()
        .map_err(|e| AppError::msg(format!("Could not flush process input: {e}")))?;
    Ok(())
}

#[tauri::command]
pub fn resize_run(
    state: State<'_, AppState>,
    run_id: String,
    cols: u16,
    rows: u16,
) -> AppResult<()> {
    let pty_runs = state
        .pty_runs
        .lock()
        .map_err(|_| AppError::msg("Terminal registry is unavailable"))?;
    let Some(run) = pty_runs.get(&run_id) else {
        return Ok(());
    };
    run.master
        .resize(PtySize {
            rows: rows.max(4),
            cols: cols.max(20),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| AppError::msg(format!("Could not resize process terminal: {e}")))?;
    Ok(())
}

#[tauri::command]
pub fn cancel_run(state: State<'_, AppState>, run_id: String) -> AppResult<bool> {
    let sender = {
        let mut active = state
            .active_runs
            .lock()
            .map_err(|_| AppError::msg("Run registry is unavailable"))?;
        active.remove(&run_id)
    };
    if let Some(sender) = sender {
        let _ = sender.send(());
        Ok(true)
    } else {
        Ok(false)
    }
}

#[tauri::command]
pub fn list_runs(state: State<'_, AppState>, limit: Option<u32>) -> AppResult<Vec<RunRecord>> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::msg("Database is unavailable"))?;
    db.list_runs(limit.unwrap_or(500).clamp(1, 5000))
}

#[tauri::command]
pub fn clear_runs(state: State<'_, AppState>) -> AppResult<u32> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::msg("Database is unavailable"))?;
    db.clear_runs()
}

#[tauri::command]
pub fn get_analytics(state: State<'_, AppState>) -> AppResult<Analytics> {
    let db = state
        .db
        .lock()
        .map_err(|_| AppError::msg("Database is unavailable"))?;
    db.analytics()
}

#[tauri::command]
pub fn terminal_open(
    state: State<'_, AppState>,
    request: TerminalOpenRequest,
    on_event: Channel<TerminalEvent>,
) -> AppResult<TerminalSessionInfo> {
    let workspace = state.workspace_path();
    terminal::open_terminal(&state, &workspace, request, on_event)
}

#[tauri::command]
pub fn terminal_write(
    state: State<'_, AppState>,
    session_id: String,
    data: String,
) -> AppResult<()> {
    terminal::write_terminal(&state, &session_id, &data)
}

#[tauri::command]
pub fn terminal_resize(
    state: State<'_, AppState>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> AppResult<()> {
    terminal::resize_terminal(&state, &session_id, cols, rows)
}

#[tauri::command]
pub fn terminal_close(state: State<'_, AppState>, session_id: String) -> AppResult<()> {
    terminal::close_terminal(&state, &session_id)
}

/// Decide which workspace to open at startup.
///
/// Returns `(workspace, workspace_setup_required)`. On a first run with no
/// stored workspace the suggested default path is returned but not created;
/// the frontend asks the user to confirm it or pick another folder first.
pub fn initialize_workspace(
    explicit_workspace: Option<String>,
    default_workspace: PathBuf,
    stored_workspace: Option<String>,
) -> (PathBuf, bool) {
    if let Some(path) = explicit_workspace {
        let p = PathBuf::from(path);
        let _ = create_workspace_dir(&p);
        return (p, false);
    }
    let stored = stored_workspace
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_absolute());
    if let Some(path) = stored {
        let _ = create_workspace_dir(&path);
        return (path, false);
    }
    (default_workspace, true)
}

pub fn seed_default_workspace(workspace: &Path) -> usize {
    seed_workspace(workspace).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{QueueStepConfig, QueueVariableConfig};
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!(
            "bm-{label}-{}-{nanos}",
            std::process::id()
        ))
    }

    #[test]
    fn first_run_requires_workspace_confirmation() {
        let default = unique_temp_dir("default");
        let (workspace, needs_setup) = initialize_workspace(None, default.clone(), None);
        assert_eq!(workspace, default);
        assert!(needs_setup);
        assert!(!workspace.exists());
    }

    #[test]
    fn stored_workspace_skips_setup() {
        let stored = unique_temp_dir("stored");
        let default = unique_temp_dir("unused-default");
        let (workspace, needs_setup) = initialize_workspace(
            None,
            default,
            Some(stored.to_string_lossy().to_string()),
        );
        assert_eq!(workspace, stored);
        assert!(!needs_setup);
        assert!(workspace.is_dir());
        let _ = fs::remove_dir_all(&workspace);
    }

    #[test]
    fn env_validation_accepts_shared_variables() {
        let mut env = BTreeMap::new();
        env.insert("RELEASE_TAG".into(), "v1.2.3".into());
        env.insert("_target".into(), "production".into());
        assert!(validate_env_map(&env).is_ok());
    }

    #[test]
    fn env_validation_rejects_bad_names_and_sizes() {
        let mut bad_key = BTreeMap::new();
        bad_key.insert("1BAD".into(), "value".into());
        assert!(validate_env_map(&bad_key).is_err());

        let mut null_value = BTreeMap::new();
        null_value.insert("SAFE".into(), "bad\0value".into());
        assert!(validate_env_map(&null_value).is_err());

        let mut too_long = BTreeMap::new();
        too_long.insert("BIG".into(), "x".repeat(MAX_ENV_VALUE_CHARS + 1));
        assert!(validate_env_map(&too_long).is_err());
    }

    fn sample_queue() -> QueueConfig {
        QueueConfig {
            steps: vec![QueueStepConfig {
                id: "step-1".into(),
                script_path: "hello.sh".into(),
                args_template: "--name \"{{WHO}}\"".into(),
                capture_key: "GREETING".into(),
                x: 12.0,
                y: 320.0,
            }],
            variables: vec![
                QueueVariableConfig {
                    id: "var-1".into(),
                    key: "WHO".into(),
                    value: "operator".into(),
                    x: 40.0,
                    y: 40.0,
                },
                QueueVariableConfig {
                    id: "var-2".into(),
                    key: "GREETING".into(),
                    value: String::new(),
                    x: 300.0,
                    y: 40.0,
                },
            ],
            stop_on_error: true,
        }
    }

    #[test]
    fn queue_config_roundtrips_and_validates() {
        let queue = sample_queue();
        assert!(validate_queue_config(&queue).is_ok());
        let json = serde_json::to_string(&queue).unwrap();
        assert!(json.contains("\"scriptPath\":\"hello.sh\""));
        let parsed: QueueConfig = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed.steps.len(), 1);
        assert_eq!(parsed.steps[0].capture_key, "GREETING");
        assert!(validate_queue_config(&parsed).is_ok());
    }

    #[test]
    fn queue_config_rejects_duplicate_and_invalid_entries() {
        let mut duplicate = sample_queue();
        duplicate.variables.push(QueueVariableConfig {
            id: "var-3".into(),
            key: "WHO".into(),
            value: "again".into(),
            x: 0.0,
            y: 0.0,
        });
        assert!(validate_queue_config(&duplicate).is_err());

        let mut bad_capture = sample_queue();
        bad_capture.steps[0].capture_key = "not valid".into();
        assert!(validate_queue_config(&bad_capture).is_err());

        let mut bad_path = sample_queue();
        bad_path.steps[0].script_path = "../escape.sh".into();
        let workspace = unique_temp_dir("queue-paths");
        fs::create_dir_all(&workspace).unwrap();
        assert!(validate_queue_paths(&workspace, &bad_path).is_err());
        let _ = fs::remove_dir_all(&workspace);
    }

    #[test]
    fn queue_defaults_to_stop_on_error() {
        let parsed: QueueConfig = serde_json::from_str("{}").unwrap();
        assert!(parsed.steps.is_empty());
        assert!(parsed.stop_on_error);
    }
}
