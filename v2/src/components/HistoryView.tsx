import { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  Eraser,
  ExternalLink,
  FileCode2,
  History,
  Search,
  SquareTerminal,
  Timer,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import {
  cn,
  copyText,
  formatDuration,
  formatFullDateTime,
  formatRelativeTime,
  stripAnsi,
} from '../lib/utils';
import type { RunRecord } from '../types';
import { AnsiText } from './AnsiText';

type StatusFilter = 'all' | 'success' | 'failed' | 'cancelled';

function dayLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDate) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1 && diffDays < 7) {
    return date.toLocaleDateString(undefined, { weekday: 'long' });
  }
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function StatusIcon({ run, size = 15 }: { run: RunRecord; size?: number }) {
  if (run.status === 'success') return <CheckCircle2 size={size} className="text-lime" />;
  if (run.status === 'cancelled') return <Ban size={size} className="text-amber" />;
  return <XCircle size={size} className="text-coral" />;
}

function statusLabel(run: RunRecord): string {
  if (run.status === 'success') return 'Success';
  if (run.status === 'cancelled') return 'Cancelled';
  return 'Failed';
}

export function HistoryView() {
  const runs = useAppStore((state) => state.runs);
  const scripts = useAppStore((state) => state.scripts);
  const setView = useAppStore((state) => state.setView);
  const openCommandDialog = useAppStore((state) => state.openCommandDialog);
  const requestClearRuns = useAppStore((state) => state.requestClearRuns);
  const selectScript = useAppStore((state) => state.selectScript);
  const toast = useAppStore((state) => state.toast);

  const [filter, setFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return runs.filter((run) => {
      if (filter !== 'all' && run.status !== filter) return false;
      if (!q) return true;
      return (
        run.title.toLowerCase().includes(q) ||
        run.command.toLowerCase().includes(q) ||
        run.target.toLowerCase().includes(q) ||
        run.args.join(' ').toLowerCase().includes(q)
      );
    });
  }, [runs, filter, query]);

  const selected =
    filtered.find((run) => run.id === selectedId) ?? filtered[0] ?? null;

  const counts = useMemo(
    () => ({
      all: runs.length,
      success: runs.filter((run) => run.status === 'success').length,
      failed: runs.filter((run) => run.status === 'failed').length,
      cancelled: runs.filter((run) => run.status === 'cancelled').length,
    }),
    [runs],
  );

  const scriptExists = selected
    ? scripts.some((script) => script.path === selected.target)
    : false;

  const copySelectedOutput = async () => {
    if (!selected) return;
    const ok = await copyText(stripAnsi(selected.output));
    toast(ok ? 'Output copied to clipboard' : 'Could not access the clipboard', ok ? 'success' : 'error');
  };

  const filters: Array<{ id: StatusFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'success', label: 'Success', count: counts.success },
    { id: 'failed', label: 'Failed', count: counts.failed },
    { id: 'cancelled', label: 'Cancelled', count: counts.cancelled },
  ];

  let previousDay = '';

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[#080b0a]">
      <header className="flex h-[62px] shrink-0 items-center justify-between gap-4 border-b border-line bg-[#0b100e] px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-sky/20 bg-sky/[0.07] text-sky">
            <History size={17} />
          </div>
          <div className="min-w-0">
            <h1 className="text-[14px] font-semibold tracking-[-0.015em] text-ivory">Run history</h1>
            <p className="mt-0.5 truncate text-[11px] text-faint">
              {runs.length} recorded execution{runs.length === 1 ? '' : 's'} — stored locally
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={openCommandDialog}
            title="Run a one-off command and save it to history"
          >
            <SquareTerminal size={13} />
            Run command
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={requestClearRuns}
            disabled={runs.length === 0}
            title="Clear all run history"
          >
            <Eraser size={13} />
            Clear
          </button>
        </div>
      </header>

      <div className="flex h-[48px] shrink-0 items-center justify-between gap-3 border-b border-line bg-[#0a0f0d] px-5">
        <div className="flex items-center gap-1 rounded-xl border border-line bg-panel p-1">
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={cn(
                'flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11.5px] font-medium transition-colors',
                filter === item.id
                  ? 'bg-panel-4 text-ivory shadow-[inset_0_1px_0_rgba(238,241,230,0.05)]'
                  : 'text-faint hover:text-muted',
              )}
            >
              {item.label}
              <span
                className={cn(
                  'font-mono text-[9.5px]',
                  filter === item.id ? 'text-lime' : 'text-faint',
                )}
              >
                {item.count}
              </span>
            </button>
          ))}
        </div>
        <div className="relative w-[230px]">
          <Search
            size={13}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
          />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search runs…"
            className="input h-[32px] pl-8 text-[12px]"
            spellCheck={false}
          />
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="flex w-[372px] shrink-0 flex-col border-r border-line bg-panel">
          <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {filtered.length === 0 ? (
              <div className="mx-2 mt-10 rounded-xl border border-dashed border-line-strong px-5 py-8 text-center">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-panel-2 text-faint">
                  <Clock size={17} />
                </div>
                <p className="mt-3 text-[12.5px] font-medium text-ivory">
                  {runs.length === 0 ? 'No runs recorded yet' : 'No matching runs'}
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-faint">
                  {runs.length === 0
                    ? 'Run a script from the workspace or execute a quick command to populate history.'
                    : 'Try a different filter or search term.'}
                </p>
                {runs.length === 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm mt-3.5"
                    onClick={() => setView('scripts')}
                  >
                    Go to scripts
                  </button>
                )}
              </div>
            ) : (
              filtered.map((run) => {
                const label = dayLabel(run.startedAt);
                const showHeader = label !== previousDay;
                previousDay = label;
                const active = selected?.id === run.id;
                return (
                  <div key={run.id}>
                    {showHeader && (
                      <div className="mono-label px-2 pb-1.5 pt-3 first:pt-1">{label}</div>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedId(run.id)}
                      className={cn(
                        'group mb-1 flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2.5 text-left transition-all duration-150',
                        active
                          ? 'border-line-strong bg-panel-3 shadow-[inset_0_1px_0_rgba(238,241,230,0.04)]'
                          : 'border-transparent hover:border-line hover:bg-panel-2/70',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border',
                          run.status === 'success' && 'border-lime/20 bg-lime/[0.06]',
                          run.status === 'failed' && 'border-coral/20 bg-coral/[0.06]',
                          run.status === 'cancelled' && 'border-amber/20 bg-amber/[0.06]',
                        )}
                      >
                        <StatusIcon run={run} size={14} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          {run.kind === 'script' ? (
                            <FileCode2 size={10.5} className="shrink-0 text-faint" />
                          ) : (
                            <SquareTerminal size={10.5} className="shrink-0 text-sky/80" />
                          )}
                          <span
                            className={cn(
                              'truncate font-mono text-[11.5px] font-medium',
                              active ? 'text-ivory' : 'text-[#d2dad4] group-hover:text-ivory',
                            )}
                          >
                            {run.title}
                          </span>
                        </span>
                        <span className="mt-1 flex items-center gap-1.5 text-[10.5px] text-faint">
                          <span>{timeLabel(run.startedAt)}</span>
                          <span className="text-line-strong">·</span>
                          <span>{formatDuration(run.durationMs)}</span>
                          {run.args.length > 0 && (
                            <>
                              <span className="text-line-strong">·</span>
                              <span className="truncate font-mono text-[9.5px]">
                                {run.args.join(' ')}
                              </span>
                            </>
                          )}
                        </span>
                      </span>
                      <span
                        className={cn(
                          'shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[9.5px]',
                          run.status === 'success' && 'border-lime/15 bg-lime/[0.05] text-[#b8cf70]',
                          run.status === 'failed' && 'border-coral/15 bg-coral/[0.05] text-[#ff9885]',
                          run.status === 'cancelled' &&
                            'border-amber/15 bg-amber/[0.05] text-amber/80',
                        )}
                      >
                        {run.exitCode === null ? '—' : `exit ${run.exitCode}`}
                      </span>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col bg-[#080b0a]">
          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-panel-2 text-faint">
                <History size={19} />
              </div>
              <p className="mt-4 text-[14px] font-medium text-ivory">Run details</p>
              <p className="mt-1 max-w-[280px] text-[12px] leading-relaxed text-muted">
                Select a run from the timeline to inspect its command, exit status, and captured
                output.
              </p>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col p-5">
              <div className="flex shrink-0 items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <div
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
                      selected.status === 'success' && 'border-lime/25 bg-lime/[0.07]',
                      selected.status === 'failed' && 'border-coral/25 bg-coral/[0.07]',
                      selected.status === 'cancelled' && 'border-amber/25 bg-amber/[0.07]',
                    )}
                  >
                    <StatusIcon run={selected} size={18} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-mono text-[15px] font-semibold tracking-[-0.02em] text-ivory">
                        {selected.title}
                      </h2>
                      <span className="rounded-md border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                        {selected.kind}
                      </span>
                      <span
                        className={cn(
                          'rounded-md border px-1.5 py-0.5 text-[9.5px] font-medium uppercase tracking-[0.08em]',
                          selected.status === 'success' && 'border-lime/20 bg-lime/[0.06] text-[#c5dd73]',
                          selected.status === 'failed' && 'border-coral/20 bg-coral/[0.06] text-[#ff9885]',
                          selected.status === 'cancelled' && 'border-amber/20 bg-amber/[0.06] text-amber',
                        )}
                      >
                        {statusLabel(selected)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11.5px] text-faint">
                      {formatFullDateTime(selected.startedAt)} · {formatRelativeTime(selected.startedAt)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void copySelectedOutput()}
                    disabled={!selected.output}
                  >
                    <Copy size={12.5} />
                    Copy output
                  </button>
                  {selected.kind === 'script' && scriptExists && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        if (!selected) return;
                        void selectScript(selected.target);
                        setView('scripts');
                      }}
                    >
                      Open script
                      <ExternalLink size={12} />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-5 grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
                <div className="rounded-xl border border-line bg-panel/70 px-3.5 py-3">
                  <div className="mono-label text-[9px]">Exit code</div>
                  <div className="mt-1.5 font-mono text-[18px] font-semibold tracking-tight text-ivory">
                    {selected.exitCode === null ? '—' : selected.exitCode}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-panel/70 px-3.5 py-3">
                  <div className="mono-label flex items-center gap-1 text-[9px]">
                    <Timer size={10} /> Duration
                  </div>
                  <div className="mt-1.5 font-mono text-[18px] font-semibold tracking-tight text-ivory">
                    {formatDuration(selected.durationMs)}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-panel/70 px-3.5 py-3">
                  <div className="mono-label text-[9px]">Kind</div>
                  <div className="mt-1.5 text-[15px] font-semibold capitalize tracking-tight text-ivory">
                    {selected.kind}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-panel/70 px-3.5 py-3">
                  <div className="mono-label text-[9px]">Arguments</div>
                  <div className="mt-1.5 truncate font-mono text-[14px] font-medium text-ivory">
                    {selected.args.length === 0 ? '—' : selected.args.length}
                  </div>
                </div>
              </div>

              <div className="mt-3 shrink-0 rounded-xl border border-line bg-panel/70 px-3.5 py-2.5">
                <div className="mono-label mb-1.5 text-[9px]">Command</div>
                <div className="selectable flex items-start gap-2 whitespace-pre-wrap break-all font-mono text-[11.5px] leading-relaxed text-[#c4d0c8]">
                  <span className="select-none text-lime">$</span>
                  <span>{selected.command}</span>
                </div>
              </div>

              <div className="mt-3 flex min-h-0 flex-1 flex-col">
                <div className="mb-2 flex shrink-0 items-center justify-between">
                  <div className="mono-label">Captured output</div>
                  <span className="font-mono text-[10px] text-faint">
                    {stripAnsi(selected.output).length.toLocaleString()} chars
                  </span>
                </div>
                <div className="selectable min-h-[120px] flex-1 overflow-y-auto rounded-xl border border-line bg-[#070b09] p-4">
                  {selected.output ? (
                    <AnsiText text={selected.output} />
                  ) : (
                    <div className="flex h-full min-h-[100px] items-center justify-center text-[12px] text-faint">
                      No output was captured for this run.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
