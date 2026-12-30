export type View = 'scripts' | 'queue' | 'terminal' | 'runs' | 'insights' | 'settings';

export interface ScriptMeta {
  path: string;
  name: string;
  category: string;
  extension: string;
  size: number;
  modifiedAt: string;
  isLocked: boolean;
  isFavorite: boolean;
  description: string | null;
}

export interface ScriptDetail {
  meta: ScriptMeta;
  content: string;
}

export type RunStatus = 'success' | 'failed' | 'cancelled';
export type RunKind = 'script' | 'command';

export interface RunRecord {
  id: string;
  kind: RunKind;
  target: string;
  title: string;
  command: string;
  args: string[];
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  exitCode: number | null;
  status: RunStatus;
  output: string;
}

export interface RunRequest {
  runId: string;
  path: string;
  args: string[];
  password?: string;
  env?: Record<string, string>;
  /** Run inside a pseudo-terminal so the script can prompt for live input. */
  interactive?: boolean;
}

export interface QueueStep {
  id: string;
  scriptPath: string;
  argsTemplate: string;
  captureKey: string;
  x: number;
  y: number;
}

export interface QueueVariable {
  id: string;
  key: string;
  value: string;
  x: number;
  y: number;
}

export interface ExeQueue {
  steps: QueueStep[];
  variables: QueueVariable[];
  stopOnError: boolean;
}

export type QueueStepStatus =
  | 'queued'
  | 'running'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'skipped';

export interface QueueStepRuntime {
  status: QueueStepStatus;
  exitCode?: number | null;
  durationMs?: number;
  output?: string;
}

export type QueueRunStatus = 'idle' | 'running' | 'success' | 'failed' | 'cancelled';

export interface CommandRequest {
  runId: string;
  command: string;
  cwd?: string;
}

export interface RunStartedEvent {
  kind: 'started';
  runId: string;
  pid: number | null;
  shell: string;
}

export interface RunOutputEvent {
  kind: 'output';
  runId: string;
  stream: 'stdout' | 'stderr';
  text: string;
}

export interface RunFinishedEvent {
  kind: 'finished';
  runId: string;
  exitCode: number | null;
  durationMs: number;
  cancelled: boolean;
  status: RunStatus;
}

export type RunEvent = RunStartedEvent | RunOutputEvent | RunFinishedEvent;

export interface ActivityDay {
  date: string;
  count: number;
  success: number;
  failed: number;
}

export interface TopScript {
  path: string;
  title: string;
  runs: number;
  successRate: number;
  avgDurationMs: number;
}

export interface Analytics {
  totalRuns: number;
  successRate: number;
  avgDurationMs: number;
  failedRuns: number;
  scriptsRun: number;
  activeDays: number;
  currentStreak: number;
  activity: ActivityDay[];
  topScripts: TopScript[];
}

export interface RuntimeInfo {
  platform: string;
  osLabel: string;
  shell: string;
  shellPath: string | null;
  bashPath: string | null;
  workspacePath: string;
  defaultWorkspacePath: string;
  needsWorkspaceSetup: boolean;
  dataDir: string;
  version: string;
}

export interface Bootstrap {
  runtime: RuntimeInfo;
  scripts: ScriptMeta[];
  folders: string[];
  runs: RunRecord[];
  analytics: Analytics;
  queue: ExeQueue;
}

export interface TerminalOpenRequest {
  shell?: string | null;
  cwd?: string | null;
  cols: number;
  rows: number;
}

export interface TerminalSessionInfo {
  sessionId: string;
  shell: string;
  shellPath: string;
  cwd: string;
}

export interface TerminalOutputEvent {
  kind: 'output';
  sessionId: string;
  data: string;
}

export interface TerminalExitEvent {
  kind: 'exit';
  sessionId: string;
  exitCode: number | null;
}

export type TerminalEvent = TerminalOutputEvent | TerminalExitEvent;

export type PasswordPromptMode = 'open' | 'run' | 'delete' | 'rename' | 'remove-lock';

export interface PasswordPrompt {
  mode: PasswordPromptMode;
  path: string;
  newPath?: string;
  error?: string;
  busy?: boolean;
  context?: 'script' | 'queue';
}

export interface ConfirmDialogState {
  kind: 'delete-script' | 'clear-runs' | 'discard-switch' | 'clear-queue';
  path?: string;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
}

export type ToastTone = 'info' | 'success' | 'error';

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}
