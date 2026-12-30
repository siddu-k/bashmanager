import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import { installDesktopIntegration, menuActionForShortcut, runMenuAction } from './lib/desktop';
import { useAppStore } from './lib/store';
import { errorMessage, isTauriEnv } from './lib/utils';
import { BrandMark, Wordmark } from './components/BrandMark';
import { Rail } from './components/Rail';
import { LibraryPanel } from './components/LibraryPanel';
import { WorkspaceView } from './components/WorkspaceView';
import { QueueView } from './components/QueueView';
import { TerminalView } from './components/TerminalView';
import { HistoryView } from './components/HistoryView';
import { InsightsView } from './components/InsightsView';
import { SettingsView } from './components/SettingsView';
import { WorkspaceSetupDialog } from './components/WorkspaceSetupDialog';
import { NewScriptDialog } from './components/NewScriptDialog';
import { NewFolderDialog } from './components/NewFolderDialog';
import { CommandDialog } from './components/CommandDialog';
import { PasswordPrompt } from './components/PasswordPrompt';
import { LockDialog } from './components/LockDialog';
import { RenameDialog } from './components/RenameDialog';
import { ConfirmDialog } from './components/ConfirmDialog';
import { CommandPalette } from './components/CommandPalette';
import { Toaster } from './components/Toaster';

function BootScreen() {
  return (
    <div className="grid-surface relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.06),transparent_55%)]" />
      <div className="animate-rise relative flex flex-col items-center">
        <BrandMark size={60} className="shadow-lg" />
        <Wordmark className="mt-4" />
        <div className="mt-7 flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-muted-foreground">
          <Loader2 size={12} className="animate-spin" />
          Loading local workspace
        </div>
      </div>
    </div>
  );
}

function BootError({ message }: { message: string }) {
  return (
    <div className="grid-surface flex h-full w-full items-center justify-center bg-background p-8">
      <div className="w-full max-w-[460px] rounded-xl border border-border bg-card p-6 text-card-foreground shadow-lg">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-destructive/25 bg-destructive/10 text-destructive">
            <AlertTriangle size={16} />
          </span>
          <div>
            <h1 className="text-[16px] font-semibold tracking-[-0.02em] text-foreground">
              bashmanager could not start
            </h1>
            <p className="text-[11.5px] text-muted-foreground">The local workspace failed to initialize.</p>
          </div>
        </div>
        <pre className="selectable mt-4 max-h-[180px] overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-destructive/20 bg-destructive/5 p-3 font-mono text-[11px] leading-relaxed text-destructive">
          {message}
        </pre>
        <Button className="mt-4 w-full" onClick={() => window.location.reload()}>
          <RotateCcw />
          Reload bashmanager
        </Button>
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

  useEffect(() => installDesktopIntegration(setPaletteOpen), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const tauri = isTauriEnv();
      const tauriAction = tauri ? menuActionForShortcut(event) : null;
      const runAction = (action: string) => {
        event.preventDefault();
        void runMenuAction(action).catch((error) => {
          useAppStore.getState().toast(errorMessage(error), 'error');
        });
      };

      // Native menu accelerators are the primary path, but WebView2 on Windows
      // delivers keystrokes in a separate process where the native accelerator
      // table never sees them. Run the same menu actions from the webview
      // fallback; runMenuAction deduplicates if both paths fire.
      if (mod && key === 'k') {
        if (tauri) runAction('command-palette');
        else {
          event.preventDefault();
          setPaletteOpen((open) => !open);
        }
        return;
      }

      // Window and application commands stay available over in-app overlays.
      if (tauriAction === 'close-window' || tauriAction === 'quit') {
        runAction(tauriAction);
        return;
      }

      if (paletteOpen) return;

      const state = useAppStore.getState();
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const inField =
        tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
      const dialogOpen = Boolean(
        state.runtime?.needsWorkspaceSetup ||
          state.passwordPrompt ||
          state.lockDialog ||
          state.renameDialog ||
          state.confirmDialog ||
          state.newScriptOpen ||
          state.newFolderOpen ||
          state.commandDialogOpen ||
          document.querySelector('[role="dialog"]'),
      );
      if (dialogOpen) return;

      if (tauriAction) {
        runAction(tauriAction);
        return;
      }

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

      if (mod && ['1', '2', '3', '4', '5', '6'].includes(key)) {
        event.preventDefault();
        const views = ['scripts', 'queue', 'terminal', 'runs', 'insights', 'settings'] as const;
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
    <TooltipProvider delayDuration={250}>
      <div className="flex h-full w-full overflow-hidden bg-background text-foreground">
        <Rail onOpenPalette={() => setPaletteOpen(true)} />

        <main className="flex min-h-0 min-w-0 flex-1">
          {view === 'scripts' && (
            <>
              <LibraryPanel />
              <WorkspaceView />
            </>
          )}
          {view === 'queue' && <QueueView />}
          {view === 'terminal' && <TerminalView />}
          {view === 'runs' && <HistoryView />}
          {view === 'insights' && <InsightsView />}
          {view === 'settings' && <SettingsView />}
        </main>

        <WorkspaceSetupDialog />
        <NewScriptDialog />
        <NewFolderDialog />
        <CommandDialog />
        <PasswordPrompt />
        <LockDialog />
        <RenameDialog />
        <ConfirmDialog />
        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        <Toaster />
      </div>
    </TooltipProvider>
  );
}
