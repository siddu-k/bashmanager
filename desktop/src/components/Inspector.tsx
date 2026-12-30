import {
  Ban,
  CheckCircle2,
  Clock,
  FileCode2,
  Folder,
  Lock,
  PanelRightClose,
  Pencil,
  Play,
  Shield,
  ShieldOff,
  Trash2,
  XCircle,
} from 'lucide-react';
import { DEFAULT_PANEL_SIZES, useAppStore } from '../lib/store';
import {
  cn,
  formatBytes,
  formatDateTime,
  formatDuration,
  formatRelativeTime,
  lineCount,
} from '../lib/utils';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ResizeHandle } from './ResizeHandle';

function DetailRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 py-[5px]">
      <span className="shrink-0 text-[11.5px] text-muted-foreground">{label}</span>
      <span
        className={cn(
          'min-w-0 break-words text-right text-[11.5px] text-foreground/85',
          mono && 'font-mono text-[10.5px]',
        )}
      >
        {value}
      </span>
    </div>
  );
}

export function Inspector() {
  const detail = useAppStore((state) => state.detail);
  const draft = useAppStore((state) => state.draft);
  const runs = useAppStore((state) => state.runs);
  const toggleInspector = useAppStore((state) => state.toggleInspector);
  const openLockDialog = useAppStore((state) => state.openLockDialog);
  const requestRemoveLock = useAppStore((state) => state.requestRemoveLock);
  const openRenameDialog = useAppStore((state) => state.openRenameDialog);
  const requestDelete = useAppStore((state) => state.requestDelete);
  const selectScript = useAppStore((state) => state.selectScript);
  const setView = useAppStore((state) => state.setView);
  const inspectorWidth = useAppStore((state) => state.inspectorWidth);
  const setInspectorWidth = useAppStore((state) => state.setInspectorWidth);

  const scriptRuns = detail
    ? runs.filter((run) => run.kind === 'script' && run.target === detail.meta.path)
    : [];

  const total = scriptRuns.length;
  const success = scriptRuns.filter((run) => run.status === 'success').length;
  const successRate = total === 0 ? null : Math.round((success / total) * 100);
  const avgDuration =
    total === 0 ? null : Math.round(scriptRuns.reduce((sum, run) => sum + run.durationMs, 0) / total);

  return (
    <aside
      className="relative hidden shrink-0 flex-col border-l border-border bg-sidebar/40 min-[1380px]:flex"
      style={{ width: inspectorWidth }}
    >
      <ResizeHandle
        orientation="vertical"
        label="Resize inspector panel"
        className="left-[-3px]"
        onDrag={(delta) => setInspectorWidth(useAppStore.getState().inspectorWidth - delta)}
        onDoubleClick={() => setInspectorWidth(DEFAULT_PANEL_SIZES.inspectorWidth)}
      />
      <div className="flex h-[46px] shrink-0 items-center justify-between border-b border-border px-4">
        <span className="mono-label">Inspector</span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              onClick={() => toggleInspector()}
              aria-label="Hide inspector"
            >
              <PanelRightClose />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="left">Hide inspector</TooltipContent>
        </Tooltip>
      </div>

      {!detail ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <FileCode2 size={20} className="text-muted-foreground" />
          <p className="mt-3 text-[12px] text-muted-foreground">
            Select a script to inspect its details.
          </p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="px-4 pb-4 pt-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary/60 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                {detail.meta.extension.slice(0, 3)}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium text-foreground">
                  {detail.meta.name}
                </div>
                <div className="mt-0.5 flex items-center gap-1 truncate font-mono text-[10px] text-muted-foreground">
                  <Folder size={10} />
                  {detail.meta.category || 'root'} / {detail.meta.extension}
                </div>
              </div>
            </div>
            {detail.meta.description && (
              <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
                {detail.meta.description}
              </p>
            )}
          </div>

          <div className="border-t border-border px-4 py-3">
            <div className="mono-label mb-1.5">File</div>
            <DetailRow label="Path" value={detail.meta.path} mono />
            <DetailRow label="Size" value={formatBytes(detail.meta.size)} />
            <DetailRow label="Lines" value={String(lineCount(draft))} />
            <DetailRow label="Modified" value={formatDateTime(detail.meta.modifiedAt)} />
          </div>

          <div className="border-t border-border px-4 py-3">
            <div className="mono-label mb-2">Protection</div>
            {detail.meta.isLocked ? (
              <div className="rounded-lg border border-warning/25 bg-warning/[0.06] p-3">
                <div className="flex items-center gap-2 text-[12px] font-medium text-warning">
                  <Lock size={13} />
                  Password protected
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                  A password is required to open, edit, run, rename, or delete this script.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2.5 w-full"
                  onClick={() => requestRemoveLock(detail.meta.path)}
                >
                  <ShieldOff className="size-3.5" />
                  Remove lock
                </Button>
              </div>
            ) : (
              <div className="rounded-lg border border-border bg-card/50 p-3">
                <div className="flex items-center gap-2 text-[12px] font-medium text-foreground">
                  <Shield size={13} className="text-muted-foreground" />
                  No password lock
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                  Add a password gate before this script can be opened or executed.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-2.5 w-full"
                  onClick={() => openLockDialog(detail.meta.path)}
                >
                  <Lock className="size-3.5" />
                  Lock script
                </Button>
              </div>
            )}
          </div>

          <div className="border-t border-border px-4 py-3">
            <div className="flex items-center justify-between">
              <div className="mono-label">Reliability</div>
              <span className="font-mono text-[10px] text-muted-foreground">{total} runs</span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              <div className="rounded-lg border border-border bg-card/50 px-2 py-2">
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Play size={10} />
                  Runs
                </div>
                <div className="mt-1 text-[15px] font-semibold tracking-tight text-foreground">
                  {total}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-card/50 px-2 py-2">
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <CheckCircle2 size={10} />
                  Pass
                </div>
                <div className="mt-1 text-[15px] font-semibold tracking-tight text-foreground">
                  {successRate === null ? '—' : `${successRate}%`}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-card/50 px-2 py-2">
                <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Clock size={10} />
                  Avg
                </div>
                <div className="mt-1 truncate text-[14px] font-semibold tracking-tight text-foreground">
                  {avgDuration === null ? '—' : formatDuration(avgDuration)}
                </div>
              </div>
            </div>

            {total > 0 && (
              <div className="mt-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] text-muted-foreground">Recent runs</span>
                  <button
                    type="button"
                    className="text-[10.5px] text-muted-foreground transition-colors hover:text-foreground"
                    onClick={() => setView('runs')}
                  >
                    View all
                  </button>
                </div>
                {scriptRuns.slice(0, 4).map((run) => (
                  <div
                    key={run.id}
                    className="flex items-center gap-2 rounded-md px-1.5 py-[5px] hover:bg-muted/40"
                  >
                    {run.status === 'success' ? (
                      <CheckCircle2 size={11.5} className="shrink-0 text-success" />
                    ) : run.status === 'cancelled' ? (
                      <Ban size={11.5} className="shrink-0 text-warning" />
                    ) : (
                      <XCircle size={11.5} className="shrink-0 text-destructive" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-[11px] text-foreground/80">
                      {formatRelativeTime(run.startedAt)}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {formatDuration(run.durationMs)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {total === 0 && (
              <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground">
                No runs recorded for this script yet.
              </p>
            )}
          </div>

          <div className="border-t border-border px-4 py-3">
            <div className="mono-label mb-2">Manage</div>
            <div className="space-y-1.5">
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-start"
                onClick={() => {
                  if (!detail) return;
                  selectScript(detail.meta.path);
                  openRenameDialog(detail.meta.path);
                }}
              >
                <Pencil className="size-3.5" />
                Rename or move
              </Button>
              <Button
                variant="destructive"
                size="sm"
                className="w-full justify-start"
                onClick={() => requestDelete(detail.meta.path)}
              >
                <Trash2 className="size-3.5" />
                Delete script
              </Button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
