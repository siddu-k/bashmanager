import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { useAppStore } from '../lib/store';
import { Modal } from './Modal';

export function LockDialog() {
  const dialog = useAppStore((state) => state.lockDialog);
  const submitLockDialog = useAppStore((state) => state.submitLockDialog);
  const closeLockDialog = useAppStore((state) => state.closeLockDialog);

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [visible, setVisible] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!dialog) return;
    setPassword('');
    setConfirm('');
    setVisible(false);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [dialog?.path]);

  if (!dialog) return null;

  const busy = Boolean(dialog.busy);
  const mismatch = confirm.length > 0 && password !== confirm;

  const submit = async () => {
    if (busy) return;
    await submitLockDialog(password, confirm);
  };

  return (
    <Modal
      open
      onClose={() => {
        if (!busy) closeLockDialog();
      }}
      eyebrow="Script protection"
      title="Lock script with a password"
      widthClass="max-w-[440px]"
      closeOnBackdrop={!busy}
      footer={
        <>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={closeLockDialog}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !password || !confirm}
            onClick={() => void submit()}
          >
            {busy ? <Loader2 size={14} className="animate-spin-slow" /> : <Lock size={13} />}
            Lock script
          </button>
        </>
      }
    >
      <div>
        <div className="flex items-start gap-3 rounded-xl border border-amber/20 bg-amber/[0.045] p-3.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber/25 bg-amber/[0.08] text-amber">
            <Lock size={14} />
          </span>
          <div className="min-w-0">
            <div className="truncate font-mono text-[11.5px] text-[#d9d3c2]">{dialog.path}</div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-[#a99b7d]">
              Once locked, this script's contents can only be opened, edited, run, renamed, or
              deleted after entering this password. The lock is stored as an Argon2 hash on this
              machine — there is no recovery if you forget it.
            </p>
          </div>
        </div>

        <div className="mt-4">
          <label className="field-label" htmlFor="lock-password">
            Password
          </label>
          <div className="relative">
            <input
              ref={inputRef}
              id="lock-password"
              type={visible ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={busy}
              className="input pr-10 font-mono text-[12.5px]"
              placeholder="At least 3 characters"
              autoComplete="new-password"
              spellCheck={false}
            />
            <button
              type="button"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-faint transition-colors hover:bg-white/5 hover:text-ivory"
              onClick={() => setVisible((value) => !value)}
              aria-label={visible ? 'Hide password' : 'Show password'}
              tabIndex={-1}
            >
              {visible ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
        </div>

        <div className="mt-3">
          <label className="field-label" htmlFor="lock-confirm">
            Confirm password
          </label>
          <input
            id="lock-confirm"
            type={visible ? 'text' : 'password'}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submit();
              }
            }}
            disabled={busy}
            className="input font-mono text-[12.5px]"
            placeholder="Repeat password"
            autoComplete="new-password"
            spellCheck={false}
          />
        </div>

        {dialog.error && (
          <div className="mt-3 rounded-lg border border-coral/25 bg-coral/[0.07] px-3 py-2 text-[11.5px] leading-relaxed text-[#ffc0b3]">
            {dialog.error}
          </div>
        )}
        {!dialog.error && mismatch && (
          <div className="mt-3 text-[11.5px] text-amber">Passwords do not match yet.</div>
        )}
      </div>
    </Modal>
  );
}
