import { AlertTriangle, Loader2, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useAppStore } from '../lib/store';
import { Modal } from './Modal';

export function ConfirmDialog() {
  const dialog = useAppStore((state) => state.confirmDialog);
  const confirmDialogAction = useAppStore((state) => state.confirmDialogAction);
  const closeConfirm = useAppStore((state) => state.closeConfirm);
  const [busy, setBusy] = useState(false);

  if (!dialog) return null;

  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await confirmDialogAction();
    } finally {
      setBusy(false);
    }
  };

  const isClear = dialog.kind === 'clear-runs';

  return (
    <Modal
      open
      onClose={() => {
        if (!busy) closeConfirm();
      }}
      widthClass="max-w-[420px]"
      centered
      closeOnBackdrop={!busy}
      showClose={false}
      footer={
        <>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={closeConfirm}>
            Cancel
          </button>
          <button
            type="button"
            className={dialog.danger ? 'btn btn-danger-solid' : 'btn btn-primary'}
            disabled={busy}
            onClick={() => void run()}
          >
            {busy ? (
              <Loader2 size={14} className="animate-spin-slow" />
            ) : (
              <Trash2 size={13} />
            )}
            {dialog.confirmLabel}
          </button>
        </>
      }
    >
      <div className="flex items-start gap-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-coral/25 bg-coral/[0.08] text-coral">
          <AlertTriangle size={17} />
        </span>
        <div className="min-w-0 pt-0.5">
          <h2 className="text-[16px] font-semibold leading-tight tracking-[-0.02em] text-ivory">
            {dialog.title}
          </h2>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{dialog.message}</p>
          {isClear && (
            <p className="mt-2 font-mono text-[10.5px] text-faint">
              Scripts and locks are not affected.
            </p>
          )}
        </div>
      </div>
    </Modal>
  );
}
