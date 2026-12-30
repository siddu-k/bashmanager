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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  if (run.status === 'success') return <CheckCircle2 size={size} className="text-success" />;
  if (run.status === 'cancelled') return <Ban size={size} className="text-warning" />;
  return <XCircle size={size} className="text-destructive" />;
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

  const selected = filtered.find((run) => run.id === selectedId) ?? filtered[0] ?? null;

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
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <header className="flex h-[62px] shrink-0 items-center justify-between gap-4 border-b border-border bg-card/20 px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary/50 text-foreground">
            <History size={17} />
          </div>
          <div className="min-w-0">
            <h1 className="text-[14px] font-semibold tracking-[-0.015em] text-foreground">Run history</h1>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {runs.length} recorded execution{runs.length === 1 ? '' : 's'} — stored locally
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="secondary"
            onClick={openCommandDialog}
            title="Run a one-off command and save it to history"
          >
            <SquareTerminal />
            Run command
          </Button>
          <Button
            variant="ghost"
            className="text-muted-foreground"
            onClick={requestClearRuns}
            disabled={runs.length === 0}
            title="Clear all run history"
          >
            <Eraser />
            Clear
          </Button>
        </div>
      </header>

      <div className="flex h-[48px] shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-5">
        <Tabs value={filter} onValueChange={(value) => setFilter(value as StatusFilter)}>
          <TabsList className="h-8 bg-secondary/60">
            {filters.map((item) => (
              <TabsTrigger key={item.id} value={item.id} className="gap-1.5 px-2.5 text-xs">
                {item.label}
                <span className="font-mono text-[10px] text-muted-foreground">{item.count}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="relative w-[230px]">
          <Search
            size={13}
            className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search runs…"
            className="h-8 pl-8 text-xs md:text-xs"
            spellCheck={false}
          />
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="flex w-[372px] shrink-0 flex-col border-r border-border bg-background">
          <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {filtered.length === 0 ? (
              <div className="mx-2 mt-10 rounded-xl border border-dashed border-border px-5 py-8 text-center">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-secondary/50 text-muted-foreground">
                  <Clock size={17} />
                </div>
                <p className="mt-3 text-[12.5px] font-medium text-foreground">
                  {runs.length === 0 ? 'No runs recorded yet' : 'No matching runs'}
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
                  {runs.length === 0
                    ? 'Run a script from the workspace or execute a quick command to populate history.'
                    : 'Try a different filter or search term.'}
                </p>
                {runs.length === 0 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-3.5"
                    onClick={() => setView('scripts')}
                  >
                    Go to scripts
                  </Button>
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
                        'group mb-1 flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2.5 text-left transition-colors duration-150',
                        active
                          ? 'border-border bg-secondary/70 shadow-sm'
                          : 'border-transparent hover:bg-muted/40',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-md border',
                          run.status === 'success' && 'border-success/25 bg-success/10',
                          run.status === 'failed' && 'border-destructive/25 bg-destructive/10',
                          run.status === 'cancelled' && 'border-warning/25 bg-warning/10',
                        )}
                      >
                        <StatusIcon run={run} size={14} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          {run.kind === 'script' ? (
                            <FileCode2 size={10.5} className="shrink-0 text-muted-foreground" />
                          ) : (
                            <SquareTerminal size={10.5} className="shrink-0 text-muted-foreground" />
                          )}
                          <span
                            className={cn(
                              'truncate font-mono text-[11.5px] font-medium',
                              active ? 'text-foreground' : 'text-foreground/85 group-hover:text-foreground',
                            )}
                          >
                            {run.title}
                          </span>
                        </span>
                        <span className="mt-1 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                          <span>{timeLabel(run.startedAt)}</span>
                          <span className="text-muted-foreground/40">·</span>
                          <span>{formatDuration(run.durationMs)}</span>
                          {run.args.length > 0 && (
                            <>
                              <span className="text-muted-foreground/40">·</span>
                              <span className="truncate font-mono text-[9.5px]">
                                {run.args.join(' ')}
                              </span>
                            </>
                          )}
                        </span>
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          'rounded-md px-1.5 py-0.5 font-mono text-[9.5px] font-normal',
                          run.status === 'success' && 'border-success/25 bg-success/10 text-success',
                          run.status === 'failed' &&
                            'border-destructive/25 bg-destructive/10 text-destructive',
                          run.status === 'cancelled' &&
                            'border-warning/25 bg-warning/10 text-warning',
                        )}
                      >
                        {run.exitCode === null ? '—' : `exit ${run.exitCode}`}
                      </Badge>
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col bg-background">
          {!selected ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground">
                <History size={19} />
              </div>
              <p className="mt-4 text-[14px] font-medium text-foreground">Run details</p>
              <p className="mt-1 max-w-[280px] text-[12px] leading-relaxed text-muted-foreground">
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
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border',
                      selected.status === 'success' && 'border-success/25 bg-success/10',
                      selected.status === 'failed' && 'border-destructive/25 bg-destructive/10',
                      selected.status === 'cancelled' && 'border-warning/25 bg-warning/10',
                    )}
                  >
                    <StatusIcon run={selected} size={18} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-mono text-[15px] font-semibold tracking-[-0.02em] text-foreground">
                        {selected.title}
                      </h2>
                      <Badge
                        variant="secondary"
                        className="rounded-md px-1.5 py-0.5 font-mono text-[9px] font-normal uppercase tracking-[0.1em] text-muted-foreground"
                      >
                        {selected.kind}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={cn(
                          'rounded-md px-1.5 py-0.5 text-[9.5px] font-medium uppercase tracking-[0.08em]',
                          selected.status === 'success' &&
                            'border-success/25 bg-success/10 text-success',
                          selected.status === 'failed' &&
                            'border-destructive/25 bg-destructive/10 text-destructive',
                          selected.status === 'cancelled' &&
                            'border-warning/25 bg-warning/10 text-warning',
                        )}
                      >
                        {statusLabel(selected)}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11.5px] text-muted-foreground">
                      {formatFullDateTime(selected.startedAt)} · {formatRelativeTime(selected.startedAt)}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void copySelectedOutput()}
                    disabled={!selected.output}
                  >
                    <Copy className="size-3.5" />
                    Copy output
                  </Button>
                  {selected.kind === 'script' && scriptExists && (
                    <Button
                      size="sm"
                      onClick={() => {
                        if (!selected) return;
                        void selectScript(selected.target);
                        setView('scripts');
                      }}
                    >
                      Open script
                      <ExternalLink className="size-3" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="mt-5 grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
                <div className="rounded-xl border border-border bg-card px-3.5 py-3">
                  <div className="mono-label text-[9px]">Exit code</div>
                  <div className="mt-1.5 font-mono text-[18px] font-semibold tracking-tight text-foreground">
                    {selected.exitCode === null ? '—' : selected.exitCode}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-card px-3.5 py-3">
                  <div className="mono-label flex items-center gap-1 text-[9px]">
                    <Timer size={10} /> Duration
                  </div>
                  <div className="mt-1.5 font-mono text-[18px] font-semibold tracking-tight text-foreground">
                    {formatDuration(selected.durationMs)}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-card px-3.5 py-3">
                  <div className="mono-label text-[9px]">Kind</div>
                  <div className="mt-1.5 text-[15px] font-semibold capitalize tracking-tight text-foreground">
                    {selected.kind}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-card px-3.5 py-3">
                  <div className="mono-label text-[9px]">Arguments</div>
                  <div className="mt-1.5 truncate font-mono text-[14px] font-medium text-foreground">
                    {selected.args.length === 0 ? '—' : selected.args.length}
                  </div>
                </div>
              </div>

              <div className="mt-3 shrink-0 rounded-xl border border-border bg-card px-3.5 py-2.5">
                <div className="mono-label mb-1.5 text-[9px]">Command</div>
                <div className="selectable flex items-start gap-2 whitespace-pre-wrap break-all font-mono text-[11.5px] leading-relaxed text-foreground/90">
                  <span className="select-none text-muted-foreground">$</span>
                  <span>{selected.command}</span>
                </div>
              </div>

              <div className="mt-3 flex min-h-0 flex-1 flex-col">
                <div className="mb-2 flex shrink-0 items-center justify-between">
                  <div className="mono-label">Captured output</div>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {stripAnsi(selected.output).length.toLocaleString()} chars
                  </span>
                </div>
                <div className="selectable min-h-[120px] flex-1 overflow-y-auto rounded-xl border border-border bg-card/40 p-4">
                  {selected.output ? (
                    <AnsiText text={selected.output} />
                  ) : (
                    <div className="flex h-full min-h-[100px] items-center justify-center text-[12px] text-muted-foreground">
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
