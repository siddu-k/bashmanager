import { Channel, invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import type {
  Analytics,
  Bootstrap,
  CommandRequest,
  ExeQueue,
  RunEvent,
  RunRecord,
  RunRequest,
  ScriptDetail,
  ScriptMeta,
  TerminalEvent,
  TerminalOpenRequest,
  TerminalSessionInfo,
} from '../types';
import { mockApi } from './mock';
import { isTauriEnv } from './utils';

export async function pickWorkspaceFolder(): Promise<string | null> {
  if (!isTauriEnv()) return null;
  const selected = await open({
    directory: true,
    multiple: false,
    title: 'Choose a workspace folder',
  });
  return typeof selected === 'string' ? selected : null;
}

export const api = {
  bootstrap(): Promise<Bootstrap> {
    if (!isTauriEnv()) return Promise.resolve(mockApi.bootstrap());
    return invoke<Bootstrap>('bootstrap');
  },

  refreshScripts(): Promise<ScriptMeta[]> {
    if (!isTauriEnv()) return mockApi.refreshScripts();
    return invoke<ScriptMeta[]>('refresh_scripts');
  },

  listFolders(): Promise<string[]> {
    if (!isTauriEnv()) return mockApi.listFolders();
    return invoke<string[]>('list_folders');
  },

  createFolder(path: string): Promise<string> {
    if (!isTauriEnv()) return mockApi.createFolder(path);
    return invoke<string>('create_folder', { path });
  },

  readScript(path: string, password?: string): Promise<ScriptDetail> {
    if (!isTauriEnv()) return mockApi.readScript(path, password);
    return invoke<ScriptDetail>('read_script', { path, password: password ?? null });
  },

  saveScript(path: string, content: string, password?: string): Promise<ScriptMeta> {
    if (!isTauriEnv()) return mockApi.saveScript(path, content, password);
    return invoke<ScriptMeta>('save_script', {
      path,
      content,
      password: password ?? null,
    });
  },

  createScript(path: string, content?: string): Promise<ScriptDetail> {
    if (!isTauriEnv()) return mockApi.createScript(path, content);
    return invoke<ScriptDetail>('create_script', {
      path,
      content: content ?? null,
    });
  },

  deleteScript(path: string, password?: string): Promise<void> {
    if (!isTauriEnv()) return mockApi.deleteScript(path, password);
    return invoke<void>('delete_script', { path, password: password ?? null });
  },

  renameScript(oldPath: string, newPath: string, password?: string): Promise<ScriptMeta> {
    if (!isTauriEnv()) return mockApi.renameScript(oldPath, newPath, password);
    return invoke<ScriptMeta>('rename_script', {
      oldPath,
      newPath,
      password: password ?? null,
    });
  },

  toggleFavorite(path: string): Promise<boolean> {
    if (!isTauriEnv()) return mockApi.toggleFavorite(path);
    return invoke<boolean>('toggle_favorite', { path });
  },

  setLock(path: string, password: string): Promise<ScriptMeta> {
    if (!isTauriEnv()) return mockApi.setLock(path, password);
    return invoke<ScriptMeta>('set_lock', { path, password });
  },

  removeLock(path: string, password: string): Promise<ScriptMeta> {
    if (!isTauriEnv()) return mockApi.removeLock(path, password);
    return invoke<ScriptMeta>('remove_lock', { path, password });
  },

  saveQueue(queue: ExeQueue): Promise<void> {
    if (!isTauriEnv()) return mockApi.saveQueue(queue);
    return invoke<void>('save_queue', { queue });
  },

  setWorkspace(path: string): Promise<Bootstrap> {
    if (!isTauriEnv()) return mockApi.setWorkspace(path);
    return invoke<Bootstrap>('set_workspace', { path });
  },

  openWorkspaceFolder(): Promise<void> {
    if (!isTauriEnv()) return mockApi.openWorkspaceFolder();
    return invoke<void>('open_workspace_folder');
  },

  runScript(request: RunRequest, onEvent: (event: RunEvent) => void): Promise<RunRecord> {
    if (!isTauriEnv()) return mockApi.runScript(request, onEvent);
    const channel = new Channel<RunEvent>();
    channel.onmessage = onEvent;
    return invoke<RunRecord>('run_script', { request, onEvent: channel });
  },

  runCommand(request: CommandRequest, onEvent: (event: RunEvent) => void): Promise<RunRecord> {
    if (!isTauriEnv()) return mockApi.runCommand(request, onEvent);
    const channel = new Channel<RunEvent>();
    channel.onmessage = onEvent;
    return invoke<RunRecord>('run_command', { request, onEvent: channel });
  },

  writeRunInput(runId: string, data: string): Promise<void> {
    if (!isTauriEnv()) return mockApi.writeRunInput(runId, data);
    return invoke<void>('write_run_input', { runId, data });
  },

  resizeRun(runId: string, cols: number, rows: number): Promise<void> {
    if (!isTauriEnv()) return mockApi.resizeRun(runId, cols, rows);
    return invoke<void>('resize_run', { runId, cols, rows });
  },

  cancelRun(runId: string): Promise<boolean> {
    if (!isTauriEnv()) return mockApi.cancelRun(runId);
    return invoke<boolean>('cancel_run', { runId });
  },

  listRuns(limit = 500): Promise<RunRecord[]> {
    if (!isTauriEnv()) return mockApi.listRuns(limit);
    return invoke<RunRecord[]>('list_runs', { limit });
  },

  clearRuns(): Promise<number> {
    if (!isTauriEnv()) return mockApi.clearRuns();
    return invoke<number>('clear_runs');
  },

  getAnalytics(): Promise<Analytics> {
    if (!isTauriEnv()) return mockApi.getAnalytics();
    return invoke<Analytics>('get_analytics');
  },

  terminalOpen(
    request: TerminalOpenRequest,
    onEvent: (event: TerminalEvent) => void,
  ): Promise<TerminalSessionInfo> {
    if (!isTauriEnv()) return mockApi.terminalOpen(request, onEvent);
    const channel = new Channel<TerminalEvent>();
    channel.onmessage = onEvent;
    return invoke<TerminalSessionInfo>('terminal_open', { request, onEvent: channel });
  },

  terminalWrite(sessionId: string, data: string): Promise<void> {
    if (!isTauriEnv()) return mockApi.terminalWrite(sessionId, data);
    return invoke<void>('terminal_write', { sessionId, data });
  },

  terminalResize(sessionId: string, cols: number, rows: number): Promise<void> {
    if (!isTauriEnv()) return mockApi.terminalResize(sessionId, cols, rows);
    return invoke<void>('terminal_resize', { sessionId, cols, rows });
  },

  terminalClose(sessionId: string): Promise<void> {
    if (!isTauriEnv()) return mockApi.terminalClose(sessionId);
    return invoke<void>('terminal_close', { sessionId });
  },
};
