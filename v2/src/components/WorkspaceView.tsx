import {
  FileCode2,
  Folder,
  FolderOpen,
  History,
  Loader2,
  Lock,
  PanelRight,
  Play,
  Plus,
  Save,
  ShieldCheck,
  Square,
  Star,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAppStore } from '../lib/store';
import { cn, copyText, errorMessage, lineCount, parentPath } from '../lib/utils';
import { CodeEditor } from './CodeEditor';
import { Inspector } from './Inspector';
import { RunConsole } from './RunConsole';

function EmptyWorkspace() {
  const runtime = useAppStore((state) => state.runtime);
  const openNewScript = useAppStore((state) => state.openNewScript);
  const setView = useAppStore((state) => state.setView);
  const toast = useAppStore((state) => state.toast);

  const openFolder = async () => {
    try {
      await api.openWorkspaceFolder();
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  };

  const features = [
    {
      icon: Folder,
      title: 'Plain files',
      text: 'Scripts stay on disk, sorted into folders you control.',
    },
    {
      icon: Zap,
      title: 'Live output',
      text: 'Stream stdout and stderr while a script is still running.',
    },
    {
      icon: History,
      title: 'Run history',
      text: 'Every execution is timed, stored locally, and searchable.',
    },
  ];

  return (
    <div className="grid-surface relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto bg-[#080b0a] p-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_12%,rgba(214,242,90,0.1),transparent_46%)]" />
      <div className="pointer-events-none absolute -right-10 top-1/2 -translate-y-1/2 select-none font-mono text-[340px] font-bold leading-none tracking-[-0.1em] text-white/[0.022]">
        &gt;_
      </div>

      <div className="animate-rise relative z-10 w-full max-w-[560px]">
        <div className="inline-flex items-center gap-2 rounded-full border border-line bg-panel-2/80 px-3 py-1.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-[#a9b8ae]">
          <span className="h-1.5 w-1.5 rounded-full bg-lime" />
          Local-first script workbench
        </div>
        <h1 className="text-balance mt-5 text-[38px] font-semibold leading-[1.04] tracking-[-0.045em] text-ivory">
          Your scripts deserve a <span className="text-lime">proper workbench.</span>
        </h1>
        <p className="mt-4 max-w-[470px] text-[13.5px] leading-relaxed text-[#8fa096]">
          This workspace is empty. Add shell scripts to the folder or create your first file — bashmanager
          keeps everything local, organized, and one shortcut away from running.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <button type="button" className="btn btn-primary btn-lg" onClick={openNewScript}>
            <Plus size={16} strokeWidth={2.4} />
            Create first script
          </button>
          <button type="button" className="btn btn-outline btn-lg" onClick={() => void openFolder()}>
            <FolderOpen size={15} />
            Open folder
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-lg px-3"
            onClick={() => setView('settings')}
          >
            Change workspace
          </button>
        </div>

        <div className="mt-9 grid grid-cols-3 gap-2.5">
          {features.map((feature) => (
            <div
              key={feature.title}
              className="rounded-xl border border-line bg-panel/75 p-3.5 backdrop-blur-sm"
            >
              <feature.icon size={15} className="text-lime" />
              <div className="mt-2.5 text-[12.5px] font-medium text-ivory">{feature.title}</div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#7f9086]">{feature.text}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 flex items-center gap-2 font-mono text-[10.5px] text-faint">
          <FolderOpen size={11} className="shrink-0" />
          <span className="truncate">{runtime?.workspacePath ?? 'Workspace folder'}</span>
        </div>
      </div>
    </div>
  );
}

function NoSelection() {
  const openNewScript = useAppStore((state) => state.openNewScript);
  return (
    <div className="grid-surface flex min-h-0 flex-1 flex-col items-center justify-center bg-[#080b0a] p-8 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-panel-2 text-lime shadow-[0_18px_50px_-24px_rgba(214,242,90,0.4)]">
        <FileCode2 size={20} />
      </div>
      <h2 className="mt-4 text-[20px] font-semibold tracking-[-0.03em] text-ivory">
        Pick a script to begin
      </h2>
      <p className="mt-2 max-w-[320px] text-[12.5px] leading-relaxed text-muted">
        Choose a script from the library to edit, inspect, and run it.
      </p>
      <button type="button" className="btn btn-secondary mt-5" onClick={openNewScript}>
        <Plus size={14} />
        New script
      </button>
    </div>
  );
}

function commandPrefix(path: string, extension: string, shell?: string): string {
  const name = path.split('/').pop() ?? path;
  if (extension === 'ps1') return `pwsh ./${name}`;
  if (extension === 'bat' || extension === 'cmd') return `./${name}`;
  if (extension === 'fish') return `fish ./${name}`;
  if (extension === 'zsh') return `zsh ./${name}`;
  return `${shell && shell !== 'bash' && shell !== 'zsh' ? 'bash' : 'bash'} ./${name}`;
}

export function WorkspaceView() {
  const scripts = useAppStore((state) => state.scripts);
  const detail = useAppStore((state) => state.detail);
  const loadingScript = useAppStore((state) => state.loadingScript);
  const draft = useAppStore((state) => state.draft);
  const savedContent = useAppStore((state) => state.savedContent);
  const runArgs = useAppStore((state) => state.runArgs);
  const setRunArgs = useAppStore((state) => state.setRunArgs);
  const setDraft = useAppStore((state) => state.setDraft);
  const saveCurrent = useAppStore((state) => state.saveCurrent);
  const runCurrent = useAppStore((state) => state.runCurrent);
  const cancelCurrentRun = useAppStore((state) => state.cancelCurrentRun);
  const activeRun = useAppStore((state) => state.activeRun);
  const toggleFavorite = useAppStore((state) => state.toggleFavorite);
  const openLockDialog = useAppStore((state) => state.openLockDialog);
  const requestRemoveLock = useAppStore((state) => state.requestRemoveLock);
  const toggleInspector = useAppStore((state) => state.toggleInspector);
  const inspectorOpen = useAppStore((state) => state.inspectorOpen);
  const runtime = useAppStore((state) => state.runtime);
  const editorFontSize = useAppStore((state) => state.editorFontSize);
  const wordWrap = useAppStore((state) => state.wordWrap);
  const toast = useAppStore((state) => state.toast);

  if (!detail) {
    if (loadingScript) {
      return (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-[#080b0a]">
          <div className="flex items-center gap-2.5 text-[12.5px] text-muted">
            <Loader2 size={16} className="animate-spin-slow text-lime" />
            Opening script…
          </div>
        </div>
      );
    }
    if (scripts.length === 0) return <EmptyWorkspace />;
    return <NoSelection />;
  }

  const dirty = draft !== savedContent;
  const category = parentPath(detail.meta.path);
  const fileName = detail.meta.path.split('/').pop() ?? detail.meta.path;
  const runningThisScript = activeRun?.path === detail.meta.path;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-[62px] shrink-0 items-center justify-between gap-3 border-b border-line bg-[#0b100e] pl-5 pr-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-line bg-panel-2 text-lime">
            <FileCode2 size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-faint">
              <Folder size={9.5} />
              <span className="truncate">{category || 'root'}</span>
              {detail.meta.isLocked && (
                <>
                  <span className="text-line-strong">/</span>
                  <Lock size={9.5} className="text-amber" />
                  <span className="text-amber/80">locked</span>
                </>
              )}
            </div>
            <div className="mt-1 flex min-w-0 items-center gap-2">
              <span className="truncate text-[14px] font-semibold tracking-[-0.015em] text-ivory">
                {fileName}
              </span>
              {dirty ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber/20 bg-amber/[0.08] px-1.5 py-[1.5px] text-[9.5px] font-medium text-amber">
                  <span className="h-1 w-1 rounded-full bg-amber" />
                  Unsaved
                </span>
              ) : (
                <span className="shrink-0 text-[10px] text-faint">Saved</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className={cn('icon-btn', detail.meta.isFavorite && 'is-active')}
            onClick={() => void toggleFavorite(detail.meta.path)}
            title={detail.meta.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            aria-label={detail.meta.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Star
              size={15}
              className={detail.meta.isFavorite ? 'fill-lime' : undefined}
            />
          </button>
          <button
            type="button"
            className={cn(
              'icon-btn',
              detail.meta.isLocked && 'bg-amber/10 text-amber hover:bg-amber/15 hover:text-amber',
            )}
            onClick={() =>
              detail.meta.isLocked
                ? requestRemoveLock(detail.meta.path)
                : openLockDialog(detail.meta.path)
            }
            title={detail.meta.isLocked ? 'Remove password lock' : 'Lock script with a password'}
            aria-label={detail.meta.isLocked ? 'Remove password lock' : 'Lock script with a password'}
          >
            <Lock size={15} />
          </button>
          <button
            type="button"
            className={cn('icon-btn hidden min-[1380px]:inline-flex', inspectorOpen && 'is-active')}
            onClick={toggleInspector}
            title={inspectorOpen ? 'Hide inspector' : 'Show inspector'}
            aria-label="Toggle inspector"
          >
            <PanelRight size={15} />
          </button>

          <div className="mx-1.5 h-5 w-px bg-line" />

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void saveCurrent()}
            disabled={!dirty}
            title="Save script (Ctrl S)"
          >
            <Save size={14} />
            Save
          </button>

          {runningThisScript ? (
            <button
              type="button"
              className="btn btn-danger min-w-[82px]"
              onClick={() => void cancelCurrentRun()}
              title="Stop process"
            >
              <Square size={11} fill="currentColor" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary min-w-[82px]"
              onClick={() => void runCurrent()}
              disabled={Boolean(activeRun)}
              title="Run script (Ctrl Enter)"
            >
              <Play size={13.5} fill="currentColor" />
              Run
            </button>
          )}
        </div>
      </header>

      <div className="flex h-[42px] shrink-0 items-center gap-2.5 border-b border-line bg-[#0b100e] pl-5 pr-4">
        <span
          className="hidden shrink-0 items-center font-mono text-[11px] text-faint sm:flex"
          title={`Run ${detail.meta.path}`}
        >
          <span className="mr-1.5 text-lime">$</span>
          <span className="max-w-[210px] truncate text-[#9caaa1]">
            {commandPrefix(detail.meta.path, detail.meta.extension, runtime?.shell)}
          </span>
        </span>
        <span className="hidden h-4 w-px bg-line sm:block" />
        <input
          value={runArgs}
          onChange={(event) => setRunArgs(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void runCurrent();
            }
          }}
          placeholder="Add arguments… (use quotes for spaces)"
          className="h-full min-w-0 flex-1 bg-transparent font-mono text-[11.5px] text-ivory outline-none placeholder:text-faint/80"
          spellCheck={false}
          autoComplete="off"
          aria-label="Script arguments"
        />
        <button
          type="button"
          className="hidden items-center gap-1 rounded-md px-1.5 py-1 text-[10px] text-faint transition-colors hover:bg-white/[0.04] hover:text-muted md:flex"
          title="Copy run command"
          onClick={() => {
            const cmd = `${commandPrefix(detail.meta.path, detail.meta.extension, runtime?.shell)} ${runArgs}`.trim();
            void copyText(cmd).then((ok) =>
              toast(ok ? 'Command copied' : 'Could not access the clipboard', ok ? 'success' : 'error'),
            );
          }}
        >
          <span className="kbd">Ctrl</span>
          <span className="kbd">↵</span>
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 bg-[#0c110f]">
            <CodeEditor
              value={draft}
              onChange={setDraft}
              fontSize={editorFontSize}
              wordWrap={wordWrap}
            />
            {detail.meta.isLocked && (
              <div className="pointer-events-none absolute right-4 top-3 flex items-center gap-1.5 rounded-full border border-amber/20 bg-[#0d1210]/90 px-2 py-1 font-mono text-[9.5px] text-amber/90 backdrop-blur-sm">
                <ShieldCheck size={10} />
                unlocked for this session
              </div>
            )}
            <div className="pointer-events-none absolute bottom-3 right-4 hidden items-center gap-2 rounded-md border border-line bg-[#0a0f0d]/90 px-2 py-1 font-mono text-[9.5px] text-faint backdrop-blur-sm sm:flex">
              <span>UTF-8</span>
              <span className="text-line-strong">·</span>
              <span>LF</span>
              <span className="text-line-strong">·</span>
              <span>{lineCount(draft)} lines</span>
              <span className="text-line-strong">·</span>
              <span className="uppercase">{detail.meta.extension}</span>
            </div>
          </div>
          <RunConsole />
        </div>
        {inspectorOpen && <Inspector />}
      </div>
    </div>
  );
}
