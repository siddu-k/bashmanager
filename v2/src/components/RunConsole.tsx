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
import { useAppStore } from '../lib/store';
import {
  cn,
  copyText,
  formatDuration,
  formatRelativeTime,
  stripAnsi,
} from '../lib/utils';
import { AnsiText } from './AnsiText';

export function RunConsole() {
  const open = useAppStore((state) => state.consoleOpen);
  const toggleConsole = useAppStore((state) => state.toggleConsole);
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
      className={cn(
        'flex shrink-0 flex-col border-t border-line bg-[#090d0c] transition-[height] duration-200 ease-out',
        open ? 'h-[236px]' : 'h-[43px]',
      )}
    >
      <div className="flex h-[43px] shrink-0 items-center gap-2.5 px-4">
        <button
          type="button"
          onClick={() => toggleConsole()}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          aria-expanded={open}
          title={open ? 'Collapse output panel' : 'Expand output panel'}
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] border border-line bg-panel-2 text-lime">
            <SquareTerminal size={12.5} />
          </span>
          <span className="text-[12.5px] font-medium tracking-[-0.005em] text-[#dfe5da]">
            Output
          </span>
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2 py-[2px] text-[10px] font-medium',
              status.tone === 'running' && 'border-amber/25 bg-amber/10 text-amber',
              status.tone === 'success' && 'border-lime/25 bg-lime/10 text-[#cfe970]',
              status.tone === 'failed' && 'border-coral/25 bg-coral/10 text-[#ff9885]',
              status.tone === 'cancelled' && 'border-amber/20 bg-amber/[0.06] text-amber/80',
              status.tone === 'idle' && 'border-line bg-panel-2 text-faint',
            )}
          >
            {status.icon && (
              <status.icon
                size={10.5}
                className={cn(status.tone === 'running' && 'animate-spin-slow')}
              />
            )}
            {status.label}
          </span>
          {status.detail && (
            <span className="hidden truncate font-mono text-[10.5px] text-faint sm:inline">
              {status.detail}
            </span>
          )}
          {!status.detail && activeRun && detail && (
            <span className="hidden truncate font-mono text-[10.5px] text-faint sm:inline">
              {detail.meta.path}
            </span>
          )}
        </button>
        <button
          type="button"
          className="icon-btn h-7 w-7"
          onClick={() => void copyOutput()}
          disabled={!hasOutput}
          title="Copy output"
          aria-label="Copy output"
        >
          <Copy size={13.5} />
        </button>
        <button
          type="button"
          className="icon-btn h-7 w-7"
          onClick={() => toggleConsole()}
          title={open ? 'Collapse output panel' : 'Expand output panel'}
          aria-label={open ? 'Collapse output panel' : 'Expand output panel'}
        >
          {open ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
      </div>

      {open && (
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-line/70 bg-[#080c0a] px-4 py-3">
          {runError ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-coral/25 bg-coral/[0.06] px-3 py-2.5 text-[12px] leading-relaxed text-[#ffc0b3]">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-coral" />
              <div className="min-w-0">
                <div className="font-medium text-[#ffd2c8]">Could not run script</div>
                <div className="selectable mt-0.5 whitespace-pre-wrap break-words font-mono text-[11.5px] text-[#ffb3a3]">
                  {runError}
                </div>
              </div>
            </div>
          ) : activeRun && !hasOutput ? (
            <div className="flex h-full min-h-[80px] items-center gap-2.5 font-mono text-[12px] text-muted">
              <Loader2 size={14} className="animate-spin-slow text-lime" />
              Starting process…
            </div>
          ) : hasOutput ? (
            <div>
              <AnsiText text={runOutput} />
              {activeRun && (
                <div className="mt-2 flex items-center gap-2 font-mono text-[10.5px] text-amber/80">
                  <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-amber" />
                  process running — output streams live
                </div>
              )}
            </div>
          ) : runResult && runResult.status === 'success' ? (
            <div className="flex h-full min-h-[80px] flex-col items-center justify-center gap-1 text-center">
              <p className="text-[12px] text-muted">Script finished with no output.</p>
              <p className="font-mono text-[10.5px] text-faint">
                exit {runResult.exitCode ?? 0} · {formatDuration(runResult.durationMs)}
              </p>
            </div>
          ) : (
            <div className="flex h-full min-h-[96px] flex-col items-center justify-center gap-2 text-center">
              <p className="text-[12px] text-muted">
                Run <span className="font-mono text-[11.5px] text-[#b8c4bc]">{detail?.meta.path ?? 'a script'}</span> to
                stream its output here.
              </p>
              <div className="flex items-center gap-2 text-[11px] text-faint">
                <span>Add arguments above, then press</span>
                <span className="kbd">Ctrl</span>
                <span className="text-faint">+</span>
                <span className="kbd">↵</span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
