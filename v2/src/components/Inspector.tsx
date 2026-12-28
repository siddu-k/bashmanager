import {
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
  Ban,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import {
  cn,
  formatBytes,
  formatDateTime,
  formatDuration,
  formatRelativeTime,
  lineCount,
} from '../lib/utils';

function DetailRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 py-[5px]">
      <span className="shrink-0 text-[11.5px] text-faint">{label}</span>
      <span
        className={cn(
          'min-w-0 break-words text-right text-[11.5px] text-[#c9d3cc]',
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

  const scriptRuns = detail
    ? runs.filter((run) => run.kind === 'script' && run.target === detail.meta.path)
    : [];

  const total = scriptRuns.length;
  const success = scriptRuns.filter((run) => run.status === 'success').length;
  const successRate = total === 0 ? null : Math.round((success / total) * 100);
  const avgDuration =
    total === 0 ? null : Math.round(scriptRuns.reduce((sum, run) => sum + run.durationMs, 0) / total);

  return (
    <aside className="hidden w-[272px] shrink-0 flex-col border-l border-line bg-panel min-[1380px]:flex">
      <div className="flex h-[46px] shrink-0 items-center justify-between border-b border-line px-4">
        <span className="mono-label">Inspector</span>
        <button
          type="button"
          className="icon-btn h-7 w-7"
          onClick={() => toggleInspector()}
          title="Hide inspector"
          aria-label="Hide inspector"
        >
          <PanelRightClose size={14} />
        </button>
      </div>

      {!detail ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <FileCode2 size={20} className="text-faint" />
          <p className="mt-3 text-[12px] text-muted">Select a script to inspect its details.</p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="px-4 pb-4 pt-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-lime/25 bg-lime/[0.07] font-mono text-[10px] font-semibold uppercase text-lime">
                {detail.meta.extension.slice(0, 3)}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-medium text-ivory">
                  {detail.meta.name}
                </div>
                <div className="mt-0.5 flex items-center gap-1 truncate font-mono text-[10px] text-faint">
                  <Folder size={10} />
                  {detail.meta.category || 'root'} / {detail.meta.extension}
                </div>
              </div>
            </div>
            {detail.meta.description && (
              <p className="mt-3 text-[11.5px] leading-relaxed text-[#8e9e94]">
                {detail.meta.description}
              </p>
            )}
          </div>

          <div className="border-t border-line px-4 py-3">
            <div className="mono-label mb-1.5">File</div>
            <DetailRow label="Path" value={detail.meta.path} mono />
            <DetailRow label="Size" value={formatBytes(detail.meta.size)} />
            <DetailRow label="Lines" value={String(lineCount(draft))} />
            <DetailRow label="Modified" value={formatDateTime(detail.meta.modifiedAt)} />
          </div>

          <div className="border-t border-line px-4 py-3">
            <div className="mono-label mb-2">Protection</div>
            {detail.meta.isLocked ? (
              <div className="rounded-xl border border-amber/25 bg-amber/[0.05] p-3">
                <div className="flex items-center gap-2 text-[12px] font-medium text-amber">
                  <Lock size={13} />
                  Password protected
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#a99b7d]">
                  A password is required to open, edit, run, rename, or delete this script.
                </p>
                <button
                  type="button"
                  className="btn btn-outline btn-sm mt-2.5 w-full"
                  onClick={() => requestRemoveLock(detail.meta.path)}
                >
                  <ShieldOff size={12} />
                  Remove lock
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-line bg-panel-2/60 p-3">
                <div className="flex items-center gap-2 text-[12px] font-medium text-[#cfd8d1]">
                  <Shield size={13} className="text-faint" />
                  No password lock
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#77877e]">
                  Add a password gate before this script can be opened or executed.
                </p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm mt-2.5 w-full"
                  onClick={() => openLockDialog(detail.meta.path)}
                >
                  <Lock size={12} />
                  Lock script
                </button>
              </div>
            )}
          </div>

          <div className="border-t border-line px-4 py-3">
            <div className="flex items-center justify-between">
              <div className="mono-label">Reliability</div>
              <span className="font-mono text-[10px] text-faint">{total} runs</span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              <div className="rounded-lg border border-line bg-panel-2/60 px-2 py-2">
                <div className="flex items-center gap-1 text-[10px] text-faint">
                  <Play size={10} />
                  Runs
                </div>
                <div className="mt-1 text-[15px] font-semibold tracking-tight text-ivory">{total}</div>
              </div>
              <div className="rounded-lg border border-line bg-panel-2/60 px-2 py-2">
                <div className="flex items-center gap-1 text-[10px] text-faint">
                  <CheckCircle2 size={10} />
                  Pass
                </div>
                <div className="mt-1 text-[15px] font-semibold tracking-tight text-ivory">
                  {successRate === null ? '—' : `${successRate}%`}
                </div>
              </div>
              <div className="rounded-lg border border-line bg-panel-2/60 px-2 py-2">
                <div className="flex items-center gap-1 text-[10px] text-faint">
                  <Clock size={10} />
                  Avg
                </div>
                <div className="mt-1 truncate text-[14px] font-semibold tracking-tight text-ivory">
                  {avgDuration === null ? '—' : formatDuration(avgDuration)}
                </div>
              </div>
            </div>

            {total > 0 && (
              <div className="mt-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] text-faint">Recent runs</span>
                  <button
                    type="button"
                    className="text-[10.5px] text-[#a9b6ad] transition-colors hover:text-lime"
                    onClick={() => setView('runs')}
                  >
                    View all
                  </button>
                </div>
                {scriptRuns.slice(0, 4).map((run) => (
                  <div
                    key={run.id}
                    className="flex items-center gap-2 rounded-lg px-1.5 py-[5px] hover:bg-white/[0.03]"
                  >
                    {run.status === 'success' ? (
                      <CheckCircle2 size={11.5} className="shrink-0 text-lime" />
                    ) : run.status === 'cancelled' ? (
                      <Ban size={11.5} className="shrink-0 text-amber" />
                    ) : (
                      <XCircle size={11.5} className="shrink-0 text-coral" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-[11px] text-[#a9b6ad]">
                      {formatRelativeTime(run.startedAt)}
                    </span>
                    <span className="font-mono text-[10px] text-faint">
                      {formatDuration(run.durationMs)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {total === 0 && (
              <p className="mt-2.5 text-[11px] leading-relaxed text-faint">
                No runs recorded for this script yet.
              </p>
            )}
          </div>

          <div className="border-t border-line px-4 py-3">
            <div className="mono-label mb-2">Manage</div>
            <div className="space-y-1.5">
              <button
                type="button"
                className="btn btn-secondary btn-sm w-full justify-start"
                onClick={() => {
                  if (!detail) return;
                  selectScript(detail.meta.path); // no-op when already selected
                  openRenameDialog(detail.meta.path);
                }}
              >
                <Pencil size={12} />
                Rename or move
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm w-full justify-start"
                onClick={() => requestDelete(detail.meta.path)}
              >
                <Trash2 size={12} />
                Delete script
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
