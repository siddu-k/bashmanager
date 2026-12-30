import type { Dispatch, SetStateAction } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ask } from '@tauri-apps/plugin-dialog';
import type { View } from '../types';
import { pickWorkspaceFolder } from './api';
import { useAppStore } from './store';
import { errorMessage } from './utils';

const APP_NAME = 'bashmanager';

let paletteSetter: Dispatch<SetStateAction<boolean>> | null = null;
let lastAction: { action: string; at: number } | null = null;

const VIEW_ACTIONS: Record<string, View> = {
  'view-scripts': 'scripts',
  'view-queue': 'queue',
  'view-terminal': 'terminal',
  'view-runs': 'runs',
  'view-insights': 'insights',
  'view-settings': 'settings',
  settings: 'settings',
};

function buildWindowTitle(): string {
  const state = useAppStore.getState();
  if (state.detail) {
    const dirty = state.draft !== state.savedContent;
    return `${dirty ? '● ' : ''}${state.detail.meta.name} — ${APP_NAME}`;
  }
  const workspace = state.runtime?.workspacePath.split(/[\\/]/).filter(Boolean).pop();
  return workspace ? `${APP_NAME} — ${workspace}` : APP_NAME;
}

function hasUnsavedChanges(): boolean {
  const state = useAppStore.getState();
  return Boolean(state.detail) && state.draft !== state.savedContent;
}

async function switchWorkspaceFromMenu() {
  const picked = await pickWorkspaceFolder();
  if (!picked) return;

  const state = useAppStore.getState();
  if (hasUnsavedChanges()) {
    const confirmed = await ask(
      `"${state.detail?.meta.name}" has unsaved changes. Switching workspace will discard them.`,
      {
        title: 'Switch workspace?',
        kind: 'warning',
        okLabel: 'Discard & switch',
        cancelLabel: 'Cancel',
      },
    );
    if (!confirmed) return;
  }
  await state.changeWorkspace(picked);
}

/**
 * Maps a webview keydown event to the native menu action id it represents.
 * Used as a fallback on platforms where the native menu accelerator does not
 * see keystrokes that are delivered straight to the WebView (notably WebView2
 * on Windows, which runs its input in a separate process).
 */
export function menuActionForShortcut(event: KeyboardEvent): string | null {
  if (event.key === 'F5') return 'run-script';

  const mod = event.ctrlKey || event.metaKey;
  if (!mod || event.altKey) return null;

  const key = event.key.toLowerCase();
  if (event.shiftKey) {
    return key === 'o' ? 'switch-workspace' : null;
  }

  switch (key) {
    case 'k':
      return 'command-palette';
    case 's':
      return 'save-script';
    case 'enter':
      return 'run-script';
    case 'b':
      return 'toggle-inspector';
    case 'n':
      return 'new-script';
    case 'w':
      return 'close-window';
    case 'q':
      return 'quit';
    case ',':
      return 'settings';
    case '1':
    case '2':
    case '3':
    case '4':
    case '5':
    case '6':
      return `view-${['scripts', 'queue', 'terminal', 'runs', 'insights', 'settings'][Number(key) - 1]}`;
    default:
      return null;
  }
}

export async function runMenuAction(action: string): Promise<void> {
  // A shortcut can arrive both as a webview keydown and as a native menu
  // accelerator event; collapse the duplicate within a short window.
  const now = Date.now();
  if (lastAction && lastAction.action === action && now - lastAction.at < 150) return;
  lastAction = { action, at: now };

  const state = useAppStore.getState();
  const view = VIEW_ACTIONS[action];
  if (view) {
    state.setView(view);
    return;
  }

  switch (action) {
    case 'new-script':
      state.setView('scripts');
      state.openNewScript();
      break;
    case 'save-script':
      state.setView('scripts');
      await state.saveCurrent();
      break;
    case 'run-script':
      state.setView('scripts');
      await state.runCurrent();
      break;
    case 'switch-workspace':
      await switchWorkspaceFromMenu();
      break;
    case 'command-palette':
      paletteSetter?.((open) => !open);
      break;
    case 'toggle-inspector':
      state.toggleInspector();
      break;
    case 'close-window':
      await getCurrentWindow().close();
      break;
    case 'quit': {
      if (hasUnsavedChanges()) {
        const confirmed = await ask(
          `"${state.detail?.meta.name}" has unsaved changes. Quit without saving?`,
          {
            title: 'Unsaved changes',
            kind: 'warning',
            okLabel: 'Quit without saving',
            cancelLabel: 'Keep editing',
          },
        );
        if (!confirmed) return;
      }
      await invoke('quit_app');
      break;
    }
    default:
      break;
  }
}

/**
 * Wires desktop-only behaviour when running inside Tauri: native window title,
 * menu event handling, and unsaved-changes protection on window close.
 * Returns a cleanup function; in a plain browser it is a no-op.
 */
export function installDesktopIntegration(
  setPaletteOpen: Dispatch<SetStateAction<boolean>>,
): () => void {
  if (!('__TAURI_INTERNALS__' in window)) return () => {};

  let disposed = false;
  let unlistenMenu: UnlistenFn | undefined;
  let unlistenClose: UnlistenFn | undefined;
  const win = getCurrentWindow();
  paletteSetter = setPaletteOpen;

  let lastTitle = '';
  const syncTitle = () => {
    const title = buildWindowTitle();
    if (title === lastTitle) return;
    lastTitle = title;
    void win.setTitle(title).catch(() => {});
  };
  syncTitle();
  const unsubscribeTitle = useAppStore.subscribe(syncTitle);

  const setup = async () => {
    try {
      const removeMenuListener = await listen<string>('menu-action', (event) => {
        void runMenuAction(event.payload).catch((error) => {
          useAppStore.getState().toast(errorMessage(error), 'error');
        });
      });
      const removeCloseListener = await win.onCloseRequested(async (event) => {
        if (!hasUnsavedChanges()) return;
        event.preventDefault();
        try {
          const state = useAppStore.getState();
          const confirmed = await ask(
            `"${state.detail?.meta.name}" has unsaved changes. Close without saving?`,
            {
              title: 'Unsaved changes',
              kind: 'warning',
              okLabel: 'Close without saving',
              cancelLabel: 'Keep editing',
            },
          );
          if (confirmed) {
            await win.destroy();
          }
        } catch (error) {
          useAppStore.getState().toast(errorMessage(error), 'error');
        }
      });

      if (disposed) {
        removeMenuListener();
        removeCloseListener();
        return;
      }
      unlistenMenu = removeMenuListener;
      unlistenClose = removeCloseListener;
    } catch (error) {
      useAppStore.getState().toast(errorMessage(error), 'error');
    }
  };

  void setup();

  return () => {
    disposed = true;
    if (paletteSetter === setPaletteOpen) paletteSetter = null;
    unsubscribeTitle();
    unlistenMenu?.();
    unlistenClose?.();
  };
}
