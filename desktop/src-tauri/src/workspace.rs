use std::collections::HashSet;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use chrono::{DateTime, Utc};

use crate::error::{AppError, AppResult};
use crate::models::ScriptMeta;

pub const SCRIPT_EXTENSIONS: &[&str] = &["sh", "bash", "zsh", "fish", "ps1", "bat", "cmd"];
const MAX_SCAN_DEPTH: usize = 6;
const MAX_SCRIPTS: usize = 2000;

#[derive(Debug, Clone)]
pub struct ShellChoice {
    pub label: String,
    pub path: String,
}

#[derive(Debug, Clone)]
pub struct PreparedCommand {
    pub program: String,
    pub args: Vec<String>,
    pub shell_label: String,
    pub display: String,
}

pub fn normalize_rel_path(input: &str) -> AppResult<String> {
    let trimmed = input.trim().replace('\\', "/");
    if trimmed.is_empty() {
        return Err(AppError::InvalidPath("Path cannot be empty".into()));
    }
    if trimmed.starts_with('/') || trimmed.contains(':') || trimmed.contains('\0') {
        return Err(AppError::InvalidPath(
            "Use a relative path inside the workspace".into(),
        ));
    }
    let mut parts: Vec<&str> = Vec::new();
    for part in trimmed.split('/') {
        if part.is_empty() || part == "." || part == ".." {
            return Err(AppError::InvalidPath(format!(
                "Invalid path segment in '{input}'"
            )));
        }
        if part.len() > 120 {
            return Err(AppError::InvalidPath("Path segment is too long".into()));
        }
        parts.push(part);
    }
    Ok(parts.join("/"))
}

pub fn resolve_rel(workspace: &Path, rel: &str) -> AppResult<(String, PathBuf)> {
    let clean = normalize_rel_path(rel)?;
    let mut path = workspace.to_path_buf();
    for part in clean.split('/') {
        path.push(part);
    }
    Ok((clean, path))
}

pub fn ensure_script_extension(path: &Path) -> AppResult<()> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !SCRIPT_EXTENSIONS.contains(&ext.as_str()) {
        return Err(AppError::InvalidPath(format!(
            "Unsupported script extension '.{ext}'. Use one of: {}",
            SCRIPT_EXTENSIONS.join(", ")
        )));
    }
    Ok(())
}

pub fn detect_bash() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Ok(program_files) = std::env::var("ProgramFiles") {
            candidates.push(Path::new(&program_files).join("Git/bin/bash.exe"));
            candidates.push(Path::new(&program_files).join("Git/usr/bin/bash.exe"));
        }
        if let Ok(program_files_x86) = std::env::var("ProgramFiles(x86)") {
            candidates.push(Path::new(&program_files_x86).join("Git/bin/bash.exe"));
        }
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            candidates.push(Path::new(&local_app_data).join("Programs/Git/bin/bash.exe"));
        }
        for candidate in candidates {
            if candidate.is_file() {
                return Some(candidate);
            }
        }
        if let Ok(found) = which::which("bash") {
            if !found.to_string_lossy().to_lowercase().contains("system32") {
                return Some(found);
            }
        }
        None
    }
    #[cfg(not(windows))]
    {
        which::which("bash").ok()
    }
}

pub fn detect_shell() -> ShellChoice {
    #[cfg(windows)]
    {
        if let Some(bash) = detect_bash() {
            return ShellChoice {
                label: "bash".into(),
                path: bash.to_string_lossy().to_string(),
            };
        }
        for name in ["pwsh", "powershell", "cmd"] {
            if let Ok(found) = which::which(name) {
                return ShellChoice {
                    label: if name == "cmd" { "cmd".into() } else { name.into() },
                    path: found.to_string_lossy().to_string(),
                };
            }
        }
        ShellChoice {
            label: "cmd".into(),
            path: "cmd.exe".into(),
        }
    }
    #[cfg(not(windows))]
    {
        if let Ok(shell_env) = std::env::var("SHELL") {
            if !shell_env.trim().is_empty() {
                let p = PathBuf::from(&shell_env);
                if p.is_file() {
                    let label = p
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("sh")
                        .to_string();
                    return ShellChoice {
                        label,
                        path: shell_env,
                    };
                }
            }
        }
        for name in ["bash", "zsh", "sh"] {
            if let Ok(found) = which::which(name) {
                return ShellChoice {
                    label: name.into(),
                    path: found.to_string_lossy().to_string(),
                };
            }
        }
        ShellChoice {
            label: "sh".into(),
            path: "/bin/sh".into(),
        }
    }
}

fn which_or_name(name: &str) -> Option<String> {
    which::which(name)
        .ok()
        .map(|p| p.to_string_lossy().to_string())
        .or_else(|| {
            let p = PathBuf::from(name);
            if p.is_file() {
                Some(name.to_string())
            } else {
                None
            }
        })
}

fn shebang_interpreter(path: &Path) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let mut buffer = [0u8; 160];
    let read = file.read(&mut buffer).ok()?;
    if read < 3 || &buffer[..2] != b"#!" {
        return None;
    }
    let line = String::from_utf8_lossy(&buffer[2..read]);
    let first_line = line.lines().next().unwrap_or("").trim();
    let mut tokens = first_line.split_whitespace();
    let first = tokens.next()?;
    if first.ends_with("env") {
        tokens.next()
    } else {
        Path::new(first).file_name().and_then(|n| n.to_str())
    }
    .map(|s| s.to_string())
}

fn interpreter_for_script(script_path: &Path) -> String {
    let ext = script_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if let Some(from_shebang) = shebang_interpreter(script_path) {
        match from_shebang.as_str() {
            "bash" | "sh" | "zsh" | "fish" => return from_shebang,
            _ => {}
        }
    }
    match ext.as_str() {
        "bash" => "bash".into(),
        "zsh" => "zsh".into(),
        "fish" => "fish".into(),
        "ps1" => "powershell".into(),
        "bat" | "cmd" => "cmd".into(),
        _ => "bash".into(),
    }
}

fn quote_display(arg: &str) -> String {
    if arg.is_empty() {
        return "''".into();
    }
    if arg
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "-_./:@%+=,".contains(c))
    {
        arg.to_string()
    } else {
        format!("'{}'", arg.replace('\'', "'\\''"))
    }
}

pub fn display_command(program_label: &str, script_display: &str, args: &[String]) -> String {
    let mut out = format!("{program_label} {script_display}");
    for arg in args {
        out.push(' ');
        out.push_str(&quote_display(arg));
    }
    out
}

pub fn prepare_script_command(
    workspace: &Path,
    clean_rel: &str,
    full_path: &Path,
    args: &[String],
) -> AppResult<PreparedCommand> {
    let interpreter = interpreter_for_script(full_path);

    let (program, mut argv, label) = match interpreter.as_str() {
        "ps1" | "powershell" => {
            let program = if cfg!(windows) {
                which_or_name("pwsh").unwrap_or_else(|| "powershell.exe".into())
            } else {
                which_or_name("pwsh").ok_or_else(|| {
                    AppError::msg("PowerShell (pwsh) is not installed on this system")
                })?
            };
            let label = if program.to_ascii_lowercase().contains("pwsh") {
                "pwsh"
            } else {
                "powershell"
            };
            (
                program,
                vec![
                    "-NoProfile".to_string(),
                    "-ExecutionPolicy".to_string(),
                    "Bypass".to_string(),
                    "-File".to_string(),
                    full_path.to_string_lossy().to_string(),
                ],
                label.to_string(),
            )
        }
        "bat" | "cmd" => {
            if !cfg!(windows) {
                return Err(AppError::msg(
                    "Batch scripts can only run on Windows. Use a .sh script on this platform.",
                ));
            }
            (
                "cmd.exe".to_string(),
                vec![
                    "/C".to_string(),
                    full_path.to_string_lossy().to_string(),
                ],
                "cmd".to_string(),
            )
        }
        "fish" => {
            let program = which_or_name("fish")
                .ok_or_else(|| AppError::msg("fish shell is not installed on this system"))?;
            (
                program,
                vec![path_for_shell(full_path)],
                "fish".to_string(),
            )
        }
        "zsh" => {
            let program = which_or_name("zsh")
                .or_else(|| detect_bash().map(|p| p.to_string_lossy().to_string()))
                .ok_or_else(|| {
                    AppError::msg("No compatible shell (zsh or bash) was found on this system")
                })?;
            let label = if program.to_ascii_lowercase().contains("zsh") {
                "zsh"
            } else {
                "bash"
            };
            (
                program,
                vec![path_for_shell(full_path)],
                label.to_string(),
            )
        }
        "sh" => {
            let program = which_or_name("sh")
                .or_else(|| which_or_name("bash"))
                .ok_or_else(|| AppError::msg("No POSIX shell was found on this system"))?;
            let label = if program.to_ascii_lowercase().contains("bash") {
                "bash"
            } else {
                "sh"
            };
            (program, vec![path_for_shell(full_path)], label.to_string())
        }
        _ => {
            // bash (or fallback to sh when bash is unavailable on Unix).
            let bash = detect_bash();
            let program = bash
                .map(|p| p.to_string_lossy().to_string())
                .or_else(|| which_or_name("sh"))
                .ok_or_else(|| {
                    AppError::msg(
                        "bash was not found. Install Git Bash (Windows) or bash (Unix) to run shell scripts.",
                    )
                })?;
            let label = if program.to_ascii_lowercase().contains("bash") {
                "bash"
            } else {
                "sh"
            };
            let shell = ShellChoice {
                label: label.into(),
                path: program,
            };
            (
                shell.path,
                vec![path_for_shell(full_path)],
                shell.label,
            )
        }
    };

    argv.extend(args.iter().cloned());
    let display = display_command(&label, clean_rel, args);
    let _ = workspace;
    Ok(PreparedCommand {
        program,
        args: argv,
        shell_label: label,
        display,
    })
}

fn path_for_shell(path: &Path) -> String {
    let raw = path.to_string_lossy().to_string();
    #[cfg(windows)]
    {
        raw.replace('\\', "/")
    }
    #[cfg(not(windows))]
    {
        raw
    }
}

pub fn prepare_shell_command(shell: &ShellChoice, command: &str) -> PreparedCommand {
    let lower = shell.label.to_ascii_lowercase();
    let args = if lower.contains("pwsh") || lower.contains("powershell") {
        vec![
            "-NoProfile".to_string(),
            "-NonInteractive".to_string(),
            "-Command".to_string(),
            command.to_string(),
        ]
    } else if lower.contains("cmd") {
        vec!["/C".to_string(), command.to_string()]
    } else {
        vec!["-c".to_string(), command.to_string()]
    };
    PreparedCommand {
        program: shell.path.clone(),
        args,
        shell_label: shell.label.clone(),
        display: command.to_string(),
    }
}

fn extract_description(path: &Path) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let mut bytes = [0u8; 4096];
    let read = file.read(&mut bytes).ok()?;
    let text = String::from_utf8_lossy(&bytes[..read]);
    let mut lines = text.lines();
    let mut first = lines.next()?.trim();
    if first.starts_with("#!") {
        first = lines.next()?.trim();
    }
    if first.starts_with("#[") || first.starts_with("param(") || first.is_empty() {
        return None;
    }
    if !first.starts_with('#') {
        return None;
    }
    let mut parts: Vec<String> = Vec::new();
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("#!") {
            continue;
        }
        if let Some(comment) = trimmed.strip_prefix('#') {
            let cleaned = comment.trim_start_matches('/').trim();
            if !cleaned.is_empty() {
                parts.push(cleaned.to_string());
            }
            if parts.join(" ").len() > 120 {
                break;
            }
        } else if parts.is_empty() && trimmed.is_empty() {
            continue;
        } else {
            break;
        }
    }
    if parts.is_empty() {
        return None;
    }
    let joined = parts.join(" ");
    let truncated: String = joined.chars().take(140).collect();
    Some(truncated)
}

fn is_ignored_dir(name: &str) -> bool {
    name.starts_with('.') || matches!(name, "node_modules" | "target" | "__pycache__")
}

pub fn list_scripts(
    workspace: &Path,
    favorites: &HashSet<String>,
    locked: &HashSet<String>,
) -> Vec<ScriptMeta> {
    let mut scripts = Vec::new();
    if workspace.is_dir() {
        scan_dir(workspace, workspace, 0, favorites, locked, &mut scripts);
    }
    scripts.sort_by(|a, b| {
        a.category
            .to_lowercase()
            .cmp(&b.category.to_lowercase())
            .then(a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    scripts
}

/// List every folder under the workspace (including empty ones), relative to the
/// workspace root and using forward slashes. Hidden/build folders are skipped.
pub fn list_folders(workspace: &Path) -> Vec<String> {
    let mut folders = Vec::new();
    if workspace.is_dir() {
        collect_folders(workspace, workspace, 0, &mut folders);
    }
    folders.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
    folders.dedup();
    folders
}

fn collect_folders(workspace: &Path, dir: &Path, depth: usize, folders: &mut Vec<String>) {
    if depth > MAX_SCAN_DEPTH || folders.len() >= MAX_SCRIPTS {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        if folders.len() >= MAX_SCRIPTS {
            break;
        }
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if !file_type.is_dir() {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().to_string();
        if is_ignored_dir(&file_name) {
            continue;
        }
        let path = entry.path();
        if let Ok(rel) = path.strip_prefix(workspace) {
            folders.push(rel.to_string_lossy().replace('\\', "/"));
        }
        collect_folders(workspace, &path, depth + 1, folders);
    }
}

/// Create a folder (including any parent folders) inside the workspace.
/// Returns the normalized relative folder path.
pub fn create_folder(workspace: &Path, rel: &str) -> AppResult<String> {
    let clean = normalize_rel_path(rel)?;
    for part in clean.split('/') {
        if part.starts_with('.') {
            return Err(AppError::InvalidPath(
                "Folder names cannot start with a dot".into(),
            ));
        }
        if is_ignored_dir(part) {
            return Err(AppError::InvalidPath(format!(
                "'{part}' is reserved for build or hidden folders"
            )));
        }
    }
    let (_, full) = resolve_rel(workspace, &clean)?;
    if full.is_dir() {
        return Err(AppError::AlreadyExists(format!(
            "Folder already exists: {clean}"
        )));
    }
    if full.exists() {
        return Err(AppError::AlreadyExists(format!(
            "A file already exists at {clean}"
        )));
    }
    fs::create_dir_all(&full)?;
    Ok(clean)
}

fn scan_dir(
    workspace: &Path,
    dir: &Path,
    depth: usize,
    favorites: &HashSet<String>,
    locked: &HashSet<String>,
    scripts: &mut Vec<ScriptMeta>,
) {
    if depth > MAX_SCAN_DEPTH || scripts.len() >= MAX_SCRIPTS {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        if scripts.len() >= MAX_SCRIPTS {
            break;
        }
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        let file_name = entry.file_name().to_string_lossy().to_string();
        if file_type.is_dir() {
            if is_ignored_dir(&file_name) {
                continue;
            }
            scan_dir(workspace, &path, depth + 1, favorites, locked, scripts);
            continue;
        }
        if !file_type.is_file() {
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();
        if !SCRIPT_EXTENSIONS.contains(&ext.as_str()) {
            continue;
        }
        let Ok(rel) = path.strip_prefix(workspace) else {
            continue;
        };
        let rel_str = rel.to_string_lossy().replace('\\', "/");
        let category = rel
            .parent()
            .map(|p| p.to_string_lossy().replace('\\', "/"))
            .unwrap_or_default();
        let metadata = entry.metadata().ok();
        let size = metadata.as_ref().map(|m| m.len()).unwrap_or(0);
        let modified = metadata
            .and_then(|m| m.modified().ok())
            .and_then(system_time_to_rfc3339)
            .unwrap_or_else(|| Utc::now().to_rfc3339());
        let name = path
            .file_stem()
            .and_then(|n| n.to_str())
            .unwrap_or(&file_name)
            .to_string();
        scripts.push(ScriptMeta {
            path: rel_str.clone(),
            name,
            category,
            extension: ext,
            size,
            modified_at: modified,
            is_locked: locked.contains(&rel_str),
            is_favorite: favorites.contains(&rel_str),
            description: extract_description(&path),
        });
    }
}

fn system_time_to_rfc3339(time: SystemTime) -> Option<String> {
    let dt: DateTime<Utc> = time.into();
    Some(dt.to_rfc3339())
}

pub fn create_workspace_dir(path: &Path) -> AppResult<()> {
    fs::create_dir_all(path)?;
    Ok(())
}

/// Seed a brand-new default workspace with a small set of useful starter scripts.
/// Returns the number of scripts written. Never overwrites existing files.
pub fn seed_workspace(workspace: &Path) -> AppResult<usize> {
    let files: [(&str, &str); 3] = [
        (
            "hello.sh",
            r#"#!/usr/bin/env bash
# Print a friendly greeting with local environment details.
set -euo pipefail

name="${1:-operator}"
printf 'Hello, %s.\n' "$name"
printf 'Host: %s\n' "$(hostname)"
printf 'When: %s\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')"
printf 'Where: %s\n' "$(pwd)"
"#,
        ),
        (
            "examples/system-report.sh",
            r#"#!/usr/bin/env bash
# Summarize host, disk, and memory health in one pass.
set -euo pipefail

section() { printf '\n\033[1;33m== %s ==\033[0m\n' "$1"; }

section "System"
uname -a 2>/dev/null || ver

section "Uptime"
uptime 2>/dev/null || true

section "Disk"
df -h . 2>/dev/null || true

section "Top processes"
ps aux 2>/dev/null | head -n 8 || tasklist 2>/dev/null | head -n 10
"#,
        ),
        (
            "examples/http-check.sh",
            r#"#!/usr/bin/env bash
# Check HTTP status and latency for one or more URLs.
# Usage: http-check.sh https://example.com [more-urls...]
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "Usage: $0 <url> [url...]" >&2
  exit 2
fi

for url in "$@"; do
  printf '%-42s ' "$url"
  if body="$(curl -sS -o /dev/null -w '%{http_code} %{time_total}s' --max-time 10 "$url" 2>&1)"; then
    printf '%s\n' "$body"
  else
    printf 'unreachable (%s)\n' "$body" >&2
  fi
done
"#,
        ),
    ];

    let mut written = 0usize;
    for (rel, content) in files {
        let full = workspace.join(rel);
        if full.exists() {
            continue;
        }
        if let Some(parent) = full.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&full, content)?;
        written += 1;
    }
    Ok(written)
}

pub fn read_text_file(path: &Path) -> AppResult<String> {
    let content = fs::read(path)?;
    Ok(String::from_utf8_lossy(&content).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_valid_relative_paths() {
        assert_eq!(normalize_rel_path("  ops/deploy.sh  ").unwrap(), "ops/deploy.sh");
        assert_eq!(normalize_rel_path("ops\\nested\\run.sh").unwrap(), "ops/nested/run.sh");
        assert_eq!(normalize_rel_path("examples/http-check.sh").unwrap(), "examples/http-check.sh");
    }

    #[test]
    fn rejects_escaping_or_absolute_paths() {
        for bad in [
            "",
            "   ",
            "/etc/passwd",
            "\\Windows\\System32",
            "C:\\temp\\x.sh",
            "ops/../../etc/passwd",
            "ops/./run.sh",
            "ops//run.sh",
            "ops/",
            "bad\0name.sh",
        ] {
            assert!(
                normalize_rel_path(bad).is_err(),
                "expected '{bad}' to be rejected"
            );
        }
    }

    #[test]
    fn resolves_path_inside_workspace() {
        let workspace = std::env::temp_dir().join("bm-workspace-test");
        let (clean, full) = resolve_rel(&workspace, "ops/deploy.sh").unwrap();
        assert_eq!(clean, "ops/deploy.sh");
        assert!(full.starts_with(&workspace));
        assert!(full.ends_with("deploy.sh"));
        assert!(resolve_rel(&workspace, "../outside.sh").is_err());
    }

    #[test]
    fn validates_script_extensions() {
        assert!(ensure_script_extension(Path::new("ops/run.sh")).is_ok());
        assert!(ensure_script_extension(Path::new("ops/run.PS1")).is_ok());
        assert!(ensure_script_extension(Path::new("ops/run.bat")).is_ok());
        assert!(ensure_script_extension(Path::new("notes.txt")).is_err());
        assert!(ensure_script_extension(Path::new("no-extension")).is_err());
    }

    #[test]
    fn creates_and_lists_folders() {
        let workspace =
            std::env::temp_dir().join(format!("bm-folders-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&workspace);
        fs::create_dir_all(&workspace).unwrap();

        let created = create_folder(&workspace, "ops/deploy").unwrap();
        assert_eq!(created, "ops/deploy");
        let folders = list_folders(&workspace);
        assert_eq!(
            folders,
            vec!["ops".to_string(), "ops/deploy".to_string()]
        );

        assert!(create_folder(&workspace, "ops/deploy").is_err());
        assert!(create_folder(&workspace, "../escape").is_err());
        assert!(create_folder(&workspace, ".hidden").is_err());
        assert!(create_folder(&workspace, "target").is_err());
        assert!(workspace.join("ops/deploy").is_dir());

        let _ = fs::remove_dir_all(&workspace);
    }
}
