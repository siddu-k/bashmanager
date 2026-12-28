import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import { useAppStore } from './lib/store';
import { BrandMark, Wordmark } from './components/BrandMark';
import { Rail } from './components/Rail';
import { LibraryPanel } from './components/LibraryPanel';
import { WorkspaceView } from './components/WorkspaceView';
import { TerminalView } from './components/TerminalView';
import { HistoryView } from './components/HistoryView';
import { InsightsView } from './components/InsightsView';
import { SettingsView } from './components/SettingsView';
import { NewScriptDialog } from './components/NewScriptDialog';
import { CommandDialog } from './components/CommandDialog';
import { PasswordPrompt } from './components/PasswordPrompt';
import { LockDialog } from './components/LockDialog';
import { RenameDialog } from './components/RenameDialog';
import { ConfirmDialog } from './components/ConfirmDialog';
import { CommandPalette } from './components/CommandPalette';
import { Toaster } from './components/Toaster';

function BootScreen() {
  return (
    <div className="grid-surface relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-canvas">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(214,242,90,0.09),transparent_50%)]" />
      <div className="animate-rise relative flex flex-col items-center">
        <BrandMark size={60} className="shadow-[0_24px_70px_-22px_rgba(214,242,90,0.55)]" />
        <Wordmark className="mt-4" />
        <div className="mt-7 flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-faint">
          <Loader2 size={12} className="animate-spin-slow text-lime" />
          Loading local workspace
        </div>
      </div>
    </div>
  );
}

function BootError({ message }: { message: string }) {
  return (
    <div className="grid-surface flex h-full w-full items-center justify-center bg-canvas p-8">
      <div className="w-full max-w-[460px] rounded-2xl border border-line-strong bg-panel p-6 shadow-float">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-coral/25 bg-coral/[0.08] text-coral">
            <AlertTriangle size={16} />
          </span>
          <div>
            <h1 className="text-[16px] font-semibold tracking-[-0.02em] text-ivory">
              bashmanager could not start
            </h1>
            <p className="text-[11.5px] text-faint">The local workspace failed to initialize.</p>
          </div>
        </div>
        <pre className="selectable mt-4 max-h-[180px] overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-[#070b09] p-3 font-mono text-[11px] leading-relaxed text-[#ffb3a3]">
          {message}
        </pre>
        <button
          type="button"
          className="btn btn-primary mt-4 w-full"
          onClick={() => window.location.reload()}
        >
          <RotateCcw size={14} />
          Reload bashmanager
        </button>
      </div>
    </div>
  );
}

export default function App() {
  const ready = useAppStore((state) => state.ready);
  const bootError = useAppStore((state) => state.bootError);
  const view = useAppStore((state) => state.view);
  const init = useAppStore((state) => state.init);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && key === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }

      if (paletteOpen) return;

      const state = useAppStore.getState();
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const inField =
        tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
      const dialogOpen = Boolean(
        state.passwordPrompt ||
          state.lockDialog ||
          state.renameDialog ||
          state.confirmDialog ||
          state.newScriptOpen ||
          state.commandDialogOpen ||
          document.querySelector('.modal-backdrop'),
      );
      if (dialogOpen) return;

      if (mod && key === 's') {
        event.preventDefault();
        if (state.view !== 'scripts') state.setView('scripts');
        void state.saveCurrent();
        return;
      }

      if (mod && event.key === 'Enter') {
        event.preventDefault();
        if (state.view !== 'scripts') state.setView('scripts');
        void state.runCurrent();
        return;
      }

      if (mod && key === 'b') {
        event.preventDefault();
        state.toggleInspector();
        return;
      }

      if (mod && ['1', '2', '3', '4', '5'].includes(key)) {
        event.preventDefault();
        const views = ['scripts', 'terminal', 'runs', 'insights', 'settings'] as const;
        state.setView(views[Number(key) - 1]);
        return;
      }

      if (!mod && !event.altKey && !inField) {
        if (key === 'n' && state.view === 'scripts') {
          event.preventDefault();
          state.openNewScript();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paletteOpen]);

  if (bootError) return <BootError message={bootError} />;
  if (!ready) return <BootScreen />;

  return (
    <div className="flex h-full w-full overflow-hidden bg-canvas text-ivory">
      <Rail onOpenPalette={() => setPaletteOpen(true)} />

      <main className="flex min-h-0 min-w-0 flex-1">
        {view === 'scripts' && (
          <>
            <LibraryPanel />
            <WorkspaceView />
          </>
        )}
        {view === 'terminal' && <TerminalView />}
        {view === 'runs' && <HistoryView />}
        {view === 'insights' && <InsightsView />}
        {view === 'settings' && <SettingsView />}
      </main>

      <NewScriptDialog />
      <CommandDialog />
      <PasswordPrompt />
      <LockDialog />
      <RenameDialog />
      <ConfirmDialog />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <Toaster />
    </div>
  );
}
