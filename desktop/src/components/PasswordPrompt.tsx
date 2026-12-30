import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2 } from 'lucide-react';
import { useAppStore } from '../lib/store';
import { Modal } from './Modal';

const COPY: Record<
  string,
  { eyebrow: string; title: string; description: string; action: string }
> = {
  open: {
    eyebrow: 'Protected script',
    title: 'Enter password to open',
    description: 'This script is locked. The password is kept only in memory for this session.',
    action: 'Unlock script',
  },
  run: {
    eyebrow: 'Protected script',
    title: 'Enter password to run',
    description: 'Running a locked script requires its password. It will be remembered for this session.',
    action: 'Unlock & run',
  },
  delete: {
    eyebrow: 'Protected script',
    title: 'Enter password to delete',
    description: 'This script is password protected. Confirm the password to permanently delete it.',
    action: 'Delete script',
  },
  rename: {
    eyebrow: 'Protected script',
    title: 'Enter password to rename',
    description: 'Renaming or moving a locked script requires its password.',
    action: 'Rename script',
  },
  'remove-lock': {
    eyebrow: 'Protected script',
    title: 'Enter password to remove lock',
    description: 'Removing the lock makes this script readable and runnable without a password.',
    action: 'Remove lock',
  },
};

export function PasswordPrompt() {
  const prompt = useAppStore((state) => state.passwordPrompt);
  const submitPassword = useAppStore((state) => state.submitPassword);
  const closePasswordPrompt = useAppStore((state) => state.closePasswordPrompt);

  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!prompt) return;
    setPassword('');
    setVisible(false);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [prompt?.mode, prompt?.path, prompt?.newPath]);

  if (!prompt) return null;
  const queueRun = prompt.mode === 'run' && prompt.context === 'queue';
  const copy = queueRun
    ? {
        eyebrow: 'Protected queue step',
        title: 'Enter password to run queue',
        description:
          'A script in the Exe Queue is locked. Enter its password to start the queue; it is remembered for this session.',
        action: 'Unlock & run queue',
      }
    : (COPY[prompt.mode] ?? COPY.open);
  const danger = prompt.mode === 'delete';
  const busy = Boolean(prompt.busy);

  const submit = async () => {
    if (busy || !password) return;
    await submitPassword(password);
  };

  return (
    <Modal
      open
      onClose={() => {
        if (!busy) closePasswordPrompt();
      }}
      eyebrow={copy.eyebrow}
      title={copy.title}
      widthClass="max-w-[430px]"
      closeOnBackdrop={!busy}
      footer={
        <>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={closePasswordPrompt}
          >
            Cancel
          </button>
          <button
            type="button"
            className={danger ? 'btn btn-danger-solid' : 'btn btn-primary'}
            disabled={busy || !password}
            onClick={() => void submit()}
          >
            {busy && <Loader2 size={14} className="animate-spin-slow" />}
            {copy.action}
          </button>
        </>
      }
    >
      <div>
        <div className="flex items-center gap-2 rounded-xl border border-line bg-panel-2/70 px-3 py-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber/25 bg-amber/[0.08] text-amber">
            <KeyRound size={13} />
          </span>
          <div className="min-w-0 font-mono text-[11px] text-[#c9d4cc]">
            <span className="block truncate">{prompt.path}</span>
            {prompt.newPath && (
              <span className="mt-0.5 block truncate text-[10px] text-faint">
                → {prompt.newPath}
              </span>
            )}
          </div>
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-muted">{copy.description}</p>

        <div className="mt-4">
          <label className="field-label" htmlFor="password-prompt-input">
            Password
          </label>
          <div className="relative">
            <input
              ref={inputRef}
              id="password-prompt-input"
              type={visible ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void submit();
                }
              }}
              disabled={busy}
              className="input pr-10 font-mono text-[12.5px]"
              placeholder="Enter password"
              autoComplete="off"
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

        {prompt.error && (
          <div className="mt-3 rounded-lg border border-coral/25 bg-coral/[0.07] px-3 py-2 text-[11.5px] leading-relaxed text-[#ffc0b3]">
            {prompt.error}
          </div>
        )}
      </div>
    </Modal>
  );
}
