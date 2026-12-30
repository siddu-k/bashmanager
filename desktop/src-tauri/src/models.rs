use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptMeta {
    pub path: String,
    pub name: String,
    pub category: String,
    pub extension: String,
    pub size: u64,
    pub modified_at: String,
    pub is_locked: bool,
    pub is_favorite: bool,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScriptDetail {
    pub meta: ScriptMeta,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunRecord {
    pub id: String,
    pub kind: String,
    pub target: String,
    pub title: String,
    pub command: String,
    pub args: Vec<String>,
    pub started_at: String,
    pub finished_at: String,
    pub duration_ms: u64,
    pub exit_code: Option<i32>,
    pub status: String,
    pub output: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunRequest {
    pub run_id: String,
    pub path: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub env: BTreeMap<String, String>,
    /// When true, the script runs in a pseudo-terminal so interactive prompts
    /// can read input from the UI.
    #[serde(default)]
    pub interactive: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueStepConfig {
    pub id: String,
    pub script_path: String,
    #[serde(default)]
    pub args_template: String,
    #[serde(default)]
    pub capture_key: String,
    #[serde(default)]
    pub x: f64,
    #[serde(default)]
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueVariableConfig {
    pub id: String,
    pub key: String,
    #[serde(default)]
    pub value: String,
    #[serde(default)]
    pub x: f64,
    #[serde(default)]
    pub y: f64,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueConfig {
    #[serde(default)]
    pub steps: Vec<QueueStepConfig>,
    #[serde(default)]
    pub variables: Vec<QueueVariableConfig>,
    #[serde(default = "default_true")]
    pub stop_on_error: bool,
}

impl Default for QueueConfig {
    fn default() -> Self {
        Self {
            steps: Vec::new(),
            variables: Vec::new(),
            stop_on_error: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandRequest {
    pub run_id: String,
    pub command: String,
    #[serde(default)]
    pub cwd: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RunEvent {
    Started {
        #[serde(rename = "runId")]
        run_id: String,
        #[serde(rename = "pid")]
        pid: Option<u32>,
        shell: String,
    },
    Output {
        #[serde(rename = "runId")]
        run_id: String,
        stream: String,
        text: String,
    },
    Finished {
        #[serde(rename = "runId")]
        run_id: String,
        #[serde(rename = "exitCode")]
        exit_code: Option<i32>,
        #[serde(rename = "durationMs")]
        duration_ms: u64,
        cancelled: bool,
        status: String,
    },
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityDay {
    pub date: String,
    pub count: u32,
    pub success: u32,
    pub failed: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TopScript {
    pub path: String,
    pub title: String,
    pub runs: u32,
    pub success_rate: f64,
    pub avg_duration_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Analytics {
    pub total_runs: u32,
    pub success_rate: f64,
    pub avg_duration_ms: u64,
    pub failed_runs: u32,
    pub scripts_run: u32,
    pub active_days: u32,
    pub current_streak: u32,
    pub activity: Vec<ActivityDay>,
    pub top_scripts: Vec<TopScript>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeInfo {
    pub platform: String,
    pub os_label: String,
    pub shell: String,
    pub shell_path: Option<String>,
    pub bash_path: Option<String>,
    pub workspace_path: String,
    pub default_workspace_path: String,
    pub needs_workspace_setup: bool,
    pub data_dir: String,
    pub version: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bootstrap {
    pub runtime: RuntimeInfo,
    pub scripts: Vec<ScriptMeta>,
    pub folders: Vec<String>,
    pub runs: Vec<RunRecord>,
    pub analytics: Analytics,
    pub queue: QueueConfig,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum TerminalEvent {
    Output {
        #[serde(rename = "sessionId")]
        session_id: String,
        data: String,
    },
    Exit {
        #[serde(rename = "sessionId")]
        session_id: String,
        #[serde(rename = "exitCode")]
        exit_code: Option<i32>,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalOpenRequest {
    #[serde(default)]
    pub shell: Option<String>,
    #[serde(default)]
    pub cwd: Option<String>,
    pub cols: u16,
    pub rows: u16,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalSessionInfo {
    pub session_id: String,
    pub shell: String,
    pub shell_path: String,
    pub cwd: String,
}
