import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Folder, FolderOpen, Loader2, Sparkles } from 'lucide-react';
import { pickWorkspaceFolder } from '../lib/api';
import { useAppStore } from '../lib/store';
import { cn, normalizeWorkspaceForDisplay } from '../lib/utils';
import { Button } from '@/components/ui/button';
import { Modal } from './Modal';

const INPUT_CLASS =
  'h-9 w-full min-w-0 rounded-lg border border-input bg-transparent pl-9 pr-3 font-mono text-[11.5px] transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 selectable';

export function WorkspaceSetupDialog() {
  const runtime = useAppStore((state) => state.runtime);
  const completeWorkspaceSetup = useAppStore((state) => state.completeWorkspaceSetup);
  const toast = useAppStore((state) => state.toast);

  const open = Boolean(runtime?.needsWorkspaceSetup);
  const defaultPath = runtime?.defaultWorkspacePath || runtime?.workspacePath || '';

  const [value, setValue] = useState(defaultPath);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setValue(defaultPath);
    setError(null);
    setBusy(false);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, defaultPath]);

  if (!open) return null;

  const trimmed = value.trim();
  const isDefault =
    trimmed.length > 0 &&
    normalizeWorkspaceForDisplay(trimmed).toLowerCase() ===
      normalizeWorkspaceForDisplay(defaultPath).toLowerCase();

  const browse = async () => {
    if (browsing || busy) return;
    setBrowsing(true);
    try {
      const picked = await pickWorkspaceFolder();
      if (picked) {
        setValue(picked);
        setError(null);
      } else if (!('__TAURI_INTERNALS__' in window)) {
        toast('Folder browsing is available in the desktop app. Type a path below instead.', 'info');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
    } finally {
      setBrowsing(false);
    }
  };

  const choose = async (path: string) => {
    if (busy) return;
    if (!path.trim()) {
      setError('Enter a workspace folder path');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await completeWorkspaceSetup(path);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => undefined}
      eyebrow="Welcome to bashmanager"
      title="Choose your workspace"
      description="Pick the folder where bashmanager keeps and runs your scripts. You can switch folders later from Settings."
      widthClass="sm:max-w-[540px]"
      closeOnBackdrop={false}
      showClose={false}
      footer={
        <>
          {!isDefault && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => void choose(defaultPath)}
            >
              Use suggested instead
            </Button>
          )}
          <Button
            type="button"
            disabled={busy || !trimmed}
            onClick={() => void choose(trimmed)}
          >
            {busy ? (
              <Loader2 className="animate-spin" />
            ) : isDefault ? (
              <Sparkles />
            ) : (
              <ArrowRight />
            )}
            {busy ? 'Preparing workspace…' : isDefault ? 'Use suggested workspace' : 'Use this folder'}
          </Button>
        </>
      }
    >
      <div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary/60 text-foreground">
              <Folder size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12.5px] font-medium text-foreground">
                  Suggested workspace
                </span>
                <span className="rounded-full border border-border bg-secondary/60 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                  Recommended
                </span>
              </div>
              <div
                className="selectable mt-1.5 break-all font-mono text-[11.5px] text-foreground/90"
                title={defaultPath}
              >
                {defaultPath || '—'}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                A dedicated folder in your Documents directory. If it is new or empty,
                bashmanager adds a few starter scripts so you can try things right away.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4">
          <label className="field-label" htmlFor="setup-workspace-path">
            Workspace folder
          </label>
          <div className="relative">
            <FolderOpen
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              ref={inputRef}
              id="setup-workspace-path"
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void choose(value);
                }
              }}
              disabled={busy}
              className={INPUT_CLASS}
              placeholder="C:\\Users\\you\\Documents\\bashmanager"
              spellCheck={false}
              autoComplete="off"
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {isDefault ? (
                <span className="inline-flex items-center gap-1.5">
                  <Check size={11} className="text-success" />
                  Using the suggested location
                </span>
              ) : (
                'A custom folder will be used for this workspace.'
              )}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || browsing}
              onClick={() => void browse()}
            >
              {browsing ? <Loader2 className="animate-spin" /> : <FolderOpen />}
              Browse…
            </Button>
          </div>
          <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground/80">
            If the folder doesn't exist yet it will be created. Existing scripts in a chosen
            folder stay untouched.
          </p>
        </div>

        {error && (
          <div
            className={cn(
              'mt-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[11.5px] leading-relaxed text-destructive',
            )}
          >
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
