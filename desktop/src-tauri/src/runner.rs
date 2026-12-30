use std::collections::BTreeMap;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::{Duration, Instant};

use chrono::{SecondsFormat, Utc};
use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use tauri::ipc::Channel;
use tokio::io::AsyncReadExt;
use tokio::process::Command;
use tokio::sync::{mpsc, oneshot};

use crate::error::{AppError, AppResult};
use crate::models::{RunEvent, RunRecord};
use crate::state::{ActivePtyRun, AppState};

const MAX_STORED_OUTPUT_CHARS: usize = 200_000;

pub struct RunSpec {
    pub run_id: String,
    pub kind: String,
    pub target: String,
    pub title: String,
    pub command: String,
    pub args: Vec<String>,
    pub program: String,
    pub argv: Vec<String>,
    pub cwd: PathBuf,
    pub shell_label: String,
    pub env: BTreeMap<String, String>,
    /// Run the command inside a pseudo-terminal and accept live input.
    pub interactive: bool,
}

pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn limit_output(text: &str) -> String {
    let count = text.chars().count();
    if count <= MAX_STORED_OUTPUT_CHARS {
        return text.to_string();
    }
    let skip = count - MAX_STORED_OUTPUT_CHARS;
    let tail: String = text.chars().skip(skip).collect();
    format!(
        "[output truncated — showing the last {MAX_STORED_OUTPUT_CHARS} characters]\n{tail}"
    )
}

async fn read_stream<R>(
    mut reader: R,
    stream: &'static str,
    tx: mpsc::UnboundedSender<(&'static str, String)>,
) where
    R: tokio::io::AsyncRead + Unpin,
{
    let mut buffer = vec![0u8; 8192];
    loop {
        match reader.read(&mut buffer).await {
            Ok(0) | Err(_) => break,
            Ok(n) => {
                let text = String::from_utf8_lossy(&buffer[..n]).to_string();
                if !text.is_empty() && tx.send((stream, text)).is_err() {
                    break;
                }
            }
        }
    }
}

#[cfg(windows)]
fn terminate_process(pid: Option<u32>, _force: bool) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    if let Some(pid) = pid {
        let mut cmd = std::process::Command::new("taskkill");
        cmd.args(["/PID", &pid.to_string(), "/T", "/F"]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        let _ = cmd.output();
    }
}

#[cfg(unix)]
fn terminate_process(pid: Option<u32>, force: bool) {
    if let Some(pid) = pid {
        let signal = if force { libc::SIGKILL } else { libc::SIGTERM };
        unsafe {
            // Each run is started in its own process group, so signal the whole tree.
            libc::kill(-(pid as i32), signal);
        }
    }
}

fn finalize_record(
    state: &AppState,
    spec: &RunSpec,
    started_at: String,
    started_instant: Instant,
    exit_code: Option<i32>,
    cancelled: bool,
    output: &str,
) -> RunRecord {
    let duration_ms = started_instant.elapsed().as_millis() as u64;
    let status = if cancelled {
        "cancelled"
    } else if exit_code == Some(0) {
        "success"
    } else {
        "failed"
    }
    .to_string();
    let finished_at = Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true);
    let stored_output = limit_output(output);

    let record = RunRecord {
        id: spec.run_id.clone(),
        kind: spec.kind.clone(),
        target: spec.target.clone(),
        title: spec.title.clone(),
        command: spec.command.clone(),
        args: spec.args.clone(),
        started_at,
        finished_at,
        duration_ms,
        exit_code,
        status,
        output: stored_output,
    };

    if let Ok(db) = state.db.lock() {
        if let Err(err) = db.insert_run(&record) {
            eprintln!("bashmanager: failed to persist run {}: {err}", record.id);
        }
    }

    record
}

fn emit_finished(
    on_event: &Channel<RunEvent>,
    spec: &RunSpec,
    record: &RunRecord,
    cancelled: bool,
) {
    let _ = on_event.send(RunEvent::Finished {
        run_id: spec.run_id.clone(),
        exit_code: record.exit_code,
        duration_ms: record.duration_ms,
        cancelled,
        status: record.status.clone(),
    });
}

pub async fn execute_run(
    state: &AppState,
    spec: RunSpec,
    on_event: Channel<RunEvent>,
) -> AppResult<RunRecord> {
    if spec.interactive {
        execute_run_pty(state, spec, on_event).await
    } else {
        execute_run_pipe(state, spec, on_event).await
    }
}

async fn execute_run_pipe(
    state: &AppState,
    spec: RunSpec,
    on_event: Channel<RunEvent>,
) -> AppResult<RunRecord> {
    let started_wall = Utc::now();
    let started_at = started_wall.to_rfc3339_opts(SecondsFormat::Millis, true);
    let started_instant = Instant::now();

    let mut command = Command::new(&spec.program);
    command
        .args(&spec.argv)
        .envs(&spec.env)
        .current_dir(&spec.cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.as_std_mut().process_group(0);
    }

    let mut child = command.spawn().map_err(|e| {
        AppError::msg(format!(
            "Could not start '{}': {e}",
            spec.program
        ))
    })?;
    let pid = child.id();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let (tx, mut rx) = mpsc::unbounded_channel::<(&'static str, String)>();
    let stdout_task = stdout.map(|out| {
        let tx = tx.clone();
        tokio::spawn(read_stream(out, "stdout", tx))
    });
    let stderr_task = stderr.map(|err| {
        let tx = tx.clone();
        tokio::spawn(read_stream(err, "stderr", tx))
    });
    drop(tx);

    let (cancel_tx, mut cancel_rx) = oneshot::channel::<()>();
    {
        let mut active = state
            .active_runs
            .lock()
            .map_err(|_| AppError::msg("Run registry is unavailable"))?;
        if active.contains_key(&spec.run_id) {
            return Err(AppError::msg("A run with this id is already active"));
        }
        active.insert(spec.run_id.clone(), cancel_tx);
    }

    let _ = on_event.send(RunEvent::Started {
        run_id: spec.run_id.clone(),
        pid,
        shell: spec.shell_label.clone(),
    });

    let wait_future = child.wait();
    tokio::pin!(wait_future);
    let mut exit_status: Option<std::process::ExitStatus> = None;
    let mut readers_closed = false;
    let mut cancelled = false;
    let mut output = String::new();

    while exit_status.is_none() || !readers_closed {
        tokio::select! {
            result = &mut wait_future, if exit_status.is_none() => {
                match result {
                    Ok(status) => exit_status = Some(status),
                    Err(err) => {
                        // Make sure the process tree is cleaned up and registry cleared.
                        terminate_process(pid, true);
                        if let Ok(mut active) = state.active_runs.lock() {
                            active.remove(&spec.run_id);
                        }
                        return Err(AppError::msg(format!("Failed waiting for process: {err}")));
                    }
                }
            }
            _ = &mut cancel_rx, if !cancelled && exit_status.is_none() => {
                cancelled = true;
                terminate_process(pid, false);
                tokio::spawn(async move {
                    tokio::time::sleep(Duration::from_millis(1800)).await;
                    terminate_process(pid, true);
                });
            }
            message = rx.recv(), if !readers_closed => {
                match message {
                    Some((stream, text)) => {
                        if output.chars().count() < MAX_STORED_OUTPUT_CHARS + 20_000 {
                            output.push_str(&text);
                        }
                        let _ = on_event.send(RunEvent::Output {
                            run_id: spec.run_id.clone(),
                            stream: stream.to_string(),
                            text,
                        });
                    }
                    None => readers_closed = true,
                }
            }
        }
    }

    if let Some(task) = stdout_task {
        let _ = task.await;
    }
    if let Some(task) = stderr_task {
        let _ = task.await;
    }
    if let Ok(mut active) = state.active_runs.lock() {
        active.remove(&spec.run_id);
    }

    let exit_code = exit_status.and_then(|status| status.code());
    let record = finalize_record(
        state,
        &spec,
        started_at,
        started_instant,
        exit_code,
        cancelled,
        &output,
    );
    emit_finished(&on_event, &spec, &record, cancelled);
    Ok(record)
}

async fn execute_run_pty(
    state: &AppState,
    spec: RunSpec,
    on_event: Channel<RunEvent>,
) -> AppResult<RunRecord> {
    let started_wall = Utc::now();
    let started_at = started_wall.to_rfc3339_opts(SecondsFormat::Millis, true);
    let started_instant = Instant::now();

    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize {
            rows: 32,
            cols: 120,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| {
            AppError::msg(format!(
                "Could not allocate a terminal for '{}': {e}",
                spec.program
            ))
        })?;

    let mut command = CommandBuilder::new(&spec.program);
    command.args(&spec.argv);
    command.cwd(&spec.cwd);
    for (key, value) in &spec.env {
        command.env(key, value);
    }
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
    command.env("CHERE_INVOKING", "1");

    let child = pair.slave.spawn_command(command).map_err(|e| {
        AppError::msg(format!(
            "Could not start '{}': {e}",
            spec.program
        ))
    })?;
    drop(pair.slave);

    let pid = child.process_id();
    let mut killer = child.clone_killer();
    let master = pair.master;
    let writer = master
        .take_writer()
        .map_err(|e| AppError::msg(format!("Could not open process input: {e}")))?;
    let mut reader = master
        .try_clone_reader()
        .map_err(|e| AppError::msg(format!("Could not capture process output: {e}")))?;

    let (cancel_tx, mut cancel_rx) = oneshot::channel::<()>();
    {
        let mut active = state
            .active_runs
            .lock()
            .map_err(|_| AppError::msg("Run registry is unavailable"))?;
        if active.contains_key(&spec.run_id) {
            let _ = killer.kill();
            return Err(AppError::msg("A run with this id is already active"));
        }
        active.insert(spec.run_id.clone(), cancel_tx);
    }
    {
        let mut pty_runs = state
            .pty_runs
            .lock()
            .map_err(|_| AppError::msg("Terminal registry is unavailable"))?;
        pty_runs.insert(
            spec.run_id.clone(),
            ActivePtyRun { master, writer },
        );
    }

    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    std::thread::spawn(move || {
        let mut buffer = [0u8; 8192];
        loop {
            match std::io::Read::read(&mut reader, &mut buffer) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let text = String::from_utf8_lossy(&buffer[..n]).to_string();
                    if !text.is_empty() && tx.send(text).is_err() {
                        break;
                    }
                }
            }
        }
    });

    let (exit_tx, mut exit_rx) =
        oneshot::channel::<std::io::Result<portable_pty::ExitStatus>>();
    let mut child = child;
    std::thread::spawn(move || {
        let result = child.wait();
        let _ = exit_tx.send(result);
    });

    let _ = on_event.send(RunEvent::Started {
        run_id: spec.run_id.clone(),
        pid,
        shell: spec.shell_label.clone(),
    });

    let mut exit_status: Option<portable_pty::ExitStatus> = None;
    let mut exit_error: Option<String> = None;
    let mut readers_closed = false;
    let mut cancelled = false;
    let mut output = String::new();

    while exit_status.is_none() || !readers_closed {
        tokio::select! {
            result = &mut exit_rx, if exit_status.is_none() => {
                match result {
                    Ok(Ok(status)) => exit_status = Some(status),
                    Ok(Err(err)) => {
                        exit_error = Some(err.to_string());
                        exit_status = Some(portable_pty::ExitStatus::with_exit_code(1));
                    }
                    Err(_) => {
                        exit_error = Some("process waiter stopped unexpectedly".into());
                        exit_status = Some(portable_pty::ExitStatus::with_exit_code(1));
                    }
                }
            }
            _ = &mut cancel_rx, if !cancelled && exit_status.is_none() => {
                cancelled = true;
                let _ = killer.kill();
                terminate_process(pid, true);
            }
            message = rx.recv(), if !readers_closed => {
                match message {
                    Some(text) => {
                        if output.chars().count() < MAX_STORED_OUTPUT_CHARS + 20_000 {
                            output.push_str(&text);
                        }
                        let _ = on_event.send(RunEvent::Output {
                            run_id: spec.run_id.clone(),
                            stream: "stdout".to_string(),
                            text,
                        });
                    }
                    None => readers_closed = true,
                }
            }
            _ = tokio::time::sleep(Duration::from_millis(350)), if exit_status.is_some() && !readers_closed => {
                readers_closed = true;
            }
        }
    }

    if let Ok(mut active) = state.active_runs.lock() {
        active.remove(&spec.run_id);
    }
    if let Ok(mut pty_runs) = state.pty_runs.lock() {
        pty_runs.remove(&spec.run_id);
    }

    if let Some(err) = exit_error {
        if !cancelled {
            return Err(AppError::msg(format!("Failed waiting for process: {err}")));
        }
    }

    let exit_code = exit_status.map(|status| status.exit_code() as i32);
    let record = finalize_record(
        state,
        &spec,
        started_at,
        started_instant,
        exit_code,
        cancelled,
        &output,
    );
    emit_finished(&on_event, &spec, &record, cancelled);
    Ok(record)
}
