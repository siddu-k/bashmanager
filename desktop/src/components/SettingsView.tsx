import { useEffect, useState, type ReactNode } from 'react';
import {
  Check,
  Database,
  Folder,
  FolderOpen,
  Keyboard,
  Monitor,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Type,
} from 'lucide-react';
import { pickWorkspaceFolder } from '../lib/api';
import { useAppStore } from '../lib/store';
import { cn, errorMessage, normalizeWorkspaceForDisplay } from '../lib/utils';

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line/70 py-3.5 last:border-b-0">
      <div className="min-w-0">
        <div className="text-[12.5px] font-medium text-[#e2e8e0]">{title}</div>
        <div className="mt-0.5 text-[11.5px] leading-relaxed text-faint">{description}</div>
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={cn(
        'relative h-[22px] w-[38px] rounded-full border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime/80',
        checked
          ? 'border-lime/50 bg-lime/80'
          : 'border-line-strong bg-panel-3 hover:border-[#3a4f44]',
      )}
    >
      <span
        className={cn(
          'absolute top-1/2 h-[16px] w-[16px] -translate-y-1/2 rounded-full shadow-sm transition-all duration-150',
          checked ? 'left-[18px] bg-[#101604]' : 'left-[2px] bg-[#9aa89f]',
        )}
      />
    </button>
  );
}

const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ['Ctrl', 'K'], label: 'Open command palette' },
  { keys: ['Ctrl', 'S'], label: 'Save current script' },
  { keys: ['Ctrl', '↵'], label: 'Run current script' },
  { keys: ['F5'], label: 'Run current script (desktop)' },
  { keys: ['Ctrl', 'B'], label: 'Toggle inspector' },
  { keys: ['Ctrl', '1'], label: 'Go to scripts' },
  { keys: ['Ctrl', '2'], label: 'Go to terminal' },
  { keys: ['Ctrl', '3'], label: 'Go to run history' },
  { keys: ['Ctrl', '4'], label: 'Go to insights' },
  { keys: ['Ctrl', '5'], label: 'Go to settings' },
  { keys: ['Ctrl', ','], label: 'Open settings' },
  { keys: ['Ctrl', 'Shift', 'O'], label: 'Switch workspace' },
  { keys: ['/'], label: 'Focus script search' },
  { keys: ['N'], label: 'New script' },
];

export function SettingsView() {
  const runtime = useAppStore((state) => state.runtime);
  const changeWorkspace = useAppStore((state) => state.changeWorkspace);
  const editorFontSize = useAppStore((state) => state.editorFontSize);
  const setFontSize = useAppStore((state) => state.setFontSize);
  const wordWrap = useAppStore((state) => state.wordWrap);
  const toggleWordWrap = useAppStore((state) => state.toggleWordWrap);
  const inspectorOpen = useAppStore((state) => state.inspectorOpen);
  const toggleInspector = useAppStore((state) => state.toggleInspector);
  const toast = useAppStore((state) => state.toast);

  const [workspaceInput, setWorkspaceInput] = useState(runtime?.workspacePath ?? '');
  const [switching, setSwitching] = useState(false);

  useEffect(() => {
    setWorkspaceInput(runtime?.workspacePath ?? '');
  }, [runtime?.workspacePath]);

  const trimmedWorkspace = workspaceInput.trim();
  const workspaceChanged =
    trimmedWorkspace.length > 0 &&
    normalizeWorkspaceForDisplay(trimmedWorkspace) !==
      normalizeWorkspaceForDisplay(runtime?.workspacePath ?? '');

  const browse = async () => {
    try {
      const picked = await pickWorkspaceFolder();
      if (picked) setWorkspaceInput(picked);
      else if (!('__TAURI_INTERNALS__' in window)) {
        toast('Folder browsing is available in the desktop app. Type a path below to switch.', 'info');
      }
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  };

  const applyWorkspace = async () => {
    if (!workspaceChanged || switching) return;
    setSwitching(true);
    try {
      await changeWorkspace(trimmedWorkspace);
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[#080b0a]">
      <header className="flex h-[62px] shrink-0 items-center justify-between gap-4 border-b border-line bg-[#0b100e] px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-panel-2 text-muted">
            <Settings size={17} />
          </div>
          <div className="min-w-0">
            <h1 className="text-[14px] font-semibold tracking-[-0.015em] text-ivory">Settings</h1>
            <p className="mt-0.5 truncate text-[11px] text-faint">
              Workspace, editor preferences, and local runtime
            </p>
          </div>
        </div>
        <span className="rounded-full border border-line bg-panel-2 px-2.5 py-1 font-mono text-[10px] text-faint">
          v{runtime?.version ?? '0.1.0'}
        </span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div className="mx-auto max-w-[880px] space-y-4">
          <section className="card p-5">
            <div className="flex items-center gap-2">
              <Folder size={15} className="text-lime" />
              <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-ivory">Workspace</h2>
            </div>
            <p className="mt-1.5 max-w-[600px] text-[12px] leading-relaxed text-muted">
              bashmanager works directly on plain files inside one local folder. Switching folders
              reloads the library and keeps run history separate per workspace.
            </p>

            <div className="mt-4">
              <label className="field-label" htmlFor="workspace-path">
                Workspace folder
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[240px] flex-1">
                  <FolderOpen
                    size={14}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
                  />
                  <input
                    id="workspace-path"
                    value={workspaceInput}
                    onChange={(event) => setWorkspaceInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void applyWorkspace();
                    }}
                    className="input selectable pl-9 font-mono text-[11.5px]"
                    spellCheck={false}
                    autoComplete="off"
                    placeholder="/path/to/your/scripts"
                  />
                </div>
                <button type="button" className="btn btn-secondary" onClick={() => void browse()}>
                  <FolderOpen size={14} />
                  Browse…
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!workspaceChanged || switching}
                  onClick={() => void applyWorkspace()}
                >
                  {switching ? 'Switching…' : 'Switch workspace'}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-faint">
                Folders become collections in the library. Scripts stay exactly where you put them.
              </p>
            </div>

            <div className="mt-5 grid gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-panel-2/60 px-3.5 py-3">
                <div className="mono-label text-[9px]">Platform</div>
                <div className="mt-1.5 truncate text-[12.5px] font-medium text-[#dbe3dc]">
                  {runtime?.osLabel ?? '—'}
                </div>
              </div>
              <div className="rounded-xl border border-line bg-panel-2/60 px-3.5 py-3">
                <div className="mono-label text-[9px]">Default shell</div>
                <div className="mt-1.5 truncate font-mono text-[11px] text-[#dbe3dc]" title={runtime?.shellPath ?? ''}>
                  {runtime?.shell ?? '—'}
                  <span className="text-faint"> · {runtime?.shellPath ?? 'auto'}</span>
                </div>
              </div>
              <div className="rounded-xl border border-line bg-panel-2/60 px-3.5 py-3">
                <div className="mono-label flex items-center gap-1 text-[9px]">
                  <Database size={9} /> Local data
                </div>
                <div
                  className="mt-1.5 truncate font-mono text-[10.5px] text-[#dbe3dc]"
                  title={runtime?.dataDir ?? ''}
                >
                  {runtime?.dataDir ?? '—'}
                </div>
              </div>
            </div>
          </section>

          <section className="card p-5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal size={15} className="text-sky" />
              <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-ivory">Editor</h2>
            </div>
            <div className="mt-3">
              <SettingRow
                title="Editor font size"
                description="Adjust the monospace size used in the script editor."
              >
                <Type size={13} className="text-faint" />
                <input
                  type="range"
                  min={11}
                  max={22}
                  step={1}
                  value={editorFontSize}
                  onChange={(event) => setFontSize(Number(event.target.value))}
                  className="h-1 w-[130px] accent-[#d6f25a]"
                  aria-label="Editor font size"
                />
                <span className="w-9 text-right font-mono text-[11.5px] text-[#cbd5ce]">
                  {editorFontSize}px
                </span>
              </SettingRow>
              <SettingRow
                title="Wrap long lines"
                description="Soft-wrap lines that extend past the editor edge."
              >
                <Toggle checked={wordWrap} onChange={toggleWordWrap} label="Wrap long lines" />
              </SettingRow>
              <SettingRow
                title="Show inspector"
                description="Display file details, reliability, and protection controls beside the editor."
              >
                <Toggle checked={inspectorOpen} onChange={toggleInspector} label="Show inspector" />
              </SettingRow>
            </div>
          </section>

          <section className="card p-5">
            <div className="flex items-center gap-2">
              <Monitor size={15} className="text-mint" />
              <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-ivory">
                How bashmanager runs scripts
              </h2>
            </div>
            <div className="mt-3.5 grid gap-2.5 md:grid-cols-3">
              {[
                {
                  title: '.sh / .bash',
                  text: 'Executed through the detected bash or Git Bash with the workspace as the working directory.',
                },
                {
                  title: '.zsh / .fish',
                  text: 'Run with the matching shell when installed; otherwise the system shell executes the script.',
                },
                {
                  title: '.ps1 / .bat / .cmd',
                  text: 'Use PowerShell or cmd on Windows with process-group cancellation and streaming output.',
                },
              ].map((item) => (
                <div key={item.title} className="rounded-xl border border-line bg-panel-2/50 p-3.5">
                  <div className="font-mono text-[11px] font-medium text-lime">{item.title}</div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-faint">{item.text}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="card p-5">
            <div className="flex items-center gap-2">
              <Keyboard size={15} className="text-amber" />
              <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-ivory">
                Keyboard shortcuts
              </h2>
            </div>
            <div className="mt-3.5 grid gap-x-8 gap-y-2 sm:grid-cols-2">
              {SHORTCUTS.map((shortcut) => (
                <div
                  key={shortcut.label}
                  className="flex items-center justify-between gap-3 border-b border-line/60 py-1.5"
                >
                  <span className="text-[12px] text-[#b9c4bc]">{shortcut.label}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {shortcut.keys.map((key) => (
                      <span key={key} className="kbd">
                        {key}
                      </span>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="flex items-start gap-3 rounded-2xl border border-lime/15 bg-lime/[0.035] p-4">
            <ShieldCheck size={17} className="mt-0.5 shrink-0 text-lime" />
            <div>
              <div className="text-[12.5px] font-medium text-[#e3efc4]">Local-first by design</div>
              <p className="mt-1 max-w-[680px] text-[11.5px] leading-relaxed text-[#90a28b]">
                Your scripts never leave this folder. Run history and analytics live in a local
                SQLite database; script locks are hashed with Argon2 and stored beside it. Nothing
                is sent to a server.
              </p>
              <div className="mt-2 flex items-center gap-1.5 font-mono text-[10px] text-[#7e9079]">
                <Check size={11} className="text-lime" />
                No account, no telemetry, no cloud sync
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
