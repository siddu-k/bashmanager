import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Folder, FolderPlus, Loader2 } from 'lucide-react';
import { useAppStore } from '../lib/store';
import { cn, errorMessage } from '../lib/utils';
import { Button } from '@/components/ui/button';
import { Modal } from './Modal';

const INPUT_CLASS =
  'h-9 w-full min-w-0 rounded-lg border border-input bg-transparent font-mono text-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 selectable';

function folderLabel(folder: string): string {
  const depth = folder.split('/').length - 1;
  return `${'\u00a0\u00a0'.repeat(depth)}${depth > 0 ? '↳ ' : ''}${folder}`;
}

export function NewFolderDialog() {
  const open = useAppStore((state) => state.newFolderOpen);
  const closeNewFolder = useAppStore((state) => state.closeNewFolder);
  const createFolder = useAppStore((state) => state.createFolder);
  const folders = useAppStore((state) => state.folders);
  const categoryFilter = useAppStore((state) => state.categoryFilter);

  const [parent, setParent] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const activeFolder = categoryFilter.startsWith('cat:') ? categoryFilter.slice(4) : '';
    setParent(activeFolder);
    setName('');
    setError(null);
    setBusy(false);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  const cleanParent = parent.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const cleanName = name
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/{2,}/g, '/');
  const normalized = cleanName
    ? `${cleanParent ? `${cleanParent}/` : ''}${cleanName}`
    : '';

  const folderOptions = (() => {
    const set = new Set(folders);
    if (cleanParent && !set.has(cleanParent)) set.add(cleanParent);
    return [...set].sort((a, b) => a.localeCompare(b));
  })();

  const submit = async () => {
    if (busy) return;
    if (!cleanName) {
      setError('Enter a folder name, for example deploy or release');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createFolder(normalized);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) closeNewFolder();
      }}
      eyebrow="New folder"
      title={normalized ? `Create “${normalized}”` : 'Create a folder'}
      widthClass="sm:max-w-[480px]"
      closeOnBackdrop={!busy}
      footer={
        <>
          <Button type="button" variant="ghost" disabled={busy} onClick={closeNewFolder}>
            Cancel
          </Button>
          <Button type="button" disabled={busy || !cleanName} onClick={() => void submit()}>
            {busy ? <Loader2 className="animate-spin" /> : <FolderPlus />}
            {busy ? 'Creating…' : 'Create folder'}
          </Button>
        </>
      }
    >
      <div>
        <label className="field-label" htmlFor="new-folder-parent">
          Parent folder
        </label>
        <div className="relative">
          <Folder
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground"
          />
          <select
            id="new-folder-parent"
            value={cleanParent}
            onChange={(event) => {
              setParent(event.target.value);
              if (error) setError(null);
              inputRef.current?.focus();
            }}
            disabled={busy}
            className={cn(INPUT_CLASS, 'appearance-none pl-9 pr-8 text-[12px]')}
          >
            <option value="">Root (workspace)</option>
            {folderOptions.map((item) => (
              <option key={item} value={item}>
                {folderLabel(item)}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
        </div>

        <div className="mt-4">
          <label className="field-label" htmlFor="new-folder-name">
            Folder name
          </label>
          <input
            ref={inputRef}
            id="new-folder-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submit();
              }
            }}
            disabled={busy}
            className={cn(INPUT_CLASS, 'px-3 text-[12px]')}
            placeholder="release"
            spellCheck={false}
            autoComplete="off"
          />
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
            Use <span className="font-mono text-foreground">/</span> to nest several folders at
            once, for example <span className="font-mono text-foreground">ops/release</span>.
            Missing folders are created inside your workspace.
          </p>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[11.5px] leading-relaxed text-destructive">
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
