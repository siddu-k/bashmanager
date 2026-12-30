import type {
  Analytics,
  Bootstrap,
  CommandRequest,
  ExeQueue,
  RunEvent,
  RunRecord,
  RunRequest,
  RuntimeInfo,
  ScriptDetail,
  ScriptMeta,
  TerminalEvent,
  TerminalOpenRequest,
  TerminalSessionInfo,
} from '../types';
import { normalizeQueue } from './queue';

interface MockScript extends ScriptMeta {
  content: string;
}

const SCRIPT_EXTENSIONS = ['sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd'];

const scriptSeeds: Array<{ path: string; favorite?: boolean; content: string }> = [
  {
    path: 'hello.sh',
    favorite: true,
    content: `#!/usr/bin/env bash
# Print a friendly greeting with local environment details.
set -euo pipefail

name="\${1:-operator}"
printf 'Hello, %s.\\n' "$name"
printf 'Host: %s\\n' "$(hostname)"
printf 'When: %s\\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')"
printf 'Where: %s\\n' "$(pwd)"
`,
  },
  {
    path: 'deploy/release.sh',
    favorite: true,
    content: `#!/usr/bin/env bash
# Build, verify, and publish a release tag.
set -euo pipefail

VERSION="\${1:-patch}"
BRANCH="\${2:-main}"

echo "→ Releasing $VERSION from $BRANCH"
git fetch --tags origin
git checkout "$BRANCH"
git pull --ff-only

echo "→ Running verification suite"
npm test
npm run build

TAG="v$(date +%Y.%m.%d)-$VERSION"
git tag -a "$TAG" -m "Release $TAG"
git push origin "$TAG"

echo "✓ Release $TAG published"
`,
  },
  {
    path: 'deploy/healthcheck.sh',
    content: `#!/usr/bin/env bash
# Probe each service endpoint and report latency.
set -euo pipefail

ENDPOINTS=(
  "https://api.example.com/health"
  "https://app.example.com/health"
)

for url in "\${ENDPOINTS[@]}"; do
  status=$(curl -s -o /dev/null -w '%{http_code} %{time_total}s' --max-time 5 "$url")
  printf '%-42s %s\\n' "$url" "$status"
done
`,
  },
  {
    path: 'maintenance/cleanup-logs.sh',
    favorite: true,
    content: `#!/usr/bin/env bash
# Remove application logs older than the retention window.
set -euo pipefail

LOG_DIR="\${1:-./logs}"
RETENTION_DAYS="\${2:-14}"

if [[ ! -d "$LOG_DIR" ]]; then
  echo "Log directory not found: $LOG_DIR" >&2
  exit 1
fi

echo "Cleaning $LOG_DIR (older than $RETENTION_DAYS days)"
find "$LOG_DIR" -type f -name '*.log' -mtime "+$RETENTION_DAYS" -print -delete
echo "✓ Cleanup complete"
`,
  },
  {
    path: 'maintenance/backup-home.sh',
    content: `#!/usr/bin/env bash
# Archive a source folder into a timestamped tarball.
set -euo pipefail

SOURCE_DIR="\${1:-$HOME/Documents}"
TARGET_DIR="\${2:-$HOME/Backups}"

if [[ ! -d "$SOURCE_DIR" ]]; then
  echo "Source directory not found: $SOURCE_DIR" >&2
  exit 1
fi

mkdir -p "$TARGET_DIR"
STAMP=$(date +%Y-%m-%d_%H-%M-%S)
ARCHIVE="$TARGET_DIR/backup_$STAMP.tar.gz"

echo "→ Archiving $SOURCE_DIR"
tar -czf "$ARCHIVE" -C "$(dirname "$SOURCE_DIR")" "$(basename "$SOURCE_DIR")"
echo "✓ Created $ARCHIVE"
`,
  },
  {
    path: 'examples/system-report.sh',
    content: `#!/usr/bin/env bash
# Summarize host, disk, and memory health in one pass.
set -euo pipefail

section() { printf '\\n\\033[1;33m== %s ==\\033[0m\\n' "$1"; }

section "System"
uname -a 2>/dev/null || ver

section "Uptime"
uptime 2>/dev/null || true

section "Disk"
df -h . 2>/dev/null || true

section "Top processes"
ps aux 2>/dev/null | head -n 8 || tasklist 2>/dev/null | head -n 10
`,
  },
  {
    path: 'examples/http-check.sh',
    content: `#!/usr/bin/env bash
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
    printf '%s\\n' "$body"
  else
    printf 'unreachable (%s)\\n' "$body" >&2
  fi
done
`,
  },
  {
    path: 'db/rotate-backups.sh',
    content: `#!/usr/bin/env bash
# Keep only the newest N database dumps.
set -euo pipefail

BACKUP_DIR="\${1:-./backups}"
KEEP="\${2:-10}"

echo "Rotating $BACKUP_DIR, keeping the newest $KEEP dumps"
ls -1t "$BACKUP_DIR"/dump-*.sql 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm -v
echo "✓ Rotation complete"
`,
  },
];

function detectRuntime(): RuntimeInfo {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = /Mac/i.test(ua) ? 'macos' : /Win/i.test(ua) ? 'windows' : 'linux';
  const osLabel = platform === 'macos' ? 'macOS' : platform === 'windows' ? 'Windows' : 'Linux';
  const workspacePath =
    platform === 'windows'
      ? 'C:\\Users\\you\\Documents\\bashmanager'
      : platform === 'macos'
        ? '/Users/you/Documents/bashmanager'
        : '/home/you/Documents/bashmanager';
  return {
    platform,
    osLabel,
    shell: 'bash',
    shellPath: platform === 'windows' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : '/bin/bash',
    bashPath: platform === 'windows' ? 'C:\\Program Files\\Git\\bin\\bash.exe' : '/bin/bash',
    workspacePath,
    defaultWorkspacePath: workspacePath,
    needsWorkspaceSetup: true,
    dataDir:
      platform === 'windows'
        ? 'C:\\Users\\you\\AppData\\Roaming\\bashmanager'
        : platform === 'macos'
          ? '/Users/you/Library/Application Support/bashmanager'
          : '/home/you/.local/share/bashmanager',
    version: '0.1.0 (preview)',
  };
}

function nowIso(): string {
  return new Date().toISOString();
}

function localDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function metaFrom(script: MockScript): ScriptMeta {
  const { content: _content, ...meta } = script;
  return { ...meta };
}

function normalizePath(input: string): string {
  const clean = input.trim().replace(/\\/g, '/');
  if (!clean) throw new Error('Invalid path: Path cannot be empty');
  if (clean.startsWith('/') || clean.includes(':') || clean.includes('\0')) {
    throw new Error('Invalid path: Use a relative path inside the workspace');
  }
  const parts = clean.split('/');
  for (const part of parts) {
    if (!part || part === '.' || part === '..') {
      throw new Error(`Invalid path: Invalid path segment in '${input}'`);
    }
  }
  return parts.join('/');
}

function extOf(path: string): string {
  const name = path.split('/').pop() || '';
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

function assertScriptExtension(path: string) {
  const ext = extOf(path);
  if (!SCRIPT_EXTENSIONS.includes(ext)) {
    throw new Error(
      `Invalid path: Unsupported script extension '.${ext}'. Use one of: ${SCRIPT_EXTENSIONS.join(', ')}`,
    );
  }
}

function outputFor(
  path: string,
  title: string,
  args: string[],
  env: Record<string, string> = {},
): string {
  if (path === 'hello.sh') {
    return `Hello, ${args[0] || env.WHO || 'operator'}.\nHost: workstation-01\nWhen: ${new Date().toISOString()}\nWhere: ${mockRuntime.workspacePath}\n`;
  }
  if (path === 'deploy/release.sh') {
    return [
      '\x1b[2m→\x1b[0m Releasing patch from main',
      '\x1b[2m→\x1b[0m Running verification suite',
      '  \x1b[32m✓\x1b[0m 42 tests passed',
      '  \x1b[32m✓\x1b[0m bundle built in 1.84s',
      '\x1b[2m→\x1b[0m Tagging release',
      '\x1b[1;32m✓ Release v2026.12.28-patch published\x1b[0m',
      '',
    ].join('\n');
  }
  if (path === 'deploy/healthcheck.sh') {
    return [
      'https://api.example.com/health           200 0.184s',
      'https://app.example.com/health           200 0.221s',
      '',
    ].join('\n');
  }
  if (path === 'maintenance/cleanup-logs.sh') {
    return [
      'Cleaning ./logs (older than 14 days)',
      './logs/worker-2026-12-01.log',
      './logs/api-2026-12-03.log',
      '\x1b[32m✓\x1b[0m Cleanup complete',
      '',
    ].join('\n');
  }
  if (path === 'maintenance/backup-home.sh') {
    return [
      '→ Archiving /home/you/Documents',
      '\x1b[32m✓\x1b[0m Created /home/you/Backups/backup_2026-12-28_09-41-02.tar.gz',
      '',
    ].join('\n');
  }
  if (path === 'examples/http-check.sh') {
    if (args.length === 0) {
      return 'Usage: examples/http-check.sh <url> [url...]\n';
    }
    return args.map((url) => `${url}${' '.repeat(Math.max(1, 42 - url.length))}200 0.183s`).join('\n') + '\n';
  }
  if (path === 'examples/system-report.sh') {
    return [
      '\x1b[1;33m== System ==\x1b[0m',
      'Linux workstation-01 6.8.0-51-generic x86_64 GNU/Linux',
      '',
      '\x1b[1;33m== Uptime ==\x1b[0m',
      ' 09:41:02 up 4 days,  2:17,  1 user,  load average: 0.31, 0.46, 0.52',
      '',
      '\x1b[1;33m== Disk ==\x1b[0m',
      'Filesystem      Size  Used Avail Use% Mounted on',
      '/dev/nvme0n1p2  476G  218G  234G  49% /',
      '',
      '\x1b[1;33m== Top processes ==\x1b[0m',
      'USER       PID %CPU %MEM    VSZ   RSS COMMAND',
      'you       2412  4.2  1.8 812400 148220 node dev-server',
      'you       1881  1.9  0.9 441200  74210 firefox',
      '',
    ].join('\n');
  }
  if (path === 'db/rotate-backups.sh') {
    return [
      'Rotating ./backups, keeping the newest 10 dumps',
      'removed ./backups/dump-2026-11-02.sql',
      '\x1b[32m✓\x1b[0m Rotation complete',
      '',
    ].join('\n');
  }
  return `Running ${title}...\nDone.\n`;
}

const MOCK_WORKSPACE_KEY = 'bashmanager.mock.workspace';
const MOCK_QUEUE_KEY = 'bashmanager.mock.queue.v1';

function readStoredMockWorkspace(): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(MOCK_WORKSPACE_KEY) : null;
  } catch {
    return null;
  }
}

function storeMockWorkspace(path: string) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(MOCK_WORKSPACE_KEY, path);
  } catch {
    // Best-effort persistence for the browser preview.
  }
}

function readStoredMockQueue(): ExeQueue {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(MOCK_QUEUE_KEY) : null;
    return normalizeQueue(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeQueue(null);
  }
}

function cloneQueue(queue: ExeQueue): ExeQueue {
  return {
    steps: queue.steps.map((step) => ({ ...step })),
    variables: queue.variables.map((variable) => ({ ...variable })),
    stopOnError: queue.stopOnError,
  };
}

let mockQueue: ExeQueue = readStoredMockQueue();

async function saveQueue(queue: ExeQueue): Promise<void> {
  mockQueue = cloneQueue(normalizeQueue(queue));
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MOCK_QUEUE_KEY, JSON.stringify(mockQueue));
    }
  } catch {
    // Best-effort persistence for the browser preview.
  }
}

const mockRuntime = detectRuntime();
let mockWorkspace = mockRuntime.workspacePath;
const storedMockWorkspace = readStoredMockWorkspace();
if (storedMockWorkspace) {
  mockWorkspace = storedMockWorkspace;
  mockRuntime.workspacePath = storedMockWorkspace;
  mockRuntime.needsWorkspaceSetup = false;
}
const scripts = new Map<string, MockScript>();
const folders = new Set<string>();
const locks = new Map<string, string>();
const sessionPasswords = new Map<string, string>();
const activeTimers = new Map<
  string,
  { cancelled: boolean; onCancelInput?: () => void }
>();
interface MockInputRun {
  emit: (text: string) => void;
  line: string;
  onLine: ((line: string) => void) | null;
}
const activeInputRuns = new Map<string, MockInputRun>();
const mockTerminals = new Map<
  string,
  { cwd: string; line: string; emit: (event: TerminalEvent) => void; sessionId: string }
>();

function buildScript(seed: { path: string; favorite?: boolean; content: string }): MockScript {
  const parts = seed.path.split('/');
  const fileName = parts[parts.length - 1];
  const name = fileName.replace(/\.[^.]+$/, '');
  const category = parts.slice(0, -1).join('/');
  const descriptionMatch = seed.content.match(/#\s*(.+)/);
  return {
    path: seed.path,
    name,
    category,
    extension: extOf(seed.path),
    size: new Blob([seed.content]).size,
    modifiedAt: new Date(Date.now() - (seed.path.length * 3.7 + 1) * 86_400_000).toISOString(),
    isLocked: false,
    isFavorite: Boolean(seed.favorite),
    description: descriptionMatch ? descriptionMatch[1].trim() : null,
    content: seed.content,
  };
}

function addParentFolders(path: string) {
  const parts = path.split('/');
  for (let i = 1; i < parts.length; i += 1) {
    folders.add(parts.slice(0, i).join('/'));
  }
}

for (const seed of scriptSeeds) {
  scripts.set(seed.path, buildScript(seed));
  addParentFolders(seed.path);
}

function sortedFolders(): string[] {
  return [...folders].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

function generateSeedRuns(): RunRecord[] {
  const now = new Date();
  const runs: RunRecord[] = [];
  const palette = scriptSeeds.map((s) => s.path);
  const counts = [3, 2, 1, 0, 4, 2, 1, 3, 0, 2, 5, 1, 2, 0, 3, 2, 4, 1, 0, 2, 1, 3, 2, 0, 4, 1, 2, 3, 1, 0];
  let seq = 0;
  for (let day = 0; day < 30; day += 1) {
    const count = counts[day];
    for (let i = 0; i < count; i += 1) {
      seq += 1;
      const isCommand = seq % 11 === 0;
      const scriptPath = palette[(day * 3 + i * 5 + 2) % palette.length];
      const started = new Date(
        now.getTime() -
          day * 86_400_000 -
          ((i * 2 + 1) * 3_600_000 + ((seq * 13) % 50) * 60_000),
      );
      const durationMs = 240 + ((day * 197 + i * 313 + seq * 41) % 5200);
      const finished = new Date(started.getTime() + durationMs);
      const failed = day !== 0 && (day * 3 + i * 2 + seq) % 7 === 0;
      const cancelled = !failed && day === 8 && i === 0;
      const status: RunRecord['status'] = cancelled ? 'cancelled' : failed ? 'failed' : 'success';
      const args =
        scriptPath === 'hello.sh'
          ? ['operator']
          : scriptPath === 'examples/http-check.sh' && !failed
            ? ['https://example.com']
            : [];
      if (isCommand) {
        const commands = ['git status', 'npm test', 'docker ps', 'df -h', 'uname -a'];
        const cmd = commands[seq % commands.length];
        runs.push({
          id: `seed-run-${seq}`,
          kind: 'command',
          target: mockWorkspace,
          title: cmd,
          command: cmd,
          args: [],
          startedAt: started.toISOString(),
          finishedAt: finished.toISOString(),
          durationMs: Math.min(durationMs, 1900),
          exitCode: failed ? 1 : 0,
          status,
          output: failed
            ? `\x1b[31mError:\x1b[0m command exited with status 1\n`
            : `\x1b[2m$\x1b[0m ${cmd}\n${cmd === 'git status' ? 'On branch main\nnothing to commit, working tree clean\n' : cmd === 'df -h' ? 'Filesystem      Size  Used Avail Use% Mounted on\n/dev/nvme0n1p2  476G  218G  234G  49% /\n' : 'ok\n'}`,
        });
      } else {
        const output = failed
          ? `\x1b[2m$\x1b[0m bash ${scriptPath} ${args.join(' ')}\n\x1b[2m→\x1b[0m Starting ${scriptPath}\n\x1b[31merror:\x1b[0m upstream service refused the connection (exit 1)\n`
          : cancelled
            ? `\x1b[2m$\x1b[0m bash ${scriptPath}\n\x1b[2m→\x1b[0m Waiting for lock...\n^C cancelled by operator\n`
            : `\x1b[2m$\x1b[0m bash ${scriptPath} ${args.join(' ')}\n${outputFor(scriptPath, scriptPath, args)}`;
        runs.push({
          id: `seed-run-${seq}`,
          kind: 'script',
          target: scriptPath,
          title: scriptPath,
          command: `bash ${scriptPath}${args.length ? ' ' + args.join(' ') : ''}`,
          args,
          startedAt: started.toISOString(),
          finishedAt: finished.toISOString(),
          durationMs,
          exitCode: cancelled ? null : failed ? 1 : 0,
          status,
          output,
        });
      }
    }
  }
  return runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

const runs: RunRecord[] = generateSeedRuns();

function computeAnalytics(): Analytics {
  const totalRuns = runs.length;
  const successCount = runs.filter((r) => r.status === 'success').length;
  const failedRuns = runs.filter((r) => r.status === 'failed').length;
  const avgDurationMs = totalRuns
    ? Math.round(runs.reduce((sum, r) => sum + r.durationMs, 0) / totalRuns)
    : 0;

  const days = new Map<string, { count: number; success: number; failed: number }>();
  for (const run of runs) {
    const key = localDateKey(new Date(run.startedAt));
    const entry = days.get(key) || { count: 0, success: 0, failed: 0 };
    entry.count += 1;
    if (run.status === 'success') entry.success += 1;
    if (run.status === 'failed') entry.failed += 1;
    days.set(key, entry);
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const activity = [];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const d = new Date(today.getTime() - offset * 86_400_000);
    const key = localDateKey(d);
    const entry = days.get(key) || { count: 0, success: 0, failed: 0 };
    activity.push({ date: key, ...entry });
  }
  const activeKeys = [...days.keys()];
  let streak = 0;
  let cursor = new Date(today);
  if (!days.has(localDateKey(cursor))) {
    cursor = new Date(cursor.getTime() - 86_400_000);
  }
  while (days.has(localDateKey(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getTime() - 86_400_000);
  }

  const agg = new Map<string, { title: string; runs: number; success: number; totalMs: number }>();
  for (const run of runs) {
    if (run.kind !== 'script') continue;
    const item = agg.get(run.target) || { title: run.title, runs: 0, success: 0, totalMs: 0 };
    item.title = run.title;
    item.runs += 1;
    if (run.status === 'success') item.success += 1;
    item.totalMs += run.durationMs;
    agg.set(run.target, item);
  }
  const topScripts = [...agg.entries()]
    .map(([path, item]) => ({
      path,
      title: item.title,
      runs: item.runs,
      successRate: item.runs ? (item.success / item.runs) * 100 : 0,
      avgDurationMs: item.runs ? Math.round(item.totalMs / item.runs) : 0,
    }))
    .sort((a, b) => b.runs - a.runs || a.title.localeCompare(b.title))
    .slice(0, 6);

  return {
    totalRuns,
    successRate: totalRuns ? (successCount / totalRuns) * 100 : 0,
    avgDurationMs,
    failedRuns,
    scriptsRun: new Set(runs.filter((r) => r.kind === 'script').map((r) => r.target)).size,
    activeDays: activeKeys.length,
    currentStreak: streak,
    activity,
    topScripts,
  };
}

function bootstrap(): Bootstrap {
  mockRuntime.workspacePath = mockWorkspace;
  return {
    runtime: { ...mockRuntime },
    scripts: [...scripts.values()].map(metaFrom),
    folders: sortedFolders(),
    runs: runs.slice(0, 400),
    analytics: computeAnalytics(),
    queue: cloneQueue(mockQueue),
  };
}

async function listFolders(): Promise<string[]> {
  return sortedFolders();
}

async function createFolder(path: string): Promise<string> {
  const clean = normalizePath(path);
  for (const part of clean.split('/')) {
    if (part.startsWith('.')) {
      throw new Error('Invalid path: Folder names cannot start with a dot');
    }
  }
  if (folders.has(clean)) {
    throw new Error(`Already exists: Folder already exists: ${clean}`);
  }
  if ([...scripts.keys()].some((scriptPath) => scriptPath === clean)) {
    throw new Error(`Already exists: A file already exists at ${clean}`);
  }
  addParentFolders(`${clean}/placeholder`);
  return clean;
}

function assertUnlocked(path: string, password: string | undefined, action: string) {
  const secret = locks.get(path);
  if (!secret) return;
  if (!password) {
    throw new Error(`Locked: This script is locked. Enter its password to ${action}.`);
  }
  if (password !== secret) {
    throw new Error(`Locked: Incorrect password. Enter it again to ${action}.`);
  }
}

function getScript(path: string): MockScript {
  const clean = normalizePath(path);
  const script = scripts.get(clean);
  if (!script) throw new Error(`Not found: Script not found: ${clean}`);
  return script;
}

async function readScript(path: string, password?: string): Promise<ScriptDetail> {
  const script = getScript(path);
  assertUnlocked(script.path, password, 'open it');
  return { meta: metaFrom(script), content: script.content };
}

async function saveScript(path: string, content: string, password?: string): Promise<ScriptMeta> {
  const script = getScript(path);
  assertUnlocked(script.path, password, 'save it');
  script.content = content;
  script.size = new Blob([content]).size;
  script.modifiedAt = nowIso();
  return metaFrom(script);
}

async function createScript(path: string, content?: string): Promise<ScriptDetail> {
  const clean = normalizePath(path);
  assertScriptExtension(clean);
  if (scripts.has(clean)) throw new Error(`Already exists: A script already exists at ${clean}`);
  const ext = extOf(clean);
  const defaultContent =
    ext === 'sh' || ext === 'bash' || ext === 'zsh'
      ? `#!/usr/bin/env bash\nset -euo pipefail\n\necho 'Hello from bashmanager'\n`
      : ext === 'ps1'
        ? `$ErrorActionPreference = 'Stop'\n\nWrite-Host 'Hello from bashmanager'\n`
        : `@echo off\r\necho Hello from bashmanager\r\n`;
  const script = buildScript({ path: clean, content: content ?? defaultContent });
  script.modifiedAt = nowIso();
  scripts.set(clean, script);
  addParentFolders(clean);
  return { meta: metaFrom(script), content: script.content };
}

async function deleteScript(path: string, password?: string): Promise<void> {
  const script = getScript(path);
  assertUnlocked(script.path, password, 'delete it');
  scripts.delete(script.path);
  locks.delete(script.path);
  sessionPasswords.delete(script.path);
}

async function renameScript(oldPath: string, newPath: string, password?: string): Promise<ScriptMeta> {
  const script = getScript(oldPath);
  const cleanNew = normalizePath(newPath);
  assertScriptExtension(cleanNew);
  if (scripts.has(cleanNew)) throw new Error(`Already exists: A script already exists at ${cleanNew}`);
  assertUnlocked(script.path, password, 'rename it');
  scripts.delete(script.path);
  const secret = locks.get(script.path);
  locks.delete(script.path);
  const session = sessionPasswords.get(script.path);
  sessionPasswords.delete(script.path);
  const fileName = cleanNew.split('/').pop() || cleanNew;
  const parts = cleanNew.split('/');
  script.path = cleanNew;
  script.name = fileName.replace(/\.[^.]+$/, '');
  script.category = parts.slice(0, -1).join('/');
  script.extension = extOf(cleanNew);
  script.modifiedAt = nowIso();
  scripts.set(cleanNew, script);
  addParentFolders(cleanNew);
  if (secret) locks.set(cleanNew, secret);
  if (session) sessionPasswords.set(cleanNew, session);
  for (const run of runs) {
    if (run.kind === 'script' && run.target === oldPath) {
      run.target = cleanNew;
      run.title = cleanNew;
    }
  }
  return metaFrom(script);
}

async function toggleFavorite(path: string): Promise<boolean> {
  const script = getScript(path);
  script.isFavorite = !script.isFavorite;
  return script.isFavorite;
}

async function setLock(path: string, password: string): Promise<ScriptMeta> {
  const script = getScript(path);
  if (password.trim().length < 3) throw new Error('Password must be at least 3 characters long');
  if (locks.has(script.path)) {
    throw new Error('This script is already locked. Remove the existing lock first.');
  }
  locks.set(script.path, password);
  script.isLocked = true;
  return metaFrom(script);
}

async function removeLock(path: string, password: string): Promise<ScriptMeta> {
  const script = getScript(path);
  const secret = locks.get(script.path);
  if (!secret) throw new Error('This script is not locked');
  if (secret !== password) {
    throw new Error('Locked: Incorrect password. Enter it again to remove the lock.');
  }
  locks.delete(script.path);
  sessionPasswords.delete(script.path);
  script.isLocked = false;
  return metaFrom(script);
}

async function runScript(request: RunRequest, onEvent: (event: RunEvent) => void): Promise<RunRecord> {
  const script = getScript(request.path);
  assertUnlocked(script.path, request.password, 'run it');
  if (request.password) sessionPasswords.set(script.path, request.password);
  const timer: { cancelled: boolean; onCancelInput?: () => void } = { cancelled: false };
  activeTimers.set(request.runId, timer);
  const started = new Date();
  const startedAt = started.toISOString();
  onEvent({ kind: 'started', runId: request.runId, pid: 4821, shell: 'bash' });
  const failed = script.path === 'examples/http-check.sh' && request.args.length === 0;
  const usesRead = Boolean(request.interactive && /\b(read|select)\b/.test(script.content));
  const inputRun: MockInputRun | null = usesRead
    ? {
        emit: (text) =>
          onEvent({ kind: 'output', runId: request.runId, stream: 'stdout', text }),
        line: '',
        onLine: null,
      }
    : null;
  if (inputRun) activeInputRuns.set(request.runId, inputRun);
  const startMs = Date.now();
  let ok = true;
  let output = '';
  try {
    if (usesRead && inputRun) {
      const promptMatch =
        script.content.match(/-(?:p|prompt)\s+(?:"([^"]*)"|'([^']*)')/) ??
        script.content.match(/PS3\s*=\s*(?:"([^"]*)"|'([^']*)')/);
      const prompt = promptMatch ? (promptMatch[1] ?? promptMatch[2] ?? '') : 'Input: ';
      output += prompt;
      onEvent({ kind: 'output', runId: request.runId, stream: 'stdout', text: prompt });
      const line = await new Promise<string | null>((resolve) => {
        if (timer.cancelled) {
          resolve(null);
          return;
        }
        inputRun.onLine = (value) => resolve(value);
        timer.onCancelInput = () => resolve(null);
      });
      timer.onCancelInput = undefined;
      if (line === null) {
        timer.cancelled = true;
        output += '^C\r\n';
        onEvent({ kind: 'output', runId: request.runId, stream: 'stdout', text: '^C\r\n' });
      } else {
        output += `${line}\r\n`;
        const reply = `Received input: ${line}\r\n`;
        output += reply;
        onEvent({ kind: 'output', runId: request.runId, stream: 'stdout', text: reply });
      }
    } else {
      const fullOutput = outputFor(script.path, script.path, request.args, request.env);
      output = fullOutput;
      const lines = fullOutput.split(/(?<=\n)/);
      for (const chunk of lines) {
        if (timer.cancelled) break;
        await new Promise((resolve) => window.setTimeout(resolve, 55 + Math.min(chunk.length, 60)));
        const stream = failed && /^Usage/.test(chunk) ? 'stderr' : 'stdout';
        onEvent({ kind: 'output', runId: request.runId, stream, text: chunk });
      }
      if (timer.cancelled) {
        output += '^C\n';
        onEvent({ kind: 'output', runId: request.runId, stream: 'stdout', text: '^C\n' });
      }
    }
  } catch {
    ok = false;
  } finally {
    activeInputRuns.delete(request.runId);
    activeTimers.delete(request.runId);
  }
  const durationMs = Math.max(1, Date.now() - startMs);
  const cancelled = timer.cancelled;
  const status = cancelled ? 'cancelled' : failed ? 'failed' : 'success';
  const record: RunRecord = {
    id: request.runId,
    kind: 'script',
    target: script.path,
    title: script.path,
    command: `bash ${script.path}${request.args.length ? ' ' + request.args.join(' ') : ''}`,
    args: request.args,
    startedAt,
    finishedAt: new Date(started.getTime() + durationMs).toISOString(),
    durationMs,
    exitCode: cancelled ? null : failed ? 2 : 0,
    status,
    output,
  };
  if (!ok) throw new Error('Preview run failed unexpectedly');
  runs.unshift(record);
  onEvent({
    kind: 'finished',
    runId: request.runId,
    exitCode: record.exitCode,
    durationMs,
    cancelled,
    status,
  });
  return record;
}

async function writeRunInput(runId: string, data: string): Promise<void> {
  const run = activeInputRuns.get(runId);
  if (!run) throw new Error('This run is no longer accepting input');
  for (const ch of data) {
    if (ch === '\r' || ch === '\n') {
      run.emit('\r\n');
      const line = run.line;
      run.line = '';
      const handler = run.onLine;
      run.onLine = null;
      handler?.(line);
    } else if (ch === '\u007f' || ch === '\b') {
      if (run.line.length > 0) {
        run.line = run.line.slice(0, -1);
        run.emit('\b \b');
      }
    } else if (ch === '\u0003') {
      run.line = '';
      run.emit('^C\r\n');
    } else if (ch >= ' ') {
      run.line += ch;
      run.emit(ch);
    }
  }
}

async function resizeRun(_runId: string, _cols: number, _rows: number): Promise<void> {
  // Interactive runs in preview mode have no real pseudo-terminal to resize.
}

async function runCommand(
  request: CommandRequest,
  onEvent: (event: RunEvent) => void,
): Promise<RunRecord> {
  const commandText = request.command.trim();
  if (!commandText) throw new Error('Enter a command to run');
  const timer = { cancelled: false };
  activeTimers.set(request.runId, timer);
  const started = new Date();
  onEvent({ kind: 'started', runId: request.runId, pid: 5120, shell: 'bash' });
  const lines =
    commandText.startsWith('echo ')
      ? [commandText.slice(5) + '\n']
      : commandText === 'ls'
        ? ['deploy/  examples/  hello.sh  maintenance/\n']
        : commandText === 'pwd'
          ? [mockWorkspace + '\n']
          : [`\x1b[2m$\x1b[0m ${commandText}\n`, 'ok (browser preview)\n'];
  const startMs = Date.now();
  const chunks: string[] = [`\x1b[2m$\x1b[0m ${commandText}\n`, ...lines];
  for (const chunk of chunks) {
    if (timer.cancelled) break;
    await new Promise((resolve) => window.setTimeout(resolve, 80));
    onEvent({ kind: 'output', runId: request.runId, stream: 'stdout', text: chunk });
  }
  activeTimers.delete(request.runId);
  const cancelled = timer.cancelled;
  const durationMs = Math.max(1, Date.now() - startMs);
  const status = cancelled ? 'cancelled' : 'success';
  const record: RunRecord = {
    id: request.runId,
    kind: 'command',
    target: request.cwd || mockWorkspace,
    title: commandText.slice(0, 64),
    command: commandText,
    args: [],
    startedAt: started.toISOString(),
    finishedAt: new Date(started.getTime() + durationMs).toISOString(),
    durationMs,
    exitCode: cancelled ? null : 0,
    status,
    output: chunks.join('') + (cancelled ? '^C\n' : ''),
  };
  runs.unshift(record);
  onEvent({
    kind: 'finished',
    runId: request.runId,
    exitCode: record.exitCode,
    durationMs,
    cancelled,
    status,
  });
  return record;
}

async function cancelRun(runId: string): Promise<boolean> {
  const timer = activeTimers.get(runId);
  if (!timer) return false;
  timer.cancelled = true;
  timer.onCancelInput?.();
  timer.onCancelInput = undefined;
  return true;
}

async function setWorkspace(path: string): Promise<Bootstrap> {
  const trimmed = path.trim();
  if (!trimmed) throw new Error('Invalid path: Workspace path cannot be empty');
  if (!/^(\/|[A-Za-z]:[\\/]|\\\\)/.test(trimmed)) {
    throw new Error('Invalid path: Workspace path must be an absolute folder path');
  }
  mockWorkspace = trimmed;
  mockRuntime.needsWorkspaceSetup = false;
  storeMockWorkspace(trimmed);
  return bootstrap();
}

function terminalPrompt(): string {
  const leaf = mockWorkspace.split(/[\\/]/).pop() || '~';
  const display = leaf === 'bashmanager' ? '~' : leaf;
  return `\x1b[38;2;214;242;90mbashmanager\x1b[0m \x1b[36m${display}\x1b[0m $ `;
}

async function terminalOpen(
  request: TerminalOpenRequest,
  onEvent: (event: TerminalEvent) => void,
): Promise<TerminalSessionInfo> {
  const sessionId = `mock-term-${Date.now()}`;
  const cwd = request.cwd
    ? `${mockWorkspace}${mockWorkspace.includes('\\') ? '\\' : '/'}${request.cwd.replace(/\//g, mockWorkspace.includes('\\') ? '\\' : '/')}`
    : mockWorkspace;
  mockTerminals.set(sessionId, { cwd, line: '', emit: onEvent, sessionId });
  window.setTimeout(() => {
    onEvent({
      kind: 'output',
      sessionId,
      data: `\x1b[2mbashmanager preview shell — browser mode\x1b[0m\r\n${terminalPrompt()}`,
    });
  }, 80);
  return { sessionId, shell: 'bash', shellPath: 'bash', cwd };
}

async function terminalWrite(sessionId: string, data: string): Promise<void> {
  const term = mockTerminals.get(sessionId);
  if (!term) return;
  const emit = (text: string) => term.emit({ kind: 'output', sessionId, data: text });
  if (data.startsWith('\x1b')) return;
  for (const ch of data) {
    if (ch === '\r' || ch === '\n') {
      emit('\r\n');
      const line = term.line.trim();
      term.line = '';
      if (!line) {
        emit(terminalPrompt());
      } else if (line === 'clear') {
        emit('\x1b[2J\x1b[H' + terminalPrompt());
      } else if (line === 'help') {
        emit(
          'Preview shell supports: help, clear, pwd, ls, echo, whoami, date, uname\r\n' +
            terminalPrompt(),
        );
      } else if (line === 'pwd') {
        emit(term.cwd + '\r\n' + terminalPrompt());
      } else if (line === 'ls') {
        emit('deploy/  examples/  hello.sh  maintenance/\r\n' + terminalPrompt());
      } else if (line === 'whoami') {
        emit('operator\r\n' + terminalPrompt());
      } else if (line === 'date') {
        emit(new Date().toString() + '\r\n' + terminalPrompt());
      } else if (line === 'uname') {
        emit('Linux bashmanager-preview 6.8.0 x86_64 GNU/Linux\r\n' + terminalPrompt());
      } else if (line.startsWith('echo ')) {
        emit(line.slice(5) + '\r\n' + terminalPrompt());
      } else {
        emit(`\x1b[31m${line}: command not found\x1b[0m\r\n` + terminalPrompt());
      }
    } else if (ch === '\u007f' || ch === '\b') {
      if (term.line.length > 0) {
        term.line = term.line.slice(0, -1);
        emit('\b \b');
      }
    } else if (ch === '\u0003') {
      term.line = '';
      emit('^C\r\n' + terminalPrompt());
    } else if (ch >= ' ') {
      term.line += ch;
      emit(ch);
    }
  }
}

async function terminalResize(_sessionId: string, _cols: number, _rows: number): Promise<void> {
  // no-op in preview
}

async function terminalClose(sessionId: string): Promise<void> {
  mockTerminals.delete(sessionId);
}

export const mockApi = {
  bootstrap,
  refreshScripts: async () => [...scripts.values()].map(metaFrom),
  listFolders,
  createFolder,
  readScript,
  saveScript,
  createScript,
  deleteScript,
  renameScript,
  toggleFavorite,
  setLock,
  removeLock,
  saveQueue,
  setWorkspace,
  openWorkspaceFolder: async () => undefined,
  runScript,
  runCommand,
  writeRunInput,
  resizeRun,
  cancelRun,
  listRuns: async (limit = 500) => runs.slice(0, limit),
  clearRuns: async () => {
    const count = runs.length;
    runs.length = 0;
    return count;
  },
  getAnalytics: async () => computeAnalytics(),
  terminalOpen,
  terminalWrite,
  terminalResize,
  terminalClose,
};
