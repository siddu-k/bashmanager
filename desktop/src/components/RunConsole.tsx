import { useEffect, useMemo, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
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
import { api } from '../lib/api';
import { DEFAULT_PANEL_SIZES, useAppStore } from '../lib/store';
import {
  cn,
  copyText,
  errorMessage,
  formatDuration,
  formatRelativeTime,
  stripAnsi,
} from '../lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { ResizeHandle } from './ResizeHandle';

const TERMINAL_THEME = {
  background: '#0a0e0c',
  foreground: '#dfe5da',
  cursor: '#d6f25a',
  cursorAccent: '#0a0e0c',
  selectionBackground: 'rgba(214, 242, 90, 0.24)',
  black: '#1d2823',
  red: '#ff7356',
  green: '#b8dc72',
  yellow: '#ffb454',
  blue: '#74c7ec',
  magenta: '#c9a0ff',
  cyan: '#5fe0c0',
  white: '#eef1e6',
  brightBlack: '#5f6e65',
  brightRed: '#ff9480',
  brightGreen: '#d6f25a',
  brightYellow: '#ffd089',
  brightBlue: '#9edcff',
  brightMagenta: '#d9b8ff',
  brightCyan: '#8ff5df',
  brightWhite: '#ffffff',
};

function RunTerminal({
  runKey,
  activeRunId,
  output,
}: {
  runKey: string;
  activeRunId: string | null;
  output: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const writtenRef = useRef('');
  const runKeyRef = useRef('');
  const activeRunIdRef = useRef<string | null>(activeRunId);
  activeRunIdRef.current = activeRunId;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    const term = new Terminal({
      fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace',
      fontSize: 12.5,
      lineHeight: 1.35,
      letterSpacing: 0,
      cursorBlink: true,
      cursorStyle: 'bar',
      allowTransparency: false,
      convertEol: true,
      scrollback: 4000,
      theme: TERMINAL_THEME,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    termRef.current = term;
    fitRef.current = fit;

    const safeFit = () => {
      if (disposed) return;
      try {
        fit.fit();
      } catch {
        // The panel may be hidden or detached while resizing; the observer retries.
      }
    };
    requestAnimationFrame(safeFit);

    const sendResize = () => {
      if (disposed) return;
      safeFit();
      const runId = activeRunIdRef.current;
      if (runId && term.cols > 0 && term.rows > 0) {
        void api.resizeRun(runId, term.cols, term.rows).catch(() => undefined);
      }
    };

    const observer = new ResizeObserver(() => {
      window.requestAnimationFrame(sendResize);
    });
    observer.observe(container);

    const dataListener = term.onData((data) => {
      const runId = activeRunIdRef.current;
      if (!runId) return;
      void api.writeRunInput(runId, data).catch((err) => {
        // The process may exit while a keystroke is on the wire; ignore that race.
        const message = errorMessage(err);
        if (!/no longer accepting input/i.test(message)) {
          term.write(`\r\n\x1b[31m${message}\x1b[0m\r\n`);
        }
      });
    });

    return () => {
      disposed = true;
      dataListener.dispose();
      observer.disconnect();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
      writtenRef.current = '';
      runKeyRef.current = '';
    };
  }, []);

  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    if (runKeyRef.current !== runKey) {
      runKeyRef.current = runKey;
      writtenRef.current = '';
      term.reset();
    }
    const written = writtenRef.current;
    if (output === written) return;
    if (output.startsWith(written)) {
      const next = output.slice(written.length);
      writtenRef.current = output;
      term.write(next);
    } else {
      writtenRef.current = output;
      term.reset();
      term.write(output);
    }
  }, [runKey, output]);

  useEffect(() => {
    const term = termRef.current;
    if (!term || !activeRunId) return;
    try {
      fitRef.current?.fit();
    } catch {
      // Ignore hidden-panel fit errors.
    }
    term.focus();
    if (term.cols > 0 && term.rows > 0) {
      void api.resizeRun(activeRunId, term.cols, term.rows).catch(() => undefined);
    }
  }, [activeRunId]);

  return (
    <div
      ref={containerRef}
      className="bm-terminal bm-run-terminal h-full w-full"
      onClick={() => termRef.current?.focus()}
    />
  );
}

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
      detail: `exit ${runResult.exitCode ?? '-'} · ${formatDuration(runResult.durationMs)} · ${formatRelativeTime(runResult.startedAt)}`,
    };
  }, [activeRun, runError, runResult]);

  const copyOutput = async () => {
    const text = stripAnsi(runOutput || runResult?.output || '');
    if (!text) return;
    const ok = await copyText(text);
    toast(ok ? 'Output copied to clipboard' : 'Could not access the clipboard', ok ? 'success' : 'error');
  };

  const hasOutput = Boolean(runOutput);
  const runKey = activeRun?.runId ?? runResult?.id ?? 'idle';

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
        {activeRun && (
          <span
            className="hidden shrink-0 font-mono text-[10px] text-warning/80 md:inline"
            title="The script runs in a pseudo-terminal. Click the output and type to answer prompts."
          >
            interactive
          </span>
        )}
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
        <div className="relative min-h-0 flex-1 overflow-hidden border-t border-border/70 bg-[#0a0e0c]">
          {runError ? (
            <div className="h-full overflow-y-auto px-4 py-3">
              <div className="flex items-start gap-2.5 rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2.5 text-[12px] leading-relaxed text-destructive">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="font-medium">Could not run script</div>
                  <div className="selectable mt-0.5 whitespace-pre-wrap break-words font-mono text-[11.5px] opacity-90">
                    {runError}
                  </div>
                </div>
              </div>
            </div>
          ) : activeRun || hasOutput ? (
            <>
              <RunTerminal
                runKey={runKey}
                activeRunId={activeRun?.runId ?? null}
                output={runOutput}
              />
              {activeRun && !hasOutput && (
                <div className="pointer-events-none absolute inset-0 flex items-center gap-2.5 bg-[#0a0e0c] px-4 font-mono text-[12px] text-muted-foreground">
                  <Loader2 size={14} className="animate-spin" />
                  Starting process.
                </div>
              )}
            </>
          ) : runResult && runResult.status === 'success' ? (
            <div className="flex h-full min-h-[80px] flex-col items-center justify-center gap-1 px-4 text-center">
              <p className="text-[12px] text-muted-foreground">Script finished with no output.</p>
              <p className="font-mono text-[10.5px] text-muted-foreground/80">
                exit {runResult.exitCode ?? 0} · {formatDuration(runResult.durationMs)}
              </p>
            </div>
          ) : (
            <div className="flex h-full min-h-[96px] flex-col items-center justify-center gap-2 px-4 text-center">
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
                <Kbd>?</Kbd>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
