use std::io::{Read, Write};

use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use tauri::ipc::Channel;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{TerminalEvent, TerminalOpenRequest, TerminalSessionInfo};
use crate::state::{AppState, TerminalSession};
use crate::workspace::{detect_bash, detect_shell, ShellChoice};

fn resolve_shell(requested: Option<&str>) -> AppResult<ShellChoice> {
    let Some(raw) = requested.map(|s| s.trim().to_ascii_lowercase()) else {
        return Ok(detect_shell());
    };
    let found = match raw.as_str() {
        "bash" => detect_bash().map(|p| p.to_string_lossy().to_string()),
        "zsh" | "fish" | "pwsh" | "sh" => which::which(&raw)
            .ok()
            .map(|p| p.to_string_lossy().to_string()),
        "powershell" => which::which("powershell")
            .or_else(|_| which::which("pwsh"))
            .ok()
            .map(|p| p.to_string_lossy().to_string()),
        "cmd" => Some("cmd.exe".to_string()),
        _ => None,
    };
    let Some(path) = found else {
        return Err(AppError::Terminal(format!(
            "Shell '{raw}' is not available on this system"
        )));
    };
    Ok(ShellChoice {
        label: raw,
        path,
    })
}

pub fn open_terminal(
    state: &AppState,
    workspace: &std::path::Path,
    request: TerminalOpenRequest,
    on_event: Channel<TerminalEvent>,
) -> AppResult<TerminalSessionInfo> {
    let shell = resolve_shell(request.shell.as_deref())?;
    let cwd = match request.cwd.as_deref() {
        Some(cwd) if !cwd.trim().is_empty() => {
            let (_, full) = crate::workspace::resolve_rel(workspace, cwd)?;
            full
        }
        _ => workspace.to_path_buf(),
    };
    if !cwd.is_dir() {
        return Err(AppError::Terminal(format!(
            "Working directory does not exist: {}",
            cwd.display()
        )));
    }

    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize {
            rows: request.rows.max(4),
            cols: request.cols.max(20),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| AppError::Terminal(format!("Could not allocate a terminal: {e}")))?;

    let mut cmd = CommandBuilder::new(&shell.path);
    cmd.cwd(&cwd);
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    cmd.env("CHERE_INVOKING", "1");
    if shell.label == "powershell" || shell.label == "pwsh" {
        cmd.arg("-NoLogo");
    }

    let child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| AppError::Terminal(format!("Could not start {}: {e}", shell.label)))?;
    drop(pair.slave);

    let master = pair.master;
    let writer = master
        .take_writer()
        .map_err(|e| AppError::Terminal(format!("Could not open terminal input: {e}")))?;
    let mut reader = master
        .try_clone_reader()
        .map_err(|e| AppError::Terminal(format!("Could not open terminal output: {e}")))?;

    let session_id = Uuid::new_v4().to_string();
    let session_for_thread = session_id.clone();
    let channel = on_event.clone();
    std::thread::spawn(move || {
        let mut buffer = [0u8; 8192];
        loop {
            match reader.read(&mut buffer) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let data = String::from_utf8_lossy(&buffer[..n]).to_string();
                    if channel
                        .send(TerminalEvent::Output {
                            session_id: session_for_thread.clone(),
                            data,
                        })
                        .is_err()
                    {
                        break;
                    }
                }
            }
        }
        let _ = channel.send(TerminalEvent::Exit {
            session_id: session_for_thread,
            exit_code: None,
        });
    });

    let session = TerminalSession {
        master,
        writer,
        child,
        shell: shell.label.clone(),
    };
    {
        let mut terminals = state
            .terminals
            .lock()
            .map_err(|_| AppError::Terminal("Terminal registry is unavailable".into()))?;
        terminals.insert(session_id.clone(), session);
    }

    Ok(TerminalSessionInfo {
        session_id,
        shell: shell.label,
        shell_path: shell.path,
        cwd: cwd.to_string_lossy().to_string(),
    })
}

pub fn write_terminal(state: &AppState, session_id: &str, data: &str) -> AppResult<()> {
    let mut terminals = state
        .terminals
        .lock()
        .map_err(|_| AppError::Terminal("Terminal registry is unavailable".into()))?;
    let session = terminals
        .get_mut(session_id)
        .ok_or_else(|| AppError::Terminal("Terminal session has ended".into()))?;
    session
        .writer
        .write_all(data.as_bytes())
        .map_err(|e| AppError::Terminal(format!("Could not write to terminal: {e}")))?;
    session
        .writer
        .flush()
        .map_err(|e| AppError::Terminal(format!("Could not flush terminal input: {e}")))?;
    Ok(())
}

pub fn resize_terminal(state: &AppState, session_id: &str, cols: u16, rows: u16) -> AppResult<()> {
    let terminals = state
        .terminals
        .lock()
        .map_err(|_| AppError::Terminal("Terminal registry is unavailable".into()))?;
    let session = terminals
        .get(session_id)
        .ok_or_else(|| AppError::Terminal("Terminal session has ended".into()))?;
    session
        .master
        .resize(PtySize {
            rows: rows.max(4),
            cols: cols.max(20),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| AppError::Terminal(format!("Could not resize terminal: {e}")))?;
    Ok(())
}

pub fn close_terminal(state: &AppState, session_id: &str) -> AppResult<()> {
    let removed = {
        let mut terminals = state
            .terminals
            .lock()
            .map_err(|_| AppError::Terminal("Terminal registry is unavailable".into()))?;
        terminals.remove(session_id)
    };
    if let Some(mut session) = removed {
        let _ = session.child.kill();
        drop(session.writer);
        drop(session.master);
    }
    Ok(())
}

pub fn close_all_terminals(state: &AppState) {
    let sessions: Vec<TerminalSession> = match state.terminals.lock() {
        Ok(mut map) => map.drain().map(|(_, s)| s).collect(),
        Err(_) => Vec::new(),
    };
    for mut session in sessions {
        let _ = session.child.kill();
    }
}

#[allow(dead_code)]
pub fn sessions_count(state: &AppState) -> usize {
    state
        .terminals
        .lock()
        .map(|m| m.len())
        .unwrap_or(0)
}

