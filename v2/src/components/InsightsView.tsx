import { useMemo } from 'react';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  FileCode2,
  ShieldCheck,
  Timer,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import { cn, formatDuration, formatRelativeTime } from '../lib/utils';
import type { ActivityDay, TopScript } from '../types';
import { Button } from '@/components/ui/button';

function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  progress,
}: {
  label: string;
  value: string;
  hint: string;
  icon: typeof Activity;
  progress?: number;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 text-card-foreground">
      <div className="flex items-start justify-between gap-3">
        <div className="mono-label text-[9.5px]">{label}</div>
        <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-secondary/50 text-muted-foreground">
          <Icon size={13.5} />
        </span>
      </div>
      <div className="mt-3 text-[30px] font-semibold leading-none tracking-[-0.045em] text-foreground">
        {value}
      </div>
      <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">{hint}</div>
      {progress !== undefined && (
        <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-500"
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
        </div>
      )}
    </div>
  );
}

function ActivityChart({ activity }: { activity: ActivityDay[] }) {
  const max = Math.max(1, ...activity.map((day) => day.count));
  const total = activity.reduce((sum, day) => sum + day.count, 0);
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-foreground">Run activity</h2>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">Last 30 days, local time</p>
        </div>
        <div className="flex items-center gap-3 text-[10.5px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[2px] bg-primary" /> Success
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-[2px] bg-destructive" /> Failed
          </span>
        </div>
      </div>

      <div className="mt-5 flex min-h-[168px] flex-1 items-end gap-[3px]">
        {activity.map((day) => {
          const dateObj = new Date(`${day.date}T00:00:00`);
          const label = dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
          return (
            <div
              key={day.date}
              className="group relative flex h-full min-w-0 flex-1 flex-col justify-end"
              title={`${label} — ${day.count} run${day.count === 1 ? '' : 's'}${day.failed ? `, ${day.failed} failed` : ''}`}
            >
              <div className="relative flex h-full w-full items-end justify-center">
                {day.count > 0 ? (
                  <div
                    className="flex w-full max-w-[14px] flex-col justify-end overflow-hidden rounded-[3px] transition-opacity group-hover:opacity-100"
                    style={{ height: `${Math.max(4, (day.count / max) * 100)}%` }}
                  >
                    {day.failed > 0 && (
                      <div
                        className="w-full bg-destructive/80"
                        style={{
                          height: `${(day.failed / day.count) * 100}%`,
                        }}
                      />
                    )}
                    <div
                      className="w-full flex-1 bg-primary/80"
                      style={{
                        minHeight: day.failed > 0 ? 0 : undefined,
                        opacity: day.success === 0 ? 0 : 1,
                      }}
                    />
                  </div>
                ) : (
                  <div className="h-[2px] w-full max-w-[14px] rounded-full bg-border" />
                )}
              </div>
              <div className="pointer-events-none absolute inset-x-0 -top-1 hidden h-full group-hover:block">
                <div className="absolute inset-x-0 top-0 rounded-md border border-border bg-popover px-1.5 py-1 text-center font-mono text-[9px] text-popover-foreground shadow-md">
                  {day.count}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex gap-[3px]">
        {activity.map((day, index) => {
          const show = index === 0 || index === activity.length - 1 || index % 5 === 0;
          const dateObj = new Date(`${day.date}T00:00:00`);
          return (
            <div
              key={day.date}
              className="min-w-0 flex-1 whitespace-nowrap text-center font-mono text-[8.5px] text-muted-foreground"
            >
              {show
                ? dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                : ''}
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex items-center gap-5 border-t border-border pt-3.5 text-[11px] text-muted-foreground">
        <span>
          <span className="font-mono text-[12px] font-medium text-foreground">{total}</span> runs in
          the last 30 days
        </span>
        <span className="h-3 w-px bg-border" />
        <span>
          peak day{' '}
          <span className="font-mono text-[12px] font-medium text-foreground">
            {max === 1 && !activity.some((d) => d.count > 0) ? '—' : max}
          </span>{' '}
          {max === 1 && !activity.some((d) => d.count > 0) ? '' : 'run(s)'}
        </span>
      </div>
    </div>
  );
}

function TopScripts({
  topScripts,
  onOpen,
  canOpen,
}: {
  topScripts: TopScript[];
  onOpen: (script: TopScript) => void;
  canOpen: (script: TopScript) => boolean;
}) {
  return (
    <div className="flex h-full flex-col">
      <div>
        <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-foreground">
          Most active scripts
        </h2>
        <p className="mt-0.5 text-[11.5px] text-muted-foreground">Ranked by run count</p>
      </div>
      {topScripts.length === 0 ? (
        <div className="mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-border px-4 py-8 text-center">
          <FileCode2 size={18} className="text-muted-foreground" />
          <p className="mt-2.5 text-[12px] text-muted-foreground">No script runs yet</p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Script executions will be ranked here.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-2.5">
          {topScripts.map((script, index) => {
            const openable = canOpen(script);
            return (
              <button
                key={script.path}
                type="button"
                disabled={!openable}
                onClick={() => onOpen(script)}
                className={cn(
                  'group flex w-full items-center gap-3 rounded-lg border border-transparent px-2 py-2 text-left transition-colors',
                  openable ? 'hover:border-border hover:bg-muted/40' : 'cursor-default',
                )}
                title={openable ? `Open ${script.title}` : script.path}
              >
                <span className="w-5 shrink-0 font-mono text-[10px] text-muted-foreground">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[11.5px] font-medium text-foreground/85 group-hover:text-foreground">
                      {script.title}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {script.runs} run{script.runs === 1 ? '' : 's'}
                    </span>
                  </span>
                  <span className="mt-1.5 flex items-center gap-2">
                    <span className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-secondary">
                      <span
                        className={cn(
                          'block h-full rounded-full',
                          script.successRate >= 90
                            ? 'bg-primary'
                            : script.successRate >= 70
                              ? 'bg-warning'
                              : 'bg-destructive',
                        )}
                        style={{ width: `${script.successRate}%` }}
                      />
                    </span>
                    <span className="w-[88px] shrink-0 whitespace-nowrap text-right font-mono text-[9.5px] text-muted-foreground">
                      {Math.round(script.successRate)}% · {formatDuration(script.avgDurationMs)}
                    </span>
                    {openable && (
                      <ArrowUpRight
                        size={12}
                        className="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                      />
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function InsightsView() {
  const analytics = useAppStore((state) => state.analytics);
  const runs = useAppStore((state) => state.runs);
  const scripts = useAppStore((state) => state.scripts);
  const setView = useAppStore((state) => state.setView);
  const selectScript = useAppStore((state) => state.selectScript);

  const recentFailures = useMemo(
    () => runs.filter((run) => run.status === 'failed').slice(0, 5),
    [runs],
  );

  if (!analytics) {
    return (
      <div className="flex h-full flex-1 items-center justify-center bg-background text-[12.5px] text-muted-foreground">
        Loading insights…
      </div>
    );
  }

  const successDisplay =
    analytics.totalRuns === 0
      ? '—'
      : `${analytics.successRate.toFixed(analytics.successRate % 1 === 0 ? 0 : 1)}%`;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <header className="flex h-[62px] shrink-0 items-center justify-between gap-4 border-b border-border bg-card/20 px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary/50 text-foreground">
            <TrendingUp size={17} />
          </div>
          <div className="min-w-0">
            <h1 className="text-[14px] font-semibold tracking-[-0.015em] text-foreground">Insights</h1>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
              Execution telemetry from your local run history
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setView('runs')}>
          View all runs
          <ArrowUpRight className="size-3.5" />
        </Button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {analytics.totalRuns === 0 ? (
          <div className="grid-surface flex min-h-[420px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/40 p-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-card text-foreground">
              <TrendingUp size={20} />
            </div>
            <h2 className="mt-4 text-[20px] font-semibold tracking-[-0.03em] text-foreground">
              Insights appear after your first run
            </h2>
            <p className="mt-2 max-w-[380px] text-[12.5px] leading-relaxed text-muted-foreground">
              Execute a script or command and bashmanager will track success rates, runtime trends,
              and reliability here — all on your machine.
            </p>
            <Button className="mt-5" onClick={() => setView('scripts')}>
              Go to scripts
            </Button>
          </div>
        ) : (
          <div className="mx-auto max-w-[1400px] space-y-4">
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <KpiCard
                label="Total runs"
                value={String(analytics.totalRuns)}
                hint={`${analytics.activeDays} active day${analytics.activeDays === 1 ? '' : 's'} · ${analytics.currentStreak}-day streak`}
                icon={Activity}
              />
              <KpiCard
                label="Success rate"
                value={successDisplay}
                hint={`${analytics.failedRuns} failed run${analytics.failedRuns === 1 ? '' : 's'}`}
                icon={CheckCircle2}
                progress={analytics.successRate}
              />
              <KpiCard
                label="Average runtime"
                value={formatDuration(analytics.avgDurationMs)}
                hint="Across all recorded runs"
                icon={Timer}
              />
              <KpiCard
                label="Scripts exercised"
                value={String(analytics.scriptsRun)}
                hint="Distinct scripts executed"
                icon={FileCode2}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
              <div className="flex flex-col rounded-xl border border-border bg-card p-5 text-card-foreground">
                <ActivityChart activity={analytics.activity} />
              </div>
              <div className="rounded-xl border border-border bg-card p-5 text-card-foreground">
                <TopScripts
                  topScripts={analytics.topScripts}
                  canOpen={(script) => scripts.some((item) => item.path === script.path)}
                  onOpen={(script) => {
                    void selectScript(script.path);
                    setView('scripts');
                  }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-5 text-card-foreground">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-foreground">
                    Recent failures
                  </h2>
                  <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                    Latest runs that exited with an error
                  </p>
                </div>
                {recentFailures.length > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground"
                    onClick={() => setView('runs')}
                  >
                    Inspect in run history →
                  </Button>
                )}
              </div>

              {recentFailures.length === 0 ? (
                <div className="mt-4 flex items-center gap-3 rounded-xl border border-border bg-card/50 px-4 py-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-success/25 bg-success/10 text-success">
                    <ShieldCheck size={16} />
                  </span>
                  <div>
                    <p className="text-[12.5px] font-medium text-foreground">All clear</p>
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                      No failed runs recorded in this workspace.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-4 overflow-hidden rounded-xl border border-border">
                  {recentFailures.map((run, index) => (
                    <button
                      key={run.id}
                      type="button"
                      onClick={() => setView('runs')}
                      className={cn(
                        'flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-muted/40',
                        index > 0 && 'border-t border-border',
                      )}
                    >
                      <XCircle size={14} className="shrink-0 text-destructive" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-[11.5px] font-medium text-foreground/90">
                          {run.title}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                          {run.command}
                        </div>
                      </div>
                      <div className="w-[58px] shrink-0 text-right font-mono text-[10px] text-destructive">
                        exit {run.exitCode ?? '—'}
                      </div>
                      <div className="hidden w-[70px] shrink-0 text-right font-mono text-[10px] text-muted-foreground sm:block">
                        {formatDuration(run.durationMs)}
                      </div>
                      <div className="hidden w-[74px] shrink-0 text-right text-[10.5px] text-muted-foreground md:block">
                        {formatRelativeTime(run.startedAt)}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
