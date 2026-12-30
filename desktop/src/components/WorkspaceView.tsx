import {
  Copy,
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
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
    <div className="grid-surface relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto bg-background p-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(255,255,255,0.05),transparent_50%)]" />
      <div className="pointer-events-none absolute -right-6 top-1/2 -translate-y-1/2 select-none font-mono text-[320px] font-bold leading-none tracking-[-0.1em] text-foreground/[0.025]">
        &gt;_
      </div>

      <div className="animate-rise relative z-10 w-full max-w-[560px]">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-foreground/70" />
          Local-first script workbench
        </div>
        <h1 className="text-balance mt-5 text-[38px] font-semibold leading-[1.04] tracking-[-0.045em] text-foreground">
          Your scripts deserve a <span className="text-muted-foreground">proper workbench.</span>
        </h1>
        <p className="mt-4 max-w-[470px] text-[13.5px] leading-relaxed text-muted-foreground">
          This workspace is empty. Add shell scripts to the folder or create your first file —
          bashmanager keeps everything local, organized, and one shortcut away from running.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Button size="lg" className="h-10 px-4" onClick={() => openNewScript()}>
            <Plus />
            Create first script
          </Button>
          <Button variant="outline" size="lg" className="h-10 px-4" onClick={() => void openFolder()}>
            <FolderOpen />
            Open folder
          </Button>
          <Button
            variant="ghost"
            size="lg"
            className="h-10 px-3 text-muted-foreground"
            onClick={() => setView('settings')}
          >
            Change workspace
          </Button>
        </div>

        <div className="mt-9 grid grid-cols-3 gap-2.5">
          {features.map((feature) => (
            <div
              key={feature.title}
              className="rounded-xl border border-border bg-card p-4 text-card-foreground"
            >
              <feature.icon size={16} className="text-muted-foreground" />
              <div className="mt-2.5 text-[12.5px] font-medium text-foreground">{feature.title}</div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{feature.text}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 flex items-center gap-2 font-mono text-[10.5px] text-muted-foreground">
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
    <div className="grid-surface flex min-h-0 flex-1 flex-col items-center justify-center bg-background p-8 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-card text-foreground">
        <FileCode2 size={20} />
      </div>
      <h2 className="mt-4 text-[20px] font-semibold tracking-[-0.03em] text-foreground">
        Pick a script to begin
      </h2>
      <p className="mt-2 max-w-[320px] text-[12.5px] leading-relaxed text-muted-foreground">
        Choose a script from the library to edit, inspect, and run it.
      </p>
      <Button variant="secondary" className="mt-5" onClick={() => openNewScript()}>
        <Plus />
        New script
      </Button>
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
        <div className="flex min-h-0 flex-1 items-center justify-center bg-background">
          <div className="flex items-center gap-2.5 text-[12.5px] text-muted-foreground">
            <Loader2 size={16} className="animate-spin" />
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
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <header className="flex h-[62px] shrink-0 items-center justify-between gap-3 border-b border-border bg-card/20 pl-5 pr-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary/50 text-foreground">
            <FileCode2 size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
              <Folder size={9.5} />
              <span className="truncate">{category || 'root'}</span>
              {detail.meta.isLocked && (
                <>
                  <span className="text-muted-foreground/50">/</span>
                  <Lock size={9.5} className="text-warning" />
                  <span className="text-warning">locked</span>
                </>
              )}
            </div>
            <div className="mt-1 flex min-w-0 items-center gap-2">
              <span className="truncate text-[14px] font-semibold tracking-[-0.015em] text-foreground">
                {fileName}
              </span>
              {dirty ? (
                <Badge
                  variant="outline"
                  className="h-[18px] gap-1 border-warning/30 bg-warning/10 px-1.5 text-[9.5px] font-medium text-warning"
                >
                  <span className="size-1 rounded-full bg-warning" />
                  Unsaved
                </Badge>
              ) : (
                <span className="shrink-0 text-[10px] text-muted-foreground">Saved</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={cn(
                  'text-muted-foreground hover:text-foreground',
                  detail.meta.isFavorite && 'text-warning hover:text-warning',
                )}
                onClick={() => void toggleFavorite(detail.meta.path)}
                aria-label={detail.meta.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              >
                <Star className={cn(detail.meta.isFavorite && 'fill-warning')} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {detail.meta.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={cn(
                  'text-muted-foreground hover:text-foreground',
                  detail.meta.isLocked && 'bg-warning/10 text-warning hover:bg-warning/15 hover:text-warning',
                )}
                onClick={() =>
                  detail.meta.isLocked
                    ? requestRemoveLock(detail.meta.path)
                    : openLockDialog(detail.meta.path)
                }
                aria-label={detail.meta.isLocked ? 'Remove password lock' : 'Lock script with a password'}
              >
                <Lock />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {detail.meta.isLocked ? 'Remove password lock' : 'Lock script with a password'}
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className={cn(
                  'hidden text-muted-foreground hover:text-foreground min-[1380px]:inline-flex',
                  inspectorOpen && 'bg-secondary text-foreground',
                )}
                onClick={toggleInspector}
                aria-label="Toggle inspector"
              >
                <PanelRight />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{inspectorOpen ? 'Hide inspector' : 'Show inspector'}</TooltipContent>
          </Tooltip>

          <div className="mx-1.5 h-5 w-px bg-border" />

          <Button
            variant="secondary"
            onClick={() => void saveCurrent()}
            disabled={!dirty}
            title="Save script (Ctrl S)"
          >
            <Save />
            Save
          </Button>

          {runningThisScript ? (
            <Button
              variant="destructive"
              className="min-w-[84px]"
              onClick={() => void cancelCurrentRun()}
              title="Stop process"
            >
              <Square className="size-3 fill-current" />
              Stop
            </Button>
          ) : (
            <Button
              className="min-w-[84px]"
              onClick={() => void runCurrent()}
              disabled={Boolean(activeRun)}
              title="Run script (Ctrl Enter)"
            >
              <Play className="size-3.5 fill-current" />
              Run
            </Button>
          )}
        </div>
      </header>

      <div className="flex h-[42px] shrink-0 items-center gap-2.5 border-b border-border bg-background pl-5 pr-4">
        <span
          className="hidden shrink-0 items-center font-mono text-[11px] text-muted-foreground sm:flex"
          title={`Run ${detail.meta.path}`}
        >
          <span className="mr-1.5 text-muted-foreground/70">$</span>
          <span className="max-w-[210px] truncate text-muted-foreground">
            {commandPrefix(detail.meta.path, detail.meta.extension, runtime?.shell)}
          </span>
        </span>
        <span className="hidden h-4 w-px bg-border sm:block" />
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
          className="h-full min-w-0 flex-1 bg-transparent font-mono text-[11.5px] text-foreground outline-none placeholder:text-muted-foreground/70"
          spellCheck={false}
          autoComplete="off"
          aria-label="Script arguments"
        />
        <div className="hidden items-center gap-1 text-[10px] text-muted-foreground md:flex" title="Run shortcut">
          <Kbd>Ctrl</Kbd>
          <Kbd>↵</Kbd>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="hidden text-muted-foreground md:inline-flex"
          title="Copy run command"
          aria-label="Copy run command"
          onClick={() => {
            const cmd = `${commandPrefix(detail.meta.path, detail.meta.extension, runtime?.shell)} ${runArgs}`.trim();
            void copyText(cmd).then((ok) =>
              toast(ok ? 'Command copied' : 'Could not access the clipboard', ok ? 'success' : 'error'),
            );
          }}
        >
          <Copy className="size-3.5" />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 bg-card/20">
            <CodeEditor
              value={draft}
              onChange={setDraft}
              fontSize={editorFontSize}
              wordWrap={wordWrap}
            />
            {detail.meta.isLocked && (
              <div className="pointer-events-none absolute right-4 top-3 flex items-center gap-1.5 rounded-full border border-warning/30 bg-background/90 px-2.5 py-1 font-mono text-[9.5px] text-warning backdrop-blur-sm">
                <ShieldCheck size={10} />
                unlocked for this session
              </div>
            )}
            <div className="pointer-events-none absolute bottom-3 right-4 hidden items-center gap-2 rounded-md border border-border bg-background/90 px-2 py-1 font-mono text-[9.5px] text-muted-foreground backdrop-blur-sm sm:flex">
              <span>UTF-8</span>
              <span className="text-muted-foreground/40">·</span>
              <span>LF</span>
              <span className="text-muted-foreground/40">·</span>
              <span>{lineCount(draft)} lines</span>
              <span className="text-muted-foreground/40">·</span>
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
