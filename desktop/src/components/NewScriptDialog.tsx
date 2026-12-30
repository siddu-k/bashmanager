import { useEffect, useRef, useState } from 'react';
import { FileCode2, Loader2, Plus } from 'lucide-react';
import { useAppStore } from '../lib/store';
import { cn, errorMessage } from '../lib/utils';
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

export function NewScriptDialog() {
  const open = useAppStore((state) => state.newScriptOpen);
  const closeNewScript = useAppStore((state) => state.closeNewScript);
  const createScript = useAppStore((state) => state.createScript);

  const [path, setPath] = useState('');
  const [template, setTemplate] = useState<TemplateId>('blank');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setPath('');
    setTemplate('blank');
    setError(null);
    setBusy(false);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const normalized = path.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  const hasExtension = /\.[a-z0-9]{1,8}$/i.test(normalized.split('/').pop() ?? '');
  const previewPath = normalized && !hasExtension ? `${normalized}.sh` : normalized;

  const submit = async () => {
    if (busy) return;
    if (!normalized) {
      setError('Enter a file name, for example deploy/release.sh');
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
      widthClass="max-w-[520px]"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={closeNewScript}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !normalized}
            onClick={() => void submit()}
          >
            {busy ? <Loader2 size={14} className="animate-spin-slow" /> : <Plus size={15} />}
            {busy ? 'Creating…' : 'Create script'}
          </button>
        </>
      }
    >
      <div>
        <label className="field-label" htmlFor="new-script-path">
          File path
        </label>
        <div className="relative">
          <FileCode2
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
          />
          <input
            ref={inputRef}
            id="new-script-path"
            value={path}
            onChange={(event) => {
              setPath(event.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submit();
              }
            }}
            className="input selectable pl-9 font-mono text-[12px]"
            placeholder="deploy/release.sh"
            spellCheck={false}
            autoComplete="off"
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-faint">
          <span>
            Folders become collections. Without an extension, <span className="font-mono text-muted">.sh</span>{' '}
            is added.
          </span>
          {normalized && (
            <span className="hidden shrink-0 font-mono text-[10px] text-[#93a198] sm:inline">
              → {previewPath}
            </span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {EXTENSION_HINTS.map((ext) => (
            <button
              key={ext}
              type="button"
              onClick={() => {
                const base = (normalized.split('/').pop() ?? '').replace(/\.[a-z0-9]+$/i, '');
                const dir = normalized.includes('/')
                  ? `${normalized.slice(0, normalized.lastIndexOf('/') + 1)}`
                  : '';
                setPath(`${dir}${base || 'script'}.${ext}`);
                inputRef.current?.focus();
              }}
              className="rounded-md border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[9.5px] text-faint transition-colors hover:border-line-strong hover:text-ivory"
            >
              .{ext}
            </button>
          ))}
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
                      ? 'border-lime/45 bg-lime/[0.07] shadow-[inset_0_1px_0_rgba(238,241,230,0.04)]'
                      : 'border-line bg-panel-2/50 hover:border-line-strong hover:bg-panel-2',
                  )}
                >
                  <div
                    className={cn(
                      'text-[12px] font-medium',
                      active ? 'text-[#e9f5c8]' : 'text-[#d5ddd7]',
                    )}
                  >
                    {item.label}
                  </div>
                  <div className="mt-0.5 text-[10.5px] text-faint">{item.description}</div>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-coral/25 bg-coral/[0.07] px-3 py-2 text-[11.5px] leading-relaxed text-[#ffc0b3]">
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
