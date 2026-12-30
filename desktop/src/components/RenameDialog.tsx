import { useEffect, useRef, useState } from 'react';
import { FileCode2, Loader2 } from 'lucide-react';
import { useAppStore } from '../lib/store';
import { Modal } from './Modal';

export function RenameDialog() {
  const dialog = useAppStore((state) => state.renameDialog);
  const submitRenameDialog = useAppStore((state) => state.submitRenameDialog);
  const closeRenameDialog = useAppStore((state) => state.closeRenameDialog);

  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!dialog) return;
    setValue(dialog.value);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [dialog?.path]);

  if (!dialog) return null;

  const busy = Boolean(dialog.busy);
  const normalized = value.trim().replace(/\\/g, '/');
  const unchanged = normalized === dialog.path;

  return (
    <Modal
      open
      onClose={() => {
        if (!busy) closeRenameDialog();
      }}
      eyebrow="Rename or move"
      title="Move script to a new path"
      widthClass="max-w-[480px]"
      closeOnBackdrop={!busy}
      footer={
        <>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={closeRenameDialog}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !normalized}
            onClick={() => void submitRenameDialog(value)}
          >
            {busy && <Loader2 size={14} className="animate-spin-slow" />}
            Rename / move
          </button>
        </>
      }
    >
      <div>
        <div className="rounded-xl border border-line bg-panel-2/70 px-3 py-2.5 font-mono text-[11px] text-faint">
          Current path: <span className="text-[#c8d3cb]">{dialog.path}</span>
        </div>

        <div className="mt-4">
          <label className="field-label" htmlFor="rename-path">
            New path
          </label>
          <div className="relative">
            <FileCode2
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
            />
            <input
              ref={inputRef}
              id="rename-path"
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (!busy && normalized && !unchanged) void submitRenameDialog(value);
                }
              }}
              disabled={busy}
              className="input selectable pl-9 font-mono text-[12px]"
              placeholder="folder/newname.sh"
              spellCheck={false}
              autoComplete="off"
            />
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-faint">
            Folders are created automatically. Changing the folder moves the script into a new
            collection; run history follows the new path.
          </p>
        </div>

        {dialog.error && (
          <div className="mt-3 rounded-lg border border-coral/25 bg-coral/[0.07] px-3 py-2 text-[11.5px] leading-relaxed text-[#ffc0b3]">
            {dialog.error}
          </div>
        )}
      </div>
    </Modal>
  );
}
