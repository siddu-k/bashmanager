use std::collections::HashMap;
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use portable_pty::{Child, MasterPty};
use tokio::sync::oneshot;

use crate::db::Database;

pub struct TerminalSession {
    pub master: Box<dyn MasterPty + Send>,
    pub writer: Box<dyn Write + Send>,
    pub child: Box<dyn Child + Send + Sync>,
    pub shell: String,
}

/// Input and resize handles for an active PTY-backed run.
pub struct ActivePtyRun {
    pub master: Box<dyn MasterPty + Send>,
    pub writer: Box<dyn Write + Send>,
}

pub struct AppState {
    pub db: Mutex<Database>,
    pub workspace: Mutex<PathBuf>,
    pub default_workspace: PathBuf,
    workspace_setup_required: AtomicBool,
    pub data_dir: PathBuf,
    pub active_runs: Mutex<HashMap<String, oneshot::Sender<()>>>,
    pub pty_runs: Mutex<HashMap<String, ActivePtyRun>>,
    pub terminals: Mutex<HashMap<String, TerminalSession>>,
}

impl AppState {
    pub fn new(
        db: Database,
        workspace: PathBuf,
        default_workspace: PathBuf,
        data_dir: PathBuf,
        workspace_setup_required: bool,
    ) -> Self {
        Self {
            db: Mutex::new(db),
            workspace: Mutex::new(workspace),
            default_workspace,
            workspace_setup_required: AtomicBool::new(workspace_setup_required),
            data_dir,
            active_runs: Mutex::new(HashMap::new()),
            pty_runs: Mutex::new(HashMap::new()),
            terminals: Mutex::new(HashMap::new()),
        }
    }

    pub fn workspace_path(&self) -> PathBuf {
        self.workspace
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_default()
    }

    pub fn needs_workspace_setup(&self) -> bool {
        self.workspace_setup_required.load(Ordering::Relaxed)
    }

    pub fn mark_workspace_configured(&self) {
        self.workspace_setup_required.store(false, Ordering::Relaxed);
    }
}
