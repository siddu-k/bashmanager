import { useMemo } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Loader2,
  SquareTerminal,
  XCircle,
} from 'lucide-react';
import { DEFAULT_PANEL_SIZES, useAppStore } from '../lib/store';
import {
  cn,
  copyText,
  formatDuration,
  formatRelativeTime,
  stripAnsi,
} from '../lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { AnsiText } from './AnsiText';
import { ResizeHandle } from './ResizeHandle';

export function RunConsole() {
  const open = useAppStore((state) => state.consoleOpen);
  const toggleConsole = useAppStore((state) => state.toggleConsole);
  const consoleHeight = useAppStore((state) => state.consoleHeight);
  const setConsoleHeight = useAppStore((state) => state.setConsoleHeight);
  const activeRun = useAppStore((state) => state.activeRun);
  const runOutput = useAppStore((state) => state.runOutput);
  const runResult = useAppStore((state) => state.runResult);
  const runError = useAppStore((state) => state.runError);
  const detail = useAppStore((state) => state.detail);
  const toast = useAppStore((state) => state.toast);

  const status = useMemo(() => {
    if (activeRun) {
      return {
        label: 'Running',
        tone: 'running' as const,
        icon: Loader2,
        detail: null as string | null,
      };
    }
    if (runError) {
      return {
        label: 'Error',
        tone: 'failed' as const,
        icon: AlertTriangle,
        detail: null as string | null,
      };
    }
    if (!runResult) {
      return { label: 'Idle', tone: 'idle' as const, icon: null, detail: null as string | null };
    }
    if (runResult.status === 'success') {
      return {
        label: 'Success',
        tone: 'success' as const,
        icon: CheckCircle2,
        detail: `exit ${runResult.exitCode ?? 0} · ${formatDuration(runResult.durationMs)} · ${formatRelativeTime(runResult.startedAt)}`,
      };
    }
    if (runResult.status === 'cancelled') {
      return {
        label: 'Cancelled',
        tone: 'cancelled' as const,
        icon: Ban,
        detail: `${formatDuration(runResult.durationMs)} · ${formatRelativeTime(runResult.startedAt)}`,
      };
    }
    return {
      label: 'Failed',
      tone: 'failed' as const,
      icon: XCircle,
      detail: `exit ${runResult.exitCode ?? '—'} · ${formatDuration(runResult.durationMs)} · ${formatRelativeTime(runResult.startedAt)}`,
    };
  }, [activeRun, runError, runResult]);

  const copyOutput = async () => {
    const text = stripAnsi(runOutput || runResult?.output || '');
    if (!text) return;
    const ok = await copyText(text);
    toast(ok ? 'Output copied to clipboard' : 'Could not access the clipboard', ok ? 'success' : 'error');
  };

  const hasOutput = Boolean(runOutput);

  return (
    <section
      className="relative flex shrink-0 flex-col border-t border-border bg-background"
      style={{ height: open ? consoleHeight : 43 }}
    >
      {open && (
        <ResizeHandle
          orientation="horizontal"
          label="Resize output panel"
          className="left-0 right-0 top-[-3px]"
          onDrag={(delta) =>
            setConsoleHeight(useAppStore.getState().consoleHeight - delta)
          }
          onDoubleClick={() => setConsoleHeight(DEFAULT_PANEL_SIZES.consoleHeight)}
        />
      )}
      <div className="flex h-[43px] shrink-0 items-center gap-2.5 px-4">
        <button
          type="button"
          onClick={() => toggleConsole()}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          aria-expanded={open}
          title={open ? 'Collapse output panel' : 'Expand output panel'}
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-secondary/50 text-muted-foreground">
            <SquareTerminal size={12.5} />
          </span>
          <span className="text-[12.5px] font-medium tracking-[-0.005em] text-foreground">Output</span>
          <Badge
            variant="outline"
            className={cn(
              'gap-1.5 px-2 py-[2px] text-[10px] font-medium',
              status.tone === 'running' && 'border-warning/30 bg-warning/10 text-warning',
              status.tone === 'success' && 'border-success/30 bg-success/10 text-success',
              status.tone === 'failed' && 'border-destructive/30 bg-destructive/10 text-destructive',
              status.tone === 'cancelled' && 'border-warning/25 bg-warning/10 text-warning',
              status.tone === 'idle' && 'border-border bg-secondary/40 text-muted-foreground',
            )}
          >
            {status.icon && (
              <status.icon
                size={10.5}
                className={cn(status.tone === 'running' && 'animate-spin')}
              />
            )}
            {status.label}
          </Badge>
          {status.detail && (
            <span className="hidden truncate font-mono text-[10.5px] text-muted-foreground sm:inline">
              {status.detail}
            </span>
          )}
          {!status.detail && activeRun && detail && (
            <span className="hidden truncate font-mono text-[10.5px] text-muted-foreground sm:inline">
              {detail.meta.path}
            </span>
          )}
        </button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          onClick={() => void copyOutput()}
          disabled={!hasOutput}
          title="Copy output"
          aria-label="Copy output"
        >
          <Copy className="size-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          onClick={() => toggleConsole()}
          title={open ? 'Collapse output panel' : 'Expand output panel'}
          aria-label={open ? 'Collapse output panel' : 'Expand output panel'}
        >
          {open ? <ChevronDown /> : <ChevronUp />}
        </Button>
      </div>

      {open && (
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-border/70 bg-card/20 px-4 py-3">
          {runError ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2.5 text-[12px] leading-relaxed text-destructive">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="font-medium">Could not run script</div>
                <div className="selectable mt-0.5 whitespace-pre-wrap break-words font-mono text-[11.5px] opacity-90">
                  {runError}
                </div>
              </div>
            </div>
          ) : activeRun && !hasOutput ? (
            <div className="flex h-full min-h-[80px] items-center gap-2.5 font-mono text-[12px] text-muted-foreground">
              <Loader2 size={14} className="animate-spin" />
              Starting process…
            </div>
          ) : hasOutput ? (
            <div>
              <AnsiText text={runOutput} />
              {activeRun && (
                <div className="mt-2 flex items-center gap-2 font-mono text-[10.5px] text-warning">
                  <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-warning" />
                  process running — output streams live
                </div>
              )}
            </div>
          ) : runResult && runResult.status === 'success' ? (
            <div className="flex h-full min-h-[80px] flex-col items-center justify-center gap-1 text-center">
              <p className="text-[12px] text-muted-foreground">Script finished with no output.</p>
              <p className="font-mono text-[10.5px] text-muted-foreground/80">
                exit {runResult.exitCode ?? 0} · {formatDuration(runResult.durationMs)}
              </p>
            </div>
          ) : (
            <div className="flex h-full min-h-[96px] flex-col items-center justify-center gap-2 text-center">
              <p className="text-[12px] text-muted-foreground">
                Run{' '}
                <span className="font-mono text-[11.5px] text-foreground/80">
                  {detail?.meta.path ?? 'a script'}
                </span>{' '}
                to stream its output here.
              </p>
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <span>Add arguments above, then press</span>
                <Kbd>Ctrl</Kbd>
                <span className="text-muted-foreground/60">+</span>
                <Kbd>↵</Kbd>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
