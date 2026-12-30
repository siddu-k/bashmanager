import { useEffect, useRef, useState } from 'react';
import { ChevronDown, FileCode2, Folder, Loader2, Plus } from 'lucide-react';
import { useAppStore } from '../lib/store';
import { cn, errorMessage } from '../lib/utils';
import { Button } from '@/components/ui/button';
import { Modal } from './Modal';

type TemplateId = 'blank' | 'hello' | 'args' | 'menu';

const TEMPLATES: Array<{ id: TemplateId; label: string; description: string; content: string }> = [
  {
    id: 'blank',
    label: 'Blank',
    description: 'Just the shebang',
    content: '#!/usr/bin/env bash\nset -euo pipefail\n\n',
  },
  {
    id: 'hello',
    label: 'Hello world',
    description: 'Print a greeting',
    content:
      '#!/usr/bin/env bash\nset -euo pipefail\n\nname="${1:-operator}"\necho "Hello, ${name}."\n',
  },
  {
    id: 'args',
    label: 'With arguments',
    description: 'Parse optional flags',
    content:
      '#!/usr/bin/env bash\nset -euo pipefail\n\n# Usage: script.sh [--verbose] <target>\nverbose=false\ntarget=""\n\nfor arg in "$@"; do\n  case "$arg" in\n    --verbose|-v) verbose=true ;;\n    *) target="$arg" ;;\n  esac\ndone\n\nif [[ -z "$target" ]]; then\n  echo "Usage: $0 [--verbose] <target>" >&2\n  exit 1\nfi\n\nif [[ "$verbose" == true ]]; then\n  echo "Running against ${target}…"\nfi\n\necho "Done: ${target}"\n',
  },
  {
    id: 'menu',
    label: 'Interactive menu',
    description: 'Prompt for a choice',
    content:
      '#!/usr/bin/env bash\nset -euo pipefail\n\nPS3="Choose an option: "\nselect choice in "Status" "Deploy" "Quit"; do\n  case "$choice" in\n    Status) echo "All systems nominal." ;;\n    Deploy) echo "Deploying…" ;;\n    Quit) exit 0 ;;\n    *) echo "Invalid choice" ;;\n  esac\ndone\n',
  },
];

const EXTENSION_HINTS = ['sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd'];

const INPUT_CLASS =
  'h-9 w-full min-w-0 rounded-lg border border-input bg-transparent font-mono text-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 selectable';

function folderLabel(folder: string): string {
  const depth = folder.split('/').length - 1;
  return `${'\u00a0\u00a0'.repeat(depth)}${depth > 0 ? '↳ ' : ''}${folder}`;
}

export function NewScriptDialog() {
  const open = useAppStore((state) => state.newScriptOpen);
  const initialPath = useAppStore((state) => state.newScriptInitialPath);
  const folders = useAppStore((state) => state.folders);
  const closeNewScript = useAppStore((state) => state.closeNewScript);
  const createScript = useAppStore((state) => state.createScript);

  const [folder, setFolder] = useState('');
  const [name, setName] = useState('');
  const [template, setTemplate] = useState<TemplateId>('blank');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setFolder(initialPath.replace(/\/+$/, ''));
    setName('');
    setTemplate('blank');
    setError(null);
    setBusy(false);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open, initialPath]);

  const cleanFolder = folder.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const cleanName = name.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  const lastSegment = cleanName.split('/').pop() ?? '';
  const hasExtension = /\.[a-z0-9]{1,8}$/i.test(lastSegment);
  const basePath = cleanName ? `${cleanFolder ? `${cleanFolder}/` : ''}${cleanName}` : '';
  const normalized = basePath && !hasExtension ? `${basePath}.sh` : basePath;

  const folderOptions = (() => {
    const set = new Set(folders);
    if (cleanFolder && !set.has(cleanFolder)) {
      set.add(cleanFolder);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  })();

  const submit = async () => {
    if (busy) return;
    if (!cleanName) {
      setError('Enter a file name, for example release.sh');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const content = TEMPLATES.find((item) => item.id === template)?.content ?? '';
      await createScript(normalized, content);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={closeNewScript}
      eyebrow="New script"
      title="Create a script"
      widthClass="sm:max-w-[520px]"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={closeNewScript} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" disabled={busy || !cleanName} onClick={() => void submit()}>
            {busy ? <Loader2 className="animate-spin" /> : <Plus />}
            {busy ? 'Creating…' : 'Create script'}
          </Button>
        </>
      }
    >
      <div>
        <label className="field-label" htmlFor="new-script-folder">
          Folder
        </label>
        <div className="relative">
          <Folder
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground"
          />
          <select
            id="new-script-folder"
            value={cleanFolder}
            onChange={(event) => {
              setFolder(event.target.value);
              if (error) setError(null);
              inputRef.current?.focus();
            }}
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
          <label className="field-label" htmlFor="new-script-path">
            File name
          </label>
          <div className="relative">
            <FileCode2
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              ref={inputRef}
              id="new-script-path"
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
              className={cn(INPUT_CLASS, 'pl-9 pr-3 text-[12px]')}
              placeholder="release.sh"
              spellCheck={false}
              autoComplete="off"
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>
              Without an extension, <span className="font-mono text-foreground">.sh</span> is
              added.
            </span>
            {normalized && (
              <span className="hidden shrink-0 font-mono text-[10px] text-muted-foreground sm:inline">
                → {normalized}
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {EXTENSION_HINTS.map((ext) => (
              <button
                key={ext}
                type="button"
                onClick={() => {
                  const base = cleanName.replace(/\.[a-z0-9]+$/i, '');
                  setName(`${base || 'script'}.${ext}`);
                  inputRef.current?.focus();
                }}
                className="rounded-md border border-border bg-secondary/40 px-1.5 py-0.5 font-mono text-[9.5px] text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                .{ext}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <span className="field-label">Starter template</span>
          <div className="grid grid-cols-2 gap-2">
            {TEMPLATES.map((item) => {
              const active = template === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTemplate(item.id)}
                  className={cn(
                    'rounded-xl border px-3 py-2.5 text-left transition-all',
                    active
                      ? 'border-foreground/35 bg-secondary/70 shadow-sm'
                      : 'border-border bg-card hover:bg-secondary/40',
                  )}
                >
                  <div
                    className={cn(
                      'text-[12px] font-medium',
                      active ? 'text-foreground' : 'text-foreground/85',
                    )}
                  >
                    {item.label}
                  </div>
                  <div className="mt-0.5 text-[10.5px] text-muted-foreground">
                    {item.description}
                  </div>
                </button>
              );
            })}
          </div>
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
