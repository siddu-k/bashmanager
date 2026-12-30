import { create } from 'zustand';
import { api } from './api';
import {
  errorMessage,
  formatDuration,
  isLockedError,
  parseArgs,
  randomId,
  stripAnsi,
} from './utils';
import {
  captureVariablePosition,
  createEmptyQueue,
  defaultStepPosition,
  defaultVariablePosition,
  isValidVariableKey,
  MAX_QUEUE_STEPS,
  MAX_QUEUE_VARIABLES,
  MAX_VARIABLE_VALUE_CHARS,
  nextVariableKey,
  normalizeQueue,
  renamePlaceholderKey,
  resolveStepArgs,
  validateQueueForRun,
} from './queue';
import type {
  Analytics,
  Bootstrap,
  ConfirmDialogState,
  ExeQueue,
  PasswordPrompt,
  QueueRunStatus,
  QueueStep,
  QueueStepRuntime,
  QueueVariable,
  RunRecord,
  RuntimeInfo,
  ScriptDetail,
  ScriptMeta,
  Toast,
  ToastTone,
  View,
} from '../types';

interface LockDialogState {
  path: string;
  error?: string;
  busy?: boolean;
}

interface RenameDialogState {
  path: string;
  value: string;
  error?: string;
  busy?: boolean;
}

interface ActiveRun {
  runId: string;
  path: string;
  startedAt: number;
}

export interface ActiveQueueRun {
  stepId: string | null;
  runId: string | null;
  startedAt: number;
  index: number;
  total: number;
  cancelling?: boolean;
}

export const DEFAULT_PANEL_SIZES = {
  libraryWidth: 296,
  inspectorWidth: 272,
  consoleHeight: 236,
} as const;

const PANEL_LIMITS = {
  libraryWidth: { min: 220, max: 460 },
  inspectorWidth: { min: 220, max: 440 },
  consoleHeight: { min: 150, max: 540 },
} as const;

interface Preferences {
  editorFontSize: number;
  wordWrap: boolean;
  inspectorOpen: boolean;
  libraryWidth: number;
  inspectorWidth: number;
  consoleHeight: number;
}

function clampPanelSize(
  value: unknown,
  fallback: number,
  limits: { min: number; max: number },
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(Math.min(limits.max, Math.max(limits.min, value)));
}

function loadPreferences(): Preferences {
  const defaults: Preferences = {
    editorFontSize: 13,
    wordWrap: false,
    inspectorOpen: true,
    libraryWidth: DEFAULT_PANEL_SIZES.libraryWidth,
    inspectorWidth: DEFAULT_PANEL_SIZES.inspectorWidth,
    consoleHeight: DEFAULT_PANEL_SIZES.consoleHeight,
  };
  try {
    const raw = localStorage.getItem('bashmanager.prefs.v1');
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    return {
      editorFontSize:
        typeof parsed.editorFontSize === 'number' && parsed.editorFontSize >= 11 && parsed.editorFontSize <= 22
          ? parsed.editorFontSize
          : defaults.editorFontSize,
      wordWrap: typeof parsed.wordWrap === 'boolean' ? parsed.wordWrap : defaults.wordWrap,
      inspectorOpen:
        typeof parsed.inspectorOpen === 'boolean' ? parsed.inspectorOpen : defaults.inspectorOpen,
      libraryWidth: clampPanelSize(
        parsed.libraryWidth,
        defaults.libraryWidth,
        PANEL_LIMITS.libraryWidth,
      ),
      inspectorWidth: clampPanelSize(
        parsed.inspectorWidth,
        defaults.inspectorWidth,
        PANEL_LIMITS.inspectorWidth,
      ),
      consoleHeight: clampPanelSize(
        parsed.consoleHeight,
        defaults.consoleHeight,
        PANEL_LIMITS.consoleHeight,
      ),
    };
  } catch {
    return defaults;
  }
}

function persistPreferences(prefs: Preferences) {
  try {
    localStorage.setItem('bashmanager.prefs.v1', JSON.stringify(prefs));
  } catch {
    // Preferences are best-effort when browser storage is unavailable.
  }
}

function savePreferencesFromState(state: AppStore) {
  persistPreferences({
    editorFontSize: state.editorFontSize,
    wordWrap: state.wordWrap,
    inspectorOpen: state.inspectorOpen,
    libraryWidth: state.libraryWidth,
    inspectorWidth: state.inspectorWidth,
    consoleHeight: state.consoleHeight,
  });
}

function openedScriptState(
  detail: ScriptDetail,
  runs: RunRecord[],
  sessionPasswords: Record<string, string>,
): Partial<AppStore> {
  const latestRun =
    runs.find((run) => run.kind === 'script' && run.target === detail.meta.path) ?? null;
  return {
    selectedPath: detail.meta.path,
    detail,
    draft: detail.content,
    savedContent: detail.content,
    loadingScript: false,
    sessionPasswords,
    runArgs: '',
    runOutput: latestRun?.output ?? '',
    runResult: latestRun,
    runError: null,
    activeRun: null,
    passwordPrompt: null,
  };
}

const clearedScriptState: Partial<AppStore> = {
  selectedPath: null,
  detail: null,
  draft: '',
  savedContent: '',
  loadingScript: false,
  runArgs: '',
  runOutput: '',
  runResult: null,
  runError: null,
  activeRun: null,
};

let bootStarted = false;
let toastSeq = 0;
let queueSaveTimer: number | null = null;
let queueSaveErrorShown = false;
let queueRunSeq = 0;
let queueCancelRequested = false;
let queueActiveStepRunId: string | null = null;

function scheduleQueueSave(queue: ExeQueue) {
  if (queueSaveTimer !== null) window.clearTimeout(queueSaveTimer);
  queueSaveTimer = window.setTimeout(() => {
    queueSaveTimer = null;
    void api
      .saveQueue(queue)
      .then(() => {
        queueSaveErrorShown = false;
      })
      .catch((error) => {
        if (queueSaveErrorShown) return;
        queueSaveErrorShown = true;
        useAppStore.getState().toast(`Could not save Exe Queue: ${errorMessage(error)}`, 'error');
      });
  }, 280);
}

function stopQueueRuntime() {
  queueRunSeq += 1;
  queueCancelRequested = true;
  if (queueActiveStepRunId) {
    const runId = queueActiveStepRunId;
    queueActiveStepRunId = null;
    void api.cancelRun(runId).catch(() => {});
  }
}

function clearedQueueRuntime(): Partial<AppStore> {
  return {
    queueRunning: null,
    queueStepRuns: {},
    queueOutput: '',
    queueStatus: 'idle',
  };
}

function rewriteQueueScriptPath(oldPath: string, newPath: string) {
  const state = useAppStore.getState();
  if (!state.queue.steps.some((step) => step.scriptPath === oldPath)) return;
  const queue: ExeQueue = {
    ...state.queue,
    steps: state.queue.steps.map((step) =>
      step.scriptPath === oldPath ? { ...step, scriptPath: newPath } : step,
    ),
  };
  useAppStore.setState({ queue });
  scheduleQueueSave(queue);
}

function removeQueueStepsForPath(path: string) {
  const state = useAppStore.getState();
  if (!state.queue.steps.some((step) => step.scriptPath === path)) return;
  const queue: ExeQueue = {
    ...state.queue,
    steps: state.queue.steps.filter((step) => step.scriptPath !== path),
  };
  useAppStore.setState({ queue });
  scheduleQueueSave(queue);
}

export interface AppStore {
  ready: boolean;
  bootError: string | null;
  runtime: RuntimeInfo | null;
  scripts: ScriptMeta[];
  folders: string[];
  runs: RunRecord[];
  analytics: Analytics | null;
  view: View;

  search: string;
  categoryFilter: string;
  selectedPath: string | null;
  detail: ScriptDetail | null;
  draft: string;
  savedContent: string;
  loadingScript: boolean;
  sessionPasswords: Record<string, string>;

  runArgs: string;
  consoleOpen: boolean;
  activeRun: ActiveRun | null;
  runOutput: string;
  runResult: RunRecord | null;
  runError: string | null;

  queue: ExeQueue;
  queueRunning: ActiveQueueRun | null;
  queueStepRuns: Record<string, QueueStepRuntime>;
  queueOutput: string;
  queueStatus: QueueRunStatus;

  editorFontSize: number;
  wordWrap: boolean;
  inspectorOpen: boolean;
  libraryWidth: number;
  inspectorWidth: number;
  consoleHeight: number;

  toasts: Toast[];
  passwordPrompt: PasswordPrompt | null;
  lockDialog: LockDialogState | null;
  renameDialog: RenameDialogState | null;
  confirmDialog: ConfirmDialogState | null;
  newScriptOpen: boolean;
  newScriptInitialPath: string;
  newFolderOpen: boolean;
  commandDialogOpen: boolean;

  init: () => Promise<void>;
  setView: (view: View) => void;
  setSearch: (search: string) => void;
  setCategoryFilter: (filter: string) => void;
  toast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: number) => void;

  loadScript: (path: string) => Promise<void>;
  selectScript: (path: string, force?: boolean) => Promise<void>;
  setDraft: (draft: string) => void;
  saveCurrent: () => Promise<void>;
  setRunArgs: (runArgs: string) => void;
  toggleConsole: (open?: boolean) => void;
  runCurrent: () => Promise<void>;
  executeScript: (path: string, args: string[], password?: string) => Promise<void>;
  cancelCurrentRun: () => Promise<void>;

  addQueueStep: (scriptPath: string, position?: { x: number; y: number }) => void;
  removeQueueStep: (id: string) => void;
  updateQueueStep: (
    id: string,
    patch: Partial<Pick<QueueStep, 'argsTemplate' | 'captureKey' | 'scriptPath'>>,
  ) => void;
  moveQueueStep: (id: string, x: number, y: number) => void;
  reorderQueueStep: (id: string, direction: 'up' | 'down') => void;
  addQueueVariable: (position?: { x: number; y: number }) => void;
  renameQueueVariable: (id: string, key: string) => string | null;
  setQueueVariableValue: (id: string, value: string) => void;
  moveQueueVariable: (id: string, x: number, y: number) => void;
  removeQueueVariable: (id: string) => void;
  arrangeQueue: () => void;
  setQueueStopOnError: (value: boolean) => void;
  requestClearQueue: () => void;
  clearQueueOutput: () => void;
  runQueue: () => Promise<void>;
  cancelQueueRun: () => Promise<void>;

  refreshScripts: () => Promise<void>;
  refreshHistory: () => Promise<void>;
  toggleFavorite: (path: string) => Promise<void>;
  requestDelete: (path: string) => void;
  requestClearRuns: () => void;
  confirmDialogAction: () => Promise<void>;
  closeConfirm: () => void;

  openNewScript: (folder?: string) => void;
  closeNewScript: () => void;
  createScript: (path: string, content?: string) => Promise<void>;
  openNewFolder: () => void;
  closeNewFolder: () => void;
  createFolder: (path: string) => Promise<void>;
  openCommandDialog: () => void;
  closeCommandDialog: () => void;

  openRenameDialog: (path: string) => void;
  closeRenameDialog: () => void;
  submitRenameDialog: (newPath: string) => Promise<void>;
  openLockDialog: (path: string) => void;
  closeLockDialog: () => void;
  submitLockDialog: (password: string, confirm: string) => Promise<void>;
  requestRemoveLock: (path: string) => void;
  submitPassword: (password: string) => Promise<void>;
  closePasswordPrompt: () => void;

  changeWorkspace: (path: string) => Promise<void>;
  completeWorkspaceSetup: (path: string) => Promise<void>;
  setFontSize: (size: number) => void;
  toggleWordWrap: () => void;
  toggleInspector: () => void;
  setLibraryWidth: (width: number) => void;
  setInspectorWidth: (width: number) => void;
  setConsoleHeight: (height: number) => void;
}

const prefs = loadPreferences();

export const useAppStore = create<AppStore>((set, get) => ({
  ready: false,
  bootError: null,
  runtime: null,
  scripts: [],
  folders: [],
  runs: [],
  analytics: null,
  view: 'scripts',

  search: '',
  categoryFilter: 'all',
  selectedPath: null,
  detail: null,
  draft: '',
  savedContent: '',
  loadingScript: false,
  sessionPasswords: {},

  runArgs: '',
  consoleOpen: true,
  activeRun: null,
  runOutput: '',
  runResult: null,
  runError: null,

  queue: createEmptyQueue(),
  queueRunning: null,
  queueStepRuns: {},
  queueOutput: '',
  queueStatus: 'idle',

  editorFontSize: prefs.editorFontSize,
  wordWrap: prefs.wordWrap,
  inspectorOpen: prefs.inspectorOpen,
  libraryWidth: prefs.libraryWidth,
  inspectorWidth: prefs.inspectorWidth,
  consoleHeight: prefs.consoleHeight,

  toasts: [],
  passwordPrompt: null,
  lockDialog: null,
  renameDialog: null,
  confirmDialog: null,
  newScriptOpen: false,
  newScriptInitialPath: '',
  newFolderOpen: false,
  commandDialogOpen: false,

  async init() {
    if (bootStarted) return;
    bootStarted = true;
    try {
      const boot = await api.bootstrap();
      set({
        runtime: boot.runtime,
        scripts: boot.scripts,
        folders: boot.folders ?? [],
        runs: boot.runs,
        analytics: boot.analytics,
        queue: normalizeQueue(boot.queue),
        ready: true,
      });
      const first =
        boot.scripts.find((s) => s.isFavorite && !s.isLocked) ??
        boot.scripts.find((s) => !s.isLocked);
      if (first) {
        await get().loadScript(first.path);
      }
    } catch (error) {
      set({ bootError: errorMessage(error), ready: true });
    }
  },

  setView(view) {
    set({ view });
    if (view === 'runs' || view === 'insights') {
      void get().refreshHistory();
    }
  },

  setSearch(search) {
    set({ search });
  },

  setCategoryFilter(categoryFilter) {
    set({ categoryFilter });
  },

  toast(message, tone = 'info') {
    const id = ++toastSeq;
    set((state) => ({ toasts: [...state.toasts.slice(-3), { id, message, tone }] }));
    window.setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, 3800);
  },

  dismissToast(id) {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },

  async loadScript(path) {
    const state = get();
    const meta = state.scripts.find((s) => s.path === path);
    if (!meta) {
      state.toast(`Script not found: ${path}`, 'error');
      return;
    }
    const cached = state.sessionPasswords[path];
    if (meta.isLocked && !cached) {
      set({ loadingScript: false, passwordPrompt: { mode: 'open', path } });
      return;
    }
    set({ loadingScript: true });
    try {
      const detail = await api.readScript(path, cached);
      set(openedScriptState(detail, get().runs, get().sessionPasswords));
    } catch (error) {
      set({ loadingScript: false });
      if (isLockedError(error)) {
        const nextPasswords = { ...get().sessionPasswords };
        delete nextPasswords[path];
        set({ sessionPasswords: nextPasswords, passwordPrompt: { mode: 'open', path } });
      } else {
        get().toast(errorMessage(error), 'error');
      }
    }
  },

  async selectScript(path, force = false) {
    const state = get();
    if (state.selectedPath === path && state.detail) return;
    const dirty = Boolean(state.detail) && state.draft !== state.savedContent;
    if (dirty && !force) {
      set({
        confirmDialog: {
          kind: 'discard-switch',
          path,
          title: 'Discard unsaved changes?',
          message: `${state.selectedPath} has unsaved edits. Switching scripts will discard them.`,
          confirmLabel: 'Discard & switch',
          danger: true,
        },
      });
      return;
    }
    set({ confirmDialog: null });
    await get().loadScript(path);
  },

  setDraft(draft) {
    set({ draft });
  },

  async saveCurrent() {
    const state = get();
    if (!state.detail || !state.selectedPath) return;
    const path = state.detail.meta.path;
    const content = state.draft;
    if (content === state.savedContent) return;
    try {
      const meta = await api.saveScript(path, content, state.sessionPasswords[path]);
      set((current) => ({
        savedContent: content,
        detail:
          current.detail && current.detail.meta.path === path
            ? { ...current.detail, meta, content }
            : current.detail,
        scripts: current.scripts.map((s) => (s.path === path ? meta : s)),
      }));
      get().toast('Script saved', 'success');
    } catch (error) {
      if (isLockedError(error)) {
        set({ passwordPrompt: { mode: 'open', path, error: errorMessage(error) } });
      } else {
        get().toast(errorMessage(error), 'error');
      }
    }
  },

  setRunArgs(runArgs) {
    set({ runArgs });
  },

  toggleConsole(open) {
    set((state) => ({ consoleOpen: open ?? !state.consoleOpen }));
  },

  async runCurrent() {
    const state = get();
    if (!state.detail || !state.selectedPath) return;
    if (state.activeRun) return;
    const path = state.detail.meta.path;
    const args = parseArgs(state.runArgs);
    const cached = state.sessionPasswords[path];
    if (state.detail.meta.isLocked && !cached) {
      set({ passwordPrompt: { mode: 'run', path } });
      return;
    }
    await get().executeScript(path, args, cached);
  },

  async executeScript(path, args, password) {
    const runId = randomId();
    let buffer = '';
    let flushTimer: number | null = null;

    const flush = () => {
      if (!buffer) return;
      const chunk = buffer;
      buffer = '';
      set((state) => ({ runOutput: state.runOutput + chunk }));
    };
    const scheduleFlush = () => {
      if (flushTimer !== null) return;
      flushTimer = window.setTimeout(() => {
        flushTimer = null;
        flush();
      }, 40);
    };

    set({
      activeRun: { runId, path, startedAt: Date.now() },
      runResult: null,
      runOutput: '',
      runError: null,
      consoleOpen: true,
    });

    try {
      const record = await api.runScript(
        { runId, path, args, password, interactive: true },
        (event) => {
          if (event.kind === 'output' && event.runId === runId) {
            buffer += event.text;
            scheduleFlush();
          } else if (event.kind === 'finished' && event.runId === runId) {
            flush();
          }
        },
      );
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
      flush();
      set((state) => ({
        activeRun: state.activeRun?.runId === runId ? null : state.activeRun,
        runResult: record,
        runOutput: record.output || state.runOutput,
        runError: null,
        consoleOpen: true,
      }));
      void get().refreshHistory();
    } catch (error) {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
      flush();
      const message = errorMessage(error);
      set((state) => ({
        activeRun: state.activeRun?.runId === runId ? null : state.activeRun,
        runError: message,
        consoleOpen: true,
      }));
      if (isLockedError(error)) {
        const nextPasswords = { ...get().sessionPasswords };
        delete nextPasswords[path];
        set({
          sessionPasswords: nextPasswords,
          passwordPrompt: { mode: 'run', path },
        });
      } else {
        get().toast(message, 'error');
      }
    }
  },

  async cancelCurrentRun() {
    const active = get().activeRun;
    if (!active) return;
    try {
      await api.cancelRun(active.runId);
      get().toast('Stopping process…', 'info');
    } catch (error) {
      get().toast(errorMessage(error), 'error');
    }
  },

  addQueueStep(scriptPath, position) {
    const state = get();
    if (state.queueRunning) return;
    if (!state.scripts.some((script) => script.path === scriptPath)) {
      state.toast(`Script not found: ${scriptPath}`, 'error');
      return;
    }
    if (state.queue.steps.length >= MAX_QUEUE_STEPS) {
      state.toast(`An Exe Queue can contain at most ${MAX_QUEUE_STEPS} steps`, 'error');
      return;
    }
    const spot = position ?? defaultStepPosition(state.queue.steps.length);
    const step: QueueStep = {
      id: `step-${randomId()}`,
      scriptPath,
      argsTemplate: '',
      captureKey: '',
      x: Math.max(0, Math.round(spot.x)),
      y: Math.max(0, Math.round(spot.y)),
    };
    const queue: ExeQueue = { ...state.queue, steps: [...state.queue.steps, step] };
    set({ queue });
    scheduleQueueSave(queue);
  },

  removeQueueStep(id) {
    if (get().queueRunning) return;
    const state = get();
    if (!state.queue.steps.some((step) => step.id === id)) return;
    const queue: ExeQueue = {
      ...state.queue,
      steps: state.queue.steps.filter((step) => step.id !== id),
    };
    set({ queue });
    scheduleQueueSave(queue);
  },

  updateQueueStep(id, patch) {
    const state = get();
    if (state.queueRunning) return;
    if (!state.queue.steps.some((step) => step.id === id)) return;
    let queue: ExeQueue = {
      ...state.queue,
      steps: state.queue.steps.map((step) => (step.id === id ? { ...step, ...patch } : step)),
    };
    if (patch.captureKey !== undefined) {
      const capture = patch.captureKey.trim();
      if (
        isValidVariableKey(capture) &&
        !queue.variables.some((variable) => variable.key === capture) &&
        queue.variables.length < MAX_QUEUE_VARIABLES
      ) {
        const step = queue.steps.find((entry) => entry.id === id);
        const spot = step ? captureVariablePosition(step) : defaultVariablePosition(queue.variables.length);
        const variable: QueueVariable = {
          id: `var-${randomId()}`,
          key: capture,
          value: '',
          x: Math.max(0, Math.round(spot.x)),
          y: Math.max(0, Math.round(spot.y)),
        };
        queue = { ...queue, variables: [...queue.variables, variable] };
      }
    }
    set({ queue });
    scheduleQueueSave(queue);
  },

  moveQueueStep(id, x, y) {
    if (get().queueRunning) return;
    const state = get();
    const queue: ExeQueue = {
      ...state.queue,
      steps: state.queue.steps.map((step) =>
        step.id === id
          ? { ...step, x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) }
          : step,
      ),
    };
    set({ queue });
    scheduleQueueSave(queue);
  },

  reorderQueueStep(id, direction) {
    if (get().queueRunning) return;
    const state = get();
    const steps = [...state.queue.steps];
    const index = steps.findIndex((step) => step.id === id);
    if (index === -1) return;
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= steps.length) return;
    const current = steps[index];
    const neighbor = steps[target];
    steps[index] = { ...neighbor, x: current.x, y: current.y };
    steps[target] = { ...current, x: neighbor.x, y: neighbor.y };
    const queue: ExeQueue = { ...state.queue, steps };
    set({ queue });
    scheduleQueueSave(queue);
  },

  addQueueVariable(position) {
    const state = get();
    if (state.queueRunning) return;
    if (state.queue.variables.length >= MAX_QUEUE_VARIABLES) {
      state.toast(`An Exe Queue can share at most ${MAX_QUEUE_VARIABLES} variables`, 'error');
      return;
    }
    const spot = position ?? defaultVariablePosition(state.queue.variables.length);
    const variable: QueueVariable = {
      id: `var-${randomId()}`,
      key: nextVariableKey(state.queue.variables),
      value: '',
      x: Math.max(0, Math.round(spot.x)),
      y: Math.max(0, Math.round(spot.y)),
    };
    const queue: ExeQueue = { ...state.queue, variables: [...state.queue.variables, variable] };
    set({ queue });
    scheduleQueueSave(queue);
  },

  renameQueueVariable(id, rawKey) {
    const state = get();
    if (state.queueRunning) return 'Stop the Exe Queue before renaming variables.';
    const variable = state.queue.variables.find((entry) => entry.id === id);
    if (!variable) return 'Variable not found.';
    const key = rawKey.trim();
    if (key === variable.key) return null;
    if (!isValidVariableKey(key)) {
      return 'Use letters, numbers, and underscores, starting with a letter or underscore (max 64 characters).';
    }
    if (state.queue.variables.some((entry) => entry.id !== id && entry.key === key)) {
      return `A variable named "${key}" already exists.`;
    }
    const oldKey = variable.key;
    const queue: ExeQueue = {
      ...state.queue,
      variables: state.queue.variables.map((entry) =>
        entry.id === id ? { ...entry, key } : entry,
      ),
      steps: state.queue.steps.map((step) => ({
        ...step,
        argsTemplate: renamePlaceholderKey(step.argsTemplate, oldKey, key),
        captureKey: step.captureKey === oldKey ? key : step.captureKey,
      })),
    };
    set({ queue });
    scheduleQueueSave(queue);
    return null;
  },

  setQueueVariableValue(id, value) {
    if (get().queueRunning) return;
    const state = get();
    const nextValue = value.slice(0, MAX_VARIABLE_VALUE_CHARS);
    const queue: ExeQueue = {
      ...state.queue,
      variables: state.queue.variables.map((variable) =>
        variable.id === id ? { ...variable, value: nextValue } : variable,
      ),
    };
    set({ queue });
    scheduleQueueSave(queue);
  },

  moveQueueVariable(id, x, y) {
    if (get().queueRunning) return;
    const state = get();
    const queue: ExeQueue = {
      ...state.queue,
      variables: state.queue.variables.map((variable) =>
        variable.id === id
          ? { ...variable, x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) }
          : variable,
      ),
    };
    set({ queue });
    scheduleQueueSave(queue);
  },

  removeQueueVariable(id) {
    if (get().queueRunning) return;
    const state = get();
    const variable = state.queue.variables.find((entry) => entry.id === id);
    if (!variable) return;
    const queue: ExeQueue = {
      ...state.queue,
      variables: state.queue.variables.filter((entry) => entry.id !== id),
      steps: state.queue.steps.map((step) =>
        step.captureKey === variable.key ? { ...step, captureKey: '' } : step,
      ),
    };
    set({ queue });
    scheduleQueueSave(queue);
  },

  arrangeQueue() {
    if (get().queueRunning) return;
    const state = get();
    const queue: ExeQueue = {
      ...state.queue,
      steps: state.queue.steps.map((step, index) => ({
        ...step,
        ...defaultStepPosition(index),
      })),
      variables: state.queue.variables.map((variable, index) => ({
        ...variable,
        ...defaultVariablePosition(index),
      })),
    };
    set({ queue });
    scheduleQueueSave(queue);
  },

  setQueueStopOnError(value) {
    if (get().queueRunning) return;
    const queue: ExeQueue = { ...get().queue, stopOnError: value };
    set({ queue });
    scheduleQueueSave(queue);
  },

  requestClearQueue() {
    const state = get();
    if (state.queueRunning) {
      state.toast('Stop the Exe Queue before clearing it', 'info');
      return;
    }
    if (state.queue.steps.length === 0 && state.queue.variables.length === 0) {
      state.toast('Exe Queue is already empty', 'info');
      return;
    }
    const stepCount = state.queue.steps.length;
    const variableCount = state.queue.variables.length;
    set({
      confirmDialog: {
        kind: 'clear-queue',
        title: 'Clear Exe Queue?',
        message: `This removes ${stepCount} queued script${stepCount === 1 ? '' : 's'} and ${variableCount} shared variable${variableCount === 1 ? '' : 's'}. Script files themselves are not affected.`,
        confirmLabel: 'Clear queue',
        danger: true,
      },
    });
  },

  clearQueueOutput() {
    set({ queueOutput: '' });
  },

  async runQueue() {
    const state = get();
    if (state.queueRunning) return;
    const queue = state.queue;
    const problem = validateQueueForRun(queue, state.scripts);
    if (problem) {
      state.toast(problem, 'error');
      return;
    }
    const lockedStep = queue.steps.find((step) => {
      const meta = state.scripts.find((script) => script.path === step.scriptPath);
      return meta?.isLocked && !state.sessionPasswords[step.scriptPath];
    });
    if (lockedStep) {
      set({
        passwordPrompt: { mode: 'run', path: lockedStep.scriptPath, context: 'queue' },
      });
      return;
    }

    queueCancelRequested = false;
    queueRunSeq += 1;
    const runToken = queueRunSeq;
    queueActiveStepRunId = null;

    const values: Record<string, string> = {};
    for (const variable of queue.variables) {
      values[variable.key] = variable.value;
    }
    const initialRuns: Record<string, QueueStepRuntime> = {};
    for (const step of queue.steps) {
      initialRuns[step.id] = { status: 'queued' };
    }

    const startedAt = Date.now();
    const total = queue.steps.length;
    set({
      queueRunning: { stepId: null, runId: null, startedAt, index: 0, total },
      queueStepRuns: initialRuns,
      queueOutput: '',
      queueStatus: 'running',
    });

    let pending = '';
    let flushTimer: number | null = null;
    const flush = () => {
      if (!pending) return;
      const chunk = pending;
      pending = '';
      set((current) => ({ queueOutput: current.queueOutput + chunk }));
    };
    const scheduleFlush = () => {
      if (flushTimer !== null) return;
      flushTimer = window.setTimeout(() => {
        flushTimer = null;
        flush();
      }, 40);
    };
    const appendOutput = (text: string) => {
      pending += text;
      scheduleFlush();
    };
    const clearFlush = () => {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
      flush();
    };

    let anyFailed = false;
    let cancelled = false;

    for (let index = 0; index < total; index += 1) {
      if (queueCancelRequested || runToken !== queueRunSeq) {
        cancelled = true;
        break;
      }
      const step = queue.steps[index];
      const env: Record<string, string> = { ...values };
      const args = resolveStepArgs(step.argsTemplate, values);
      const runId = randomId();
      queueActiveStepRunId = runId;

      appendOutput(
        `\n▸ [${index + 1}/${total}] ${step.scriptPath}${args.length ? ` ${args.map((arg) => (/\s/.test(arg) ? JSON.stringify(arg) : arg)).join(' ')}` : ''}\n`,
      );
      set((current) => ({
        queueRunning: {
          stepId: step.id,
          runId,
          startedAt,
          index,
          total,
        },
        queueStepRuns: {
          ...current.queueStepRuns,
          [step.id]: { status: 'running' },
        },
      }));

      let record: RunRecord | null = null;
      let failureMessage = '';
      try {
        record = await api.runScript(
          {
            runId,
            path: step.scriptPath,
            args,
            password: get().sessionPasswords[step.scriptPath],
            env,
          },
          (event) => {
            if (event.kind === 'output' && event.runId === runId) {
              appendOutput(event.text);
            }
          },
        );
      } catch (error) {
        failureMessage = errorMessage(error);
      }
      if (queueActiveStepRunId === runId) queueActiveStepRunId = null;
      clearFlush();

      if (runToken !== queueRunSeq) {
        cancelled = true;
        break;
      }
      if (queueCancelRequested) {
        cancelled = true;
        set((current) => ({
          queueStepRuns: {
            ...current.queueStepRuns,
            [step.id]: {
              status: 'cancelled',
              exitCode: record?.exitCode ?? null,
              durationMs: record?.durationMs,
              output: record?.output ?? failureMessage,
            },
          },
        }));
        break;
      }

      if (!record) {
        anyFailed = true;
        appendOutput(`\n✗ ${step.scriptPath}: ${failureMessage || 'Could not start run'}\n`);
        set((current) => ({
          queueStepRuns: {
            ...current.queueStepRuns,
            [step.id]: { status: 'failed', exitCode: null, output: failureMessage },
          },
        }));
        if (queue.stopOnError) break;
        continue;
      }

      const succeeded = record.status === 'success';
      const capture = step.captureKey.trim();
      let capturedValue: string | undefined;
      if (succeeded && capture) {
        capturedValue = stripAnsi(record.output)
          .replace(/\r\n/g, '\n')
          .replace(/\n+$/, '')
          .slice(0, MAX_VARIABLE_VALUE_CHARS);
        values[capture] = capturedValue;
      }

      set((current) => {
        const nextStepRuns = {
          ...current.queueStepRuns,
          [step.id]: {
            status: succeeded ? ('success' as const) : ('failed' as const),
            exitCode: record.exitCode,
            durationMs: record.durationMs,
            output: record.output,
          },
        };
        if (capturedValue === undefined) {
          return { queueStepRuns: nextStepRuns };
        }
        return {
          queueStepRuns: nextStepRuns,
          queue: {
            ...current.queue,
            variables: current.queue.variables.map((variable) =>
              variable.key === capture ? { ...variable, value: capturedValue! } : variable,
            ),
          },
        };
      });
      if (capturedValue !== undefined) scheduleQueueSave(get().queue);

      if (!succeeded) {
        anyFailed = true;
        appendOutput(`\n✗ Step ${index + 1} failed with exit code ${record.exitCode ?? 'unknown'}\n`);
        if (queue.stopOnError) break;
      }
    }

    // Stop teardown (clear queue/workspace switch) already cleared runtime state.
    if (runToken !== queueRunSeq) return;

    const finishedStates = get().queueStepRuns;
    const nextStepRuns: Record<string, QueueStepRuntime> = {};
    for (const step of queue.steps) {
      const runtime = finishedStates[step.id];
      nextStepRuns[step.id] =
        runtime && runtime.status !== 'queued' ? runtime : { status: 'skipped' };
    }
    const queueStatus: QueueRunStatus = cancelled ? 'cancelled' : anyFailed ? 'failed' : 'success';
    const durationMs = Date.now() - startedAt;
    appendOutput(
      `\n${cancelled ? '■ Exe Queue cancelled' : anyFailed ? '✗ Exe Queue failed' : '✓ Exe Queue complete'} · ${formatDuration(durationMs)}\n`,
    );
    clearFlush();

    set({
      queueRunning: null,
      queueStepRuns: nextStepRuns,
      queueStatus,
    });
    queueActiveStepRunId = null;
    if (cancelled) {
      get().toast('Exe Queue cancelled', 'info');
    } else if (anyFailed) {
      get().toast('Exe Queue finished with errors', 'error');
    } else {
      get().toast('Exe Queue complete', 'success');
    }
    void get().refreshHistory();
  },

  async cancelQueueRun() {
    const running = get().queueRunning;
    if (!running) return;
    queueCancelRequested = true;
    set({ queueRunning: { ...running, cancelling: true } });
    const runId = queueActiveStepRunId;
    if (runId) {
      try {
        await api.cancelRun(runId);
      } catch (error) {
        get().toast(errorMessage(error), 'error');
      }
    }
  },

  async refreshScripts() {
    try {
      const [scripts, folders] = await Promise.all([api.refreshScripts(), api.listFolders()]);
      set((state) => {
        const currentMeta = state.detail
          ? scripts.find((s) => s.path === state.detail?.meta.path)
          : undefined;
        return {
          scripts,
          folders,
          detail:
            state.detail && currentMeta
              ? { ...state.detail, meta: currentMeta }
              : state.detail,
        };
      });
    } catch (error) {
      get().toast(errorMessage(error), 'error');
    }
  },

  async refreshHistory() {
    try {
      const [runs, analytics] = await Promise.all([api.listRuns(400), api.getAnalytics()]);
      set({ runs, analytics });
    } catch (error) {
      get().toast(errorMessage(error), 'error');
    }
  },

  async toggleFavorite(path) {
    const meta = get().scripts.find((s) => s.path === path);
    if (!meta) return;
    try {
      const next = await api.toggleFavorite(path);
      const updated = { ...meta, isFavorite: next };
      set((state) => ({
        scripts: state.scripts.map((s) => (s.path === path ? updated : s)),
        detail:
          state.detail && state.detail.meta.path === path
            ? { ...state.detail, meta: updated }
            : state.detail,
      }));
      get().toast(next ? 'Added to favorites' : 'Removed from favorites', 'info');
    } catch (error) {
      get().toast(errorMessage(error), 'error');
    }
  },

  requestDelete(path) {
    set({
      confirmDialog: {
        kind: 'delete-script',
        path,
        title: 'Delete script?',
        message: `"${path}" will be permanently removed from your workspace. Its run history will be kept.`,
        confirmLabel: 'Delete script',
        danger: true,
      },
    });
  },

  requestClearRuns() {
    set({
      confirmDialog: {
        kind: 'clear-runs',
        title: 'Clear run history?',
        message:
          'All local run history and analytics for this workspace will be permanently deleted.',
        confirmLabel: 'Clear history',
        danger: true,
      },
    });
  },

  closeConfirm() {
    set({ confirmDialog: null });
  },

  async confirmDialogAction() {
    const dialog = get().confirmDialog;
    if (!dialog) return;
    set({ confirmDialog: null });

    if (dialog.kind === 'discard-switch' && dialog.path) {
      await get().loadScript(dialog.path);
      return;
    }

    if (dialog.kind === 'clear-runs') {
      try {
        await api.clearRuns();
        set({
          runs: [],
          analytics: await api.getAnalytics(),
          runResult: null,
          runOutput: '',
          runError: null,
        });
        get().toast('Run history cleared', 'success');
      } catch (error) {
        get().toast(errorMessage(error), 'error');
      }
      return;
    }

    if (dialog.kind === 'clear-queue') {
      stopQueueRuntime();
      queueCancelRequested = false;
      const queue = createEmptyQueue();
      set({ ...clearedQueueRuntime(), queue });
      scheduleQueueSave(queue);
      get().toast('Exe Queue cleared', 'success');
      return;
    }

    if (dialog.kind === 'delete-script' && dialog.path) {
      const path = dialog.path;
      const meta = get().scripts.find((s) => s.path === path);
      if (meta?.isLocked) {
        set({ passwordPrompt: { mode: 'delete', path } });
        return;
      }
      try {
        await api.deleteScript(path);
        removeQueueStepsForPath(path);
        const state = get();
        const nextPasswords = { ...state.sessionPasswords };
        delete nextPasswords[path];
        const [scripts, folders] = await Promise.all([api.refreshScripts(), api.listFolders()]);
        if (state.selectedPath === path) {
          set({ ...clearedScriptState, scripts, folders, sessionPasswords: nextPasswords });
          const next = scripts.find((s) => s.isFavorite && !s.isLocked) ?? scripts.find((s) => !s.isLocked);
          if (next) await get().loadScript(next.path);
        } else {
          set({ scripts, folders, sessionPasswords: nextPasswords });
        }
        get().toast('Script deleted', 'success');
      } catch (error) {
        if (isLockedError(error)) {
          set({ passwordPrompt: { mode: 'delete', path, error: errorMessage(error) } });
        } else {
          get().toast(errorMessage(error), 'error');
        }
      }
    }
  },

  openNewScript(folder) {
    const state = get();
    const target =
      folder !== undefined
        ? folder
        : state.categoryFilter.startsWith('cat:')
          ? state.categoryFilter.slice(4)
          : '';
    set({
      newScriptOpen: true,
      newScriptInitialPath: target ? `${target.replace(/\/+$/, '')}/` : '',
    });
  },

  closeNewScript() {
    set({ newScriptOpen: false });
  },

  async createScript(path, content) {
    try {
      const detail = await api.createScript(path, content);
      const [scripts, folders] = await Promise.all([api.refreshScripts(), api.listFolders()]);
      set({ scripts, folders, newScriptOpen: false });
      const state = get();
      const dirty = Boolean(state.detail) && state.draft !== state.savedContent;
      if (dirty) {
        set({
          confirmDialog: {
            kind: 'discard-switch',
            path: detail.meta.path,
            title: 'Discard unsaved changes?',
            message: `${state.selectedPath} has unsaved edits. Switch to the new script and discard them?`,
            confirmLabel: 'Discard & switch',
            danger: true,
          },
        });
        get().toast(`Created ${detail.meta.path}`, 'success');
        return;
      }
      await get().loadScript(detail.meta.path);
      get().toast(`Created ${detail.meta.path}`, 'success');
    } catch (error) {
      throw new Error(errorMessage(error));
    }
  },

  openNewFolder() {
    set({ newFolderOpen: true });
  },

  closeNewFolder() {
    set({ newFolderOpen: false });
  },

  async createFolder(path) {
    try {
      const folder = await api.createFolder(path);
      const folders = await api.listFolders();
      set({
        folders,
        newFolderOpen: false,
        search: '',
        categoryFilter: `cat:${folder}`,
      });
      get().toast(`Created folder ${folder}`, 'success');
    } catch (error) {
      throw new Error(errorMessage(error));
    }
  },

  openCommandDialog() {
    set({ commandDialogOpen: true });
  },

  closeCommandDialog() {
    set({ commandDialogOpen: false });
  },

  openRenameDialog(path) {
    set({ renameDialog: { path, value: path } });
  },

  closeRenameDialog() {
    set({ renameDialog: null });
  },

  async submitRenameDialog(newPath) {
    const dialog = get().renameDialog;
    if (!dialog) return;
    const oldPath = dialog.path;
    const target = newPath.trim().replace(/\\/g, '/');
    if (!target) {
      set({ renameDialog: { ...dialog, error: 'Enter a file path' } });
      return;
    }
    if (target === oldPath) {
      set({ renameDialog: null });
      return;
    }
    const state = get();
    const meta = state.scripts.find((s) => s.path === oldPath);
    const cached = state.sessionPasswords[oldPath];
    if (meta?.isLocked && !cached) {
      set({
        renameDialog: null,
        passwordPrompt: { mode: 'rename', path: oldPath, newPath: target },
      });
      return;
    }
    set({ renameDialog: { ...dialog, busy: true, error: undefined } });
    try {
      const updated = await api.renameScript(oldPath, target, cached);
      rewriteQueueScriptPath(oldPath, updated.path);
      const [scripts, folders] = await Promise.all([api.refreshScripts(), api.listFolders()]);
      set((current) => {
        const nextPasswords = { ...current.sessionPasswords };
        if (nextPasswords[oldPath]) {
          nextPasswords[target] = nextPasswords[oldPath];
          delete nextPasswords[oldPath];
        }
        const isSelected = current.selectedPath === oldPath;
        return {
          renameDialog: null,
          scripts,
          folders,
          sessionPasswords: nextPasswords,
          selectedPath: isSelected ? updated.path : current.selectedPath,
          detail:
            current.detail && current.detail.meta.path === oldPath
              ? { ...current.detail, meta: updated }
              : current.detail,
        };
      });
      get().toast(`Renamed to ${updated.path}`, 'success');
      void get().refreshHistory();
    } catch (error) {
      set({ renameDialog: { ...dialog, busy: false, error: errorMessage(error) } });
    }
  },

  openLockDialog(path) {
    set({ lockDialog: { path } });
  },

  closeLockDialog() {
    set({ lockDialog: null });
  },

  requestRemoveLock(path) {
    set({ passwordPrompt: { mode: 'remove-lock', path } });
  },

  async submitLockDialog(password, confirm) {
    const dialog = get().lockDialog;
    if (!dialog) return;
    if (password.trim().length < 3) {
      set({ lockDialog: { ...dialog, error: 'Use at least 3 characters.' } });
      return;
    }
    if (password !== confirm) {
      set({ lockDialog: { ...dialog, error: 'Passwords do not match.' } });
      return;
    }
    set({ lockDialog: { ...dialog, busy: true, error: undefined } });
    try {
      const meta = await api.setLock(dialog.path, password);
      const scripts = await api.refreshScripts();
      set((state) => ({
        lockDialog: null,
        scripts,
        sessionPasswords: { ...state.sessionPasswords, [dialog.path]: password },
        detail:
          state.detail && state.detail.meta.path === dialog.path
            ? { ...state.detail, meta }
            : state.detail,
      }));
      get().toast('Script locked with a password', 'success');
    } catch (error) {
      set({ lockDialog: { ...dialog, busy: false, error: errorMessage(error) } });
    }
  },

  async submitPassword(password) {
    const prompt = get().passwordPrompt;
    if (!prompt) return;
    set({ passwordPrompt: { ...prompt, busy: true, error: undefined } });
    try {
      if (prompt.mode === 'open') {
        const detail = await api.readScript(prompt.path, password);
        const nextPasswords = { ...get().sessionPasswords, [prompt.path]: password };
        set(openedScriptState(detail, get().runs, nextPasswords));
        return;
      }
      if (prompt.mode === 'run' && prompt.context === 'queue') {
        await api.readScript(prompt.path, password);
        set({
          sessionPasswords: { ...get().sessionPasswords, [prompt.path]: password },
          passwordPrompt: null,
        });
        await get().runQueue();
        return;
      }
      if (prompt.mode === 'run') {
        await api.readScript(prompt.path, password);
        set({
          sessionPasswords: { ...get().sessionPasswords, [prompt.path]: password },
          passwordPrompt: null,
        });
        await get().executeScript(prompt.path, parseArgs(get().runArgs), password);
        return;
      }
      if (prompt.mode === 'delete') {
        await api.deleteScript(prompt.path, password);
        removeQueueStepsForPath(prompt.path);
        const state = get();
        const nextPasswords = { ...state.sessionPasswords };
        delete nextPasswords[prompt.path];
        const [scripts, folders] = await Promise.all([api.refreshScripts(), api.listFolders()]);
        if (state.selectedPath === prompt.path) {
          set({ ...clearedScriptState, scripts, folders, sessionPasswords: nextPasswords, passwordPrompt: null });
          const next = scripts.find((s) => s.isFavorite && !s.isLocked) ?? scripts.find((s) => !s.isLocked);
          if (next) await get().loadScript(next.path);
        } else {
          set({ scripts, folders, sessionPasswords: nextPasswords, passwordPrompt: null });
        }
        get().toast('Script deleted', 'success');
        return;
      }
      if (prompt.mode === 'rename' && prompt.newPath) {
        const updated = await api.renameScript(prompt.path, prompt.newPath, password);
        rewriteQueueScriptPath(prompt.path, updated.path);
        const [scripts, folders] = await Promise.all([api.refreshScripts(), api.listFolders()]);
        set((current) => {
          const nextPasswords = { ...current.sessionPasswords };
          nextPasswords[updated.path] = password;
          delete nextPasswords[prompt.path];
          const isSelected = current.selectedPath === prompt.path;
          return {
            passwordPrompt: null,
            scripts,
            folders,
            sessionPasswords: nextPasswords,
            selectedPath: isSelected ? updated.path : current.selectedPath,
            detail:
              current.detail && current.detail.meta.path === prompt.path
                ? { ...current.detail, meta: updated }
                : current.detail,
          };
        });
        get().toast(`Renamed to ${updated.path}`, 'success');
        void get().refreshHistory();
        return;
      }
      if (prompt.mode === 'remove-lock') {
        const meta = await api.removeLock(prompt.path, password);
        const scripts = await api.refreshScripts();
        set((current) => {
          const nextPasswords = { ...current.sessionPasswords };
          delete nextPasswords[prompt.path];
          return {
            passwordPrompt: null,
            scripts,
            sessionPasswords: nextPasswords,
            detail:
              current.detail && current.detail.meta.path === prompt.path
                ? { ...current.detail, meta }
                : current.detail,
          };
        });
        get().toast('Lock removed', 'success');
      }
    } catch (error) {
      set({ passwordPrompt: { ...prompt, busy: false, error: errorMessage(error) } });
    }
  },

  closePasswordPrompt() {
    set({ passwordPrompt: null });
  },

  async changeWorkspace(path) {
    try {
      const boot: Bootstrap = await api.setWorkspace(path);
      stopQueueRuntime();
      queueCancelRequested = false;
      set({
        runtime: { ...boot.runtime, needsWorkspaceSetup: false },
        scripts: boot.scripts,
        folders: boot.folders ?? [],
        runs: boot.runs,
        analytics: boot.analytics,
        ...clearedScriptState,
        ...clearedQueueRuntime(),
        queue: normalizeQueue(boot.queue),
        sessionPasswords: {},
        passwordPrompt: null,
        lockDialog: null,
        renameDialog: null,
        confirmDialog: null,
        categoryFilter: 'all',
        search: '',
        view: 'scripts',
      });
      const first = boot.scripts.find((s) => s.isFavorite && !s.isLocked) ?? boot.scripts.find((s) => !s.isLocked);
      if (first) await get().loadScript(first.path);
      get().toast('Workspace switched', 'success');
    } catch (error) {
      get().toast(errorMessage(error), 'error');
    }
  },

  async completeWorkspaceSetup(path) {
    const trimmed = path.trim();
    if (!trimmed) {
      throw new Error('Enter a workspace folder path');
    }
    try {
      const boot: Bootstrap = await api.setWorkspace(trimmed);
      stopQueueRuntime();
      queueCancelRequested = false;
      set({
        runtime: { ...boot.runtime, needsWorkspaceSetup: false },
        scripts: boot.scripts,
        folders: boot.folders ?? [],
        runs: boot.runs,
        analytics: boot.analytics,
        ...clearedScriptState,
        ...clearedQueueRuntime(),
        queue: normalizeQueue(boot.queue),
        sessionPasswords: {},
        passwordPrompt: null,
        lockDialog: null,
        renameDialog: null,
        confirmDialog: null,
        categoryFilter: 'all',
        search: '',
        view: 'scripts',
      });
      const first =
        boot.scripts.find((s) => s.isFavorite && !s.isLocked) ??
        boot.scripts.find((s) => !s.isLocked);
      if (first) await get().loadScript(first.path);
      get().toast('Workspace ready', 'success');
    } catch (error) {
      throw new Error(errorMessage(error));
    }
  },

  setFontSize(size) {
    const clamped = Math.min(22, Math.max(11, size));
    set({ editorFontSize: clamped });
    savePreferencesFromState(get());
  },

  toggleWordWrap() {
    set({ wordWrap: !get().wordWrap });
    savePreferencesFromState(get());
  },

  toggleInspector() {
    set({ inspectorOpen: !get().inspectorOpen });
    savePreferencesFromState(get());
  },

  setLibraryWidth(width) {
    set({ libraryWidth: clampPanelSize(width, get().libraryWidth, PANEL_LIMITS.libraryWidth) });
    savePreferencesFromState(get());
  },

  setInspectorWidth(width) {
    set({ inspectorWidth: clampPanelSize(width, get().inspectorWidth, PANEL_LIMITS.inspectorWidth) });
    savePreferencesFromState(get());
  },

  setConsoleHeight(height) {
    set({ consoleHeight: clampPanelSize(height, get().consoleHeight, PANEL_LIMITS.consoleHeight) });
    savePreferencesFromState(get());
  },
}));
