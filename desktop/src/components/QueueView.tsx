import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Eraser,
  FileCode2,
  GripVertical,
  LayoutGrid,
  Loader2,
  Lock,
  Play,
  Plus,
  Search,
  SkipForward,
  Square,
  SquareTerminal,
  Trash2,
  Variable,
  Workflow,
  X,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import { cn, copyText, formatDuration, stripAnsi } from '../lib/utils';
import {
  extractVariableRefs,
  isValidVariableKey,
  MAX_ARGS_TEMPLATE_CHARS,
  MAX_QUEUE_STEPS,
  MAX_QUEUE_VARIABLES,
  MAX_VARIABLE_VALUE_CHARS,
  QUEUE_STEP_PORT_Y,
  QUEUE_STEP_WIDTH,
  QUEUE_VAR_HEIGHT,
  QUEUE_VAR_WIDTH,
} from '../lib/queue';
import type {
  QueueStep,
  QueueStepStatus,
  QueueVariable,
  ScriptMeta,
} from '../types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { AnsiText } from './AnsiText';
import { ResizeHandle } from './ResizeHandle';

const SCRIPT_DRAG_TYPE = 'application/x-bashmanager-script';

function statusLabel(status: QueueStepStatus): string {
  switch (status) {
    case 'running':
      return 'Running';
    case 'success':
      return 'Success';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    case 'skipped':
      return 'Skipped';
    default:
      return 'Queued';
  }
}

function StepStatusIcon({ status }: { status: QueueStepStatus }) {
  switch (status) {
    case 'running':
      return <Loader2 size={13} className="animate-spin text-sky-400" />;
    case 'success':
      return <CheckCircle2 size={13} className="text-emerald-400" />;
    case 'failed':
      return <XCircle size={13} className="text-rose-400" />;
    case 'cancelled':
      return <Ban size={13} className="text-amber-400" />;
    case 'skipped':
      return <SkipForward size={13} className="text-muted-foreground" />;
    default:
      return <Clock size={13} className="text-muted-foreground" />;
  }
}

function stepBorderClass(status: QueueStepStatus): string {
  switch (status) {
    case 'running':
      return 'border-sky-400/60 shadow-[0_0_0_1px_rgba(56,189,248,0.22),0_14px_34px_rgba(0,0,0,0.35)]';
    case 'success':
      return 'border-emerald-400/40 shadow-[0_10px_28px_rgba(0,0,0,0.28)]';
    case 'failed':
      return 'border-rose-400/55 shadow-[0_0_0_1px_rgba(251,113,133,0.18),0_10px_28px_rgba(0,0,0,0.3)]';
    case 'cancelled':
      return 'border-amber-400/45 shadow-[0_10px_28px_rgba(0,0,0,0.28)]';
    case 'skipped':
      return 'border-border/60 opacity-60';
    default:
      return 'border-border shadow-[0_10px_28px_rgba(0,0,0,0.26)]';
  }
}

function CaptureField({ step, disabled }: { step: QueueStep; disabled: boolean }) {
  const updateQueueStep = useAppStore((state) => state.updateQueueStep);
  const toast = useAppStore((state) => state.toast);
  const [draft, setDraft] = useState(step.captureKey);

  useEffect(() => {
    setDraft(step.captureKey);
  }, [step.captureKey]);

  const commit = () => {
    const next = draft.trim();
    if (next === step.captureKey) {
      setDraft(step.captureKey);
      return;
    }
    if (next && !isValidVariableKey(next)) {
      toast(
        'Capture name must use letters, numbers, and underscores, starting with a letter or underscore.',
        'error',
      );
      setDraft(step.captureKey);
      return;
    }
    updateQueueStep(step.id, { captureKey: next });
  };

  return (
    <input
      list="queue-variable-keys"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      disabled={disabled}
      placeholder="VARIABLE_NAME"
      aria-label="Capture stdout into variable"
      spellCheck={false}
      autoComplete="off"
      className="h-8 w-full rounded-md border border-input bg-background/70 px-2 font-mono text-[10.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-60"
    />
  );
}

function VariableKeyField({
  variable,
  disabled,
}: {
  variable: QueueVariable;
  disabled: boolean;
}) {
  const renameQueueVariable = useAppStore((state) => state.renameQueueVariable);
  const toast = useAppStore((state) => state.toast);
  const [draft, setDraft] = useState(variable.key);

  useEffect(() => {
    setDraft(variable.key);
  }, [variable.key]);

  const commit = () => {
    const next = draft.trim();
    if (next === variable.key) {
      setDraft(variable.key);
      return;
    }
    const error = renameQueueVariable(variable.id, next);
    if (error) {
      toast(error, 'error');
      setDraft(variable.key);
    }
  };

  return (
    <input
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      disabled={disabled}
      maxLength={64}
      aria-label="Shared variable name"
      spellCheck={false}
      autoComplete="off"
      className="h-6 min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 font-mono text-[11px] font-semibold text-foreground outline-none transition-colors hover:border-border focus-visible:border-ring focus-visible:bg-background disabled:pointer-events-none"
    />
  );
}

export function QueueView() {
  const scripts = useAppStore((state) => state.scripts);
  const queue = useAppStore((state) => state.queue);
  const queueRunning = useAppStore((state) => state.queueRunning);
  const queueStepRuns = useAppStore((state) => state.queueStepRuns);
  const queueOutput = useAppStore((state) => state.queueOutput);
  const queueStatus = useAppStore((state) => state.queueStatus);
  const addQueueStep = useAppStore((state) => state.addQueueStep);
  const removeQueueStep = useAppStore((state) => state.removeQueueStep);
  const updateQueueStep = useAppStore((state) => state.updateQueueStep);
  const reorderQueueStep = useAppStore((state) => state.reorderQueueStep);
  const addQueueVariable = useAppStore((state) => state.addQueueVariable);
  const setQueueVariableValue = useAppStore((state) => state.setQueueVariableValue);
  const removeQueueVariable = useAppStore((state) => state.removeQueueVariable);
  const arrangeQueue = useAppStore((state) => state.arrangeQueue);
  const setQueueStopOnError = useAppStore((state) => state.setQueueStopOnError);
  const requestClearQueue = useAppStore((state) => state.requestClearQueue);
  const clearQueueOutput = useAppStore((state) => state.clearQueueOutput);
  const runQueue = useAppStore((state) => state.runQueue);
  const cancelQueueRun = useAppStore((state) => state.cancelQueueRun);
  const toast = useAppStore((state) => state.toast);

  const [paletteSearch, setPaletteSearch] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [outputOpen, setOutputOpen] = useState(true);
  const [outputHeight, setOutputHeight] = useState(214);
  const [now, setNow] = useState(() => Date.now());

  const canvasRef = useRef<HTMLDivElement>(null);
  const outputRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    kind: 'step' | 'variable';
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const running = Boolean(queueRunning);

  useEffect(() => {
    if (!queueRunning) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [queueRunning]);

  useEffect(() => {
    if (!outputOpen) return;
    const node = outputRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [queueOutput, outputOpen]);

  const pointToCanvas = (clientX: number, clientY: number) => {
    const node = canvasRef.current;
    if (!node) return { x: 0, y: 0 };
    const rect = node.getBoundingClientRect();
    return {
      x: clientX - rect.left + node.scrollLeft,
      y: clientY - rect.top + node.scrollTop,
    };
  };

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const point = pointToCanvas(event.clientX, event.clientY);
      const x = Math.max(0, point.x - drag.offsetX);
      const y = Math.max(0, point.y - drag.offsetY);
      const state = useAppStore.getState();
      if (drag.kind === 'step') state.moveQueueStep(drag.id, x, y);
      else state.moveQueueVariable(drag.id, x, y);
    };
    const onPointerEnd = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const beginDrag = (
    event: ReactPointerEvent<HTMLElement>,
    kind: 'step' | 'variable',
    id: string,
    x: number,
    y: number,
  ) => {
    if (running || event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, button, select')) return;
    event.preventDefault();
    const point = pointToCanvas(event.clientX, event.clientY);
    dragRef.current = {
      kind,
      id,
      offsetX: point.x - x,
      offsetY: point.y - y,
    };
    document.body.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';
  };

  const filteredScripts = useMemo(() => {
    const query = paletteSearch.trim().toLowerCase();
    return scripts
      .filter(
        (script) =>
          !query ||
          script.path.toLowerCase().includes(query) ||
          script.name.toLowerCase().includes(query) ||
          (script.description ?? '').toLowerCase().includes(query),
      )
      .slice()
      .sort(
        (a, b) =>
          Number(b.isFavorite) - Number(a.isFavorite) || a.path.localeCompare(b.path),
      );
  }, [scripts, paletteSearch]);

  const scriptPaths = useMemo(() => new Set(scripts.map((script) => script.path)), [scripts]);
  const scriptByPath = useMemo(
    () => new Map(scripts.map((script) => [script.path, script])),
    [scripts],
  );

  const attachedCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const step of queue.steps) {
      counts.set(step.scriptPath, (counts.get(step.scriptPath) ?? 0) + 1);
    }
    return counts;
  }, [queue.steps]);

  const variableByKey = useMemo(
    () => new Map(queue.variables.map((variable) => [variable.key, variable])),
    [queue.variables],
  );

  const variableUsage = useMemo(() => {
    const usage = new Map<string, number>();
    for (const step of queue.steps) {
      const keys = new Set(extractVariableRefs(step.argsTemplate));
      const capture = step.captureKey.trim();
      if (capture) keys.add(capture);
      for (const key of keys) {
        usage.set(key, (usage.get(key) ?? 0) + 1);
      }
    }
    return usage;
  }, [queue.steps]);

  const canvasWidth = useMemo(
    () =>
      Math.max(
        1200,
        ...queue.steps.map((step) => step.x + QUEUE_STEP_WIDTH + 120),
        ...queue.variables.map((variable) => variable.x + QUEUE_VAR_WIDTH + 120),
      ),
    [queue.steps, queue.variables],
  );

  const canvasHeight = useMemo(
    () =>
      Math.max(
        620,
        ...queue.steps.map((step) => step.y + 280),
        ...queue.variables.map((variable) => variable.y + QUEUE_VAR_HEIGHT + 100),
      ),
    [queue.steps, queue.variables],
  );

  const wires: ReactNode[] = [];

  for (let index = 0; index < queue.steps.length - 1; index += 1) {
    const from = queue.steps[index];
    const to = queue.steps[index + 1];
    const x1 = from.x + QUEUE_STEP_WIDTH;
    const y1 = from.y + QUEUE_STEP_PORT_Y;
    const x2 = to.x;
    const y2 = to.y + QUEUE_STEP_PORT_Y;
    const bend = Math.max(48, Math.abs(x2 - x1) * 0.5);
    const fromStatus = queueStepRuns[from.id]?.status ?? 'queued';
    const toStatus = queueStepRuns[to.id]?.status ?? 'queued';
    const active = fromStatus === 'running' || toStatus === 'running';
    const done = fromStatus === 'success';
    const strokeClass = active
      ? 'stroke-sky-400/80'
      : done
        ? 'stroke-emerald-400/60'
        : 'stroke-muted-foreground/30';
    const marker = active
      ? 'url(#q-arrow-active)'
      : done
        ? 'url(#q-arrow-done)'
        : 'url(#q-arrow)';
    wires.push(
      <path
        key={`seq-${from.id}-${to.id}`}
        d={`M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`}
        fill="none"
        strokeWidth={1.5}
        className={cn(strokeClass, active && 'animate-pulse-soft')}
        markerEnd={marker}
      />,
    );
  }

  for (const step of queue.steps) {
    const status = queueStepRuns[step.id]?.status ?? 'queued';
    const active = status === 'running';
    const refs = extractVariableRefs(step.argsTemplate);
    for (const key of refs) {
      const variable = variableByKey.get(key);
      if (!variable) continue;
      const x1 = variable.x + QUEUE_VAR_WIDTH;
      const y1 = variable.y + QUEUE_VAR_HEIGHT / 2;
      const x2 = step.x;
      const y2 = step.y + QUEUE_STEP_PORT_Y;
      const bend = Math.max(40, Math.abs(x2 - x1) * 0.45);
      wires.push(
        <path
          key={`data-${step.id}-${key}`}
          d={`M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`}
          fill="none"
          strokeWidth={1.25}
          strokeDasharray="5 4"
          className={active ? 'stroke-sky-400/80' : 'stroke-sky-400/45'}
        />,
      );
    }
    const capture = step.captureKey.trim();
    if (capture) {
      const variable = variableByKey.get(capture);
      if (variable) {
        const x1 = step.x + QUEUE_STEP_WIDTH / 2;
        const y1 = step.y;
        const x2 = variable.x + QUEUE_VAR_WIDTH / 2;
        const y2 = variable.y + QUEUE_VAR_HEIGHT;
        wires.push(
          <path
            key={`capture-${step.id}`}
            d={`M ${x1} ${y1} C ${x1} ${y1 - 64}, ${x2} ${y2 + 64}, ${x2} ${y2}`}
            fill="none"
            strokeWidth={1.25}
            strokeDasharray="2 4"
            className={cn(
              status === 'success'
                ? 'stroke-emerald-400/65'
                : status === 'running'
                  ? 'animate-pulse-soft stroke-sky-400/70'
                  : 'stroke-emerald-400/35',
            )}
          />,
        );
      }
    }
  }

  const handleDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    const types = Array.from(event.dataTransfer.types);
    if (!types.includes(SCRIPT_DRAG_TYPE) && !types.includes('text/plain')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDragOver(true);
  };

  const handleDragLeave = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragOver(false);
    }
  };

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (running) return;
    const path =
      event.dataTransfer.getData(SCRIPT_DRAG_TYPE) || event.dataTransfer.getData('text/plain');
    if (!path || !scriptPaths.has(path)) return;
    const point = pointToCanvas(event.clientX, event.clientY);
    addQueueStep(path, {
      x: Math.max(0, point.x - QUEUE_STEP_WIDTH / 2),
      y: Math.max(0, point.y - 24),
    });
  };

  const copyOutput = async () => {
    if (!queueOutput) return;
    const ok = await copyText(stripAnsi(queueOutput));
    toast(ok ? 'Queue output copied to clipboard' : 'Could not access the clipboard', ok ? 'success' : 'error');
  };

  const runLabel = queueRunning
    ? `${Math.min(queueRunning.index + 1, queueRunning.total)}/${queueRunning.total}`
    : '';

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <header className="flex h-[62px] shrink-0 items-center justify-between gap-4 border-b border-border bg-card/20 px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-secondary/50 text-foreground">
            <Workflow size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-[14px] font-semibold tracking-[-0.015em] text-foreground">
                Exe Queue
              </h1>
              <span className="rounded-md border border-border bg-secondary/50 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                Wireframe
              </span>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {queue.steps.length} queued script{queue.steps.length === 1 ? '' : 's'} ·{' '}
              {queue.variables.length} shared variable{queue.variables.length === 1 ? '' : 's'} ·
              runs sequentially
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => addQueueVariable()}
            disabled={running || queue.variables.length >= MAX_QUEUE_VARIABLES}
            title="Add a shared variable to the canvas"
          >
            <Variable />
            Add variable
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={arrangeQueue}
            disabled={running || (queue.steps.length === 0 && queue.variables.length === 0)}
            title="Arrange nodes on the canvas"
          >
            <LayoutGrid />
            Arrange
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={requestClearQueue}
            disabled={running || (queue.steps.length === 0 && queue.variables.length === 0)}
            title="Clear the Exe Queue"
          >
            <Trash2 />
            Clear
          </Button>
          {running ? (
            <Button
              variant="destructive"
              size="sm"
              className="ml-1"
              onClick={() => void cancelQueueRun()}
              disabled={Boolean(queueRunning?.cancelling)}
            >
              {queueRunning?.cancelling ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Square className="fill-current" />
              )}
              {queueRunning?.cancelling ? 'Stopping…' : `Stop ${runLabel}`}
            </Button>
          ) : (
            <Button
              size="sm"
              className="ml-1"
              onClick={() => void runQueue()}
              disabled={queue.steps.length === 0}
              title="Run every queued script from top to bottom"
            >
              <Play className="fill-current" />
              Run queue
            </Button>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[252px] shrink-0 flex-col border-r border-border bg-sidebar/30">
          <div className="flex h-[44px] shrink-0 items-center justify-between border-b border-border px-3">
            <span className="mono-label text-[9.5px]">Attach scripts</span>
            <span className="font-mono text-[10px] text-muted-foreground">
              {filteredScripts.length}/{scripts.length}
            </span>
          </div>
          <div className="shrink-0 border-b border-border p-2.5">
            <div className="relative">
              <Search
                size={12}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={paletteSearch}
                onChange={(event) => setPaletteSearch(event.target.value)}
                placeholder="Filter scripts…"
                className="h-8 pl-7 text-xs md:text-xs"
                spellCheck={false}
              />
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {scripts.length === 0 ? (
              <p className="px-2 py-4 text-[11px] leading-relaxed text-muted-foreground">
                This workspace has no scripts yet. Create one in the Library first.
              </p>
            ) : filteredScripts.length === 0 ? (
              <p className="px-2 py-4 text-[11px] leading-relaxed text-muted-foreground">
                No scripts match “{paletteSearch.trim()}”.
              </p>
            ) : (
              filteredScripts.map((script: ScriptMeta) => {
                const attached = attachedCounts.get(script.path) ?? 0;
                return (
                  <button
                    key={script.path}
                    type="button"
                    draggable={!running}
                    onDragStart={(event) => {
                      event.dataTransfer.setData(SCRIPT_DRAG_TYPE, script.path);
                      event.dataTransfer.setData('text/plain', script.path);
                      event.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => addQueueStep(script.path)}
                    disabled={running || queue.steps.length >= MAX_QUEUE_STEPS}
                    title={`Add ${script.path} to the Exe Queue`}
                    className="group mb-1 flex w-full cursor-grab items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:border-border hover:bg-secondary/60 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border/70 bg-muted/30 font-mono text-[8px] font-semibold uppercase text-muted-foreground">
                      {script.extension.slice(0, 3)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[11.5px] font-medium text-foreground/90 group-hover:text-foreground">
                          {script.name}
                        </span>
                        {script.isLocked && (
                          <Lock size={9.5} className="shrink-0 text-warning" />
                        )}
                      </span>
                      {script.category && (
                        <span className="mt-0.5 block truncate font-mono text-[9px] text-muted-foreground">
                          {script.category}
                        </span>
                      )}
                    </span>
                    {attached > 0 && (
                      <span className="shrink-0 rounded-full border border-border bg-background px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
                        ×{attached}
                      </span>
                    )}
                    <Plus
                      size={12}
                      className="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
                    />
                  </button>
                );
              })
            )}
          </div>
          <div className="shrink-0 space-y-3 border-t border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11.5px] font-medium text-foreground">Stop on error</div>
                <div className="mt-0.5 text-[10px] leading-snug text-muted-foreground">
                  Skip remaining steps after a failure
                </div>
              </div>
              <Switch
                size="sm"
                checked={queue.stopOnError}
                onCheckedChange={setQueueStopOnError}
                disabled={running}
                aria-label="Stop queue on error"
              />
            </div>
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Drag scripts onto the canvas or click to append. Write{' '}
              <span className="font-mono text-sky-400">{'{{VAR}}'}</span> in arguments to pass a
              shared value, and set a capture name to save step stdout for later steps.
            </p>
          </div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <div
              ref={canvasRef}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={cn(
                'relative h-full w-full overflow-auto bg-[#070a09]',
                dragOver && 'ring-2 ring-inset ring-sky-400/50',
              )}
            >
              <div
                className="relative"
                style={{
                  width: canvasWidth,
                  height: canvasHeight,
                  backgroundImage:
                    'linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px)',
                  backgroundSize: '32px 32px',
                }}
              >
                <svg
                  width={canvasWidth}
                  height={canvasHeight}
                  className="pointer-events-none absolute inset-0 z-0"
                  aria-hidden="true"
                >
                  <defs>
                    <marker
                      id="q-arrow"
                      viewBox="0 0 8 8"
                      markerWidth="8"
                      markerHeight="8"
                      refX="7"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,0 L8,4 L0,8 Z" fill="#737373" opacity="0.65" />
                    </marker>
                    <marker
                      id="q-arrow-active"
                      viewBox="0 0 8 8"
                      markerWidth="8"
                      markerHeight="8"
                      refX="7"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,0 L8,4 L0,8 Z" fill="#38bdf8" />
                    </marker>
                    <marker
                      id="q-arrow-done"
                      viewBox="0 0 8 8"
                      markerWidth="8"
                      markerHeight="8"
                      refX="7"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,0 L8,4 L0,8 Z" fill="#34d399" />
                    </marker>
                  </defs>
                  {wires}
                </svg>

                {queue.variables.map((variable) => {
                  const used = variableUsage.get(variable.key) ?? 0;
                  return (
                    <div
                      key={variable.id}
                      data-variable-id={variable.id}
                      onPointerDown={(event) => beginDrag(event, 'variable', variable.id, variable.x, variable.y)}
                      className="absolute z-10 flex flex-col rounded-xl border border-sky-400/25 bg-card/95 text-card-foreground shadow-[0_10px_28px_rgba(0,0,0,0.28)] backdrop-blur-sm"
                      style={{
                        left: variable.x,
                        top: variable.y,
                        width: QUEUE_VAR_WIDTH,
                        height: QUEUE_VAR_HEIGHT,
                      }}
                    >
                      <span
                        title="Shared variable output"
                        className="absolute -right-[5px] top-1/2 size-[10px] -translate-y-1/2 rounded-full border-2 border-background bg-sky-400"
                      />
                      <span
                        title="Captured stdout input"
                        className="absolute -bottom-[5px] left-1/2 size-[10px] -translate-x-1/2 rounded-full border-2 border-background bg-emerald-400"
                      />
                      <div className="flex h-[34px] shrink-0 cursor-grab items-center gap-1.5 border-b border-border px-2 active:cursor-grabbing">
                        <GripVertical size={12} className="shrink-0 text-muted-foreground" />
                        <Variable size={12} className="shrink-0 text-sky-400" />
                        <VariableKeyField variable={variable} disabled={running} />
                        <button
                          type="button"
                          onClick={() => removeQueueVariable(variable.id)}
                          disabled={running}
                          aria-label={`Remove variable ${variable.key}`}
                          title="Remove variable"
                          className="rounded p-1 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
                        >
                          <X size={11} />
                        </button>
                      </div>
                      <textarea
                        value={variable.value}
                        onChange={(event) => setQueueVariableValue(variable.id, event.target.value)}
                        disabled={running}
                        maxLength={MAX_VARIABLE_VALUE_CHARS}
                        placeholder="Shared value…"
                        spellCheck={false}
                        aria-label={`Value for ${variable.key}`}
                        className="selectable min-h-0 flex-1 resize-none bg-transparent px-2.5 py-2 font-mono text-[10.5px] leading-relaxed outline-none placeholder:text-muted-foreground/50 disabled:pointer-events-none disabled:opacity-60"
                      />
                      <div className="flex h-[20px] shrink-0 items-center justify-between gap-2 border-t border-border px-2 font-mono text-[9px] text-muted-foreground">
                        <span>{used > 0 ? `used in ${used} step${used === 1 ? '' : 's'}` : 'unused'}</span>
                        <span className="truncate text-sky-400/80">env + {'{{'}{variable.key}{'}}'}</span>
                      </div>
                    </div>
                  );
                })}

                {queue.steps.map((step, index) => {
                  const runtime = queueStepRuns[step.id];
                  const status = runtime?.status ?? 'queued';
                  const script = scriptByPath.get(step.scriptPath);
                  const exists = scriptPaths.has(step.scriptPath);
                  const refs = extractVariableRefs(step.argsTemplate);
                  const canMoveUp = index > 0 && !running;
                  const canMoveDown = index < queue.steps.length - 1 && !running;
                  return (
                    <div
                      key={step.id}
                      data-step-id={step.id}
                      onPointerDown={(event) => beginDrag(event, 'step', step.id, step.x, step.y)}
                      className={cn(
                        'absolute z-10 rounded-xl border bg-card/95 text-card-foreground backdrop-blur-sm transition-colors',
                        stepBorderClass(status),
                      )}
                      style={{ left: step.x, top: step.y, width: QUEUE_STEP_WIDTH }}
                    >
                      <span
                        title="Sequence and shared inputs"
                        className="absolute -left-[5px] top-[39px] size-[10px] rounded-full border-2 border-background bg-muted-foreground/70"
                      />
                      <span
                        title="Sequence output"
                        className="absolute -right-[5px] top-[39px] size-[10px] rounded-full border-2 border-background bg-muted-foreground/70"
                      />
                      <span
                        title="Capture stdout to variable"
                        className="absolute -top-[5px] left-1/2 size-[10px] -translate-x-1/2 rounded-full border-2 border-background bg-emerald-400"
                      />
                      <div className="flex h-[44px] shrink-0 cursor-grab items-center gap-1.5 rounded-t-xl border-b border-border px-2 active:cursor-grabbing">
                        <GripVertical size={12} className="shrink-0 text-muted-foreground" />
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md bg-secondary px-1 font-mono text-[10px] font-semibold text-foreground">
                          {index + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-mono text-[11px] font-medium text-foreground">
                              {script?.name ?? step.scriptPath.split('/').pop() ?? step.scriptPath}
                            </span>
                            {script?.isLocked && (
                              <Lock size={9.5} className="shrink-0 text-warning" />
                            )}
                          </div>
                          <div className="truncate font-mono text-[9px] text-muted-foreground">
                            {step.scriptPath}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          <span title={statusLabel(status)}>
                            <StepStatusIcon status={status} />
                          </span>
                          <button
                            type="button"
                            onClick={() => reorderQueueStep(step.id, 'up')}
                            disabled={!canMoveUp}
                            aria-label={`Move step ${index + 1} earlier`}
                            title="Move earlier"
                            className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                          >
                            <ChevronUp size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => reorderQueueStep(step.id, 'down')}
                            disabled={!canMoveDown}
                            aria-label={`Move step ${index + 1} later`}
                            title="Move later"
                            className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                          >
                            <ChevronDown size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeQueueStep(step.id)}
                            disabled={running}
                            aria-label={`Remove step ${index + 1}`}
                            title="Remove step"
                            className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive disabled:pointer-events-none disabled:opacity-30"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      </div>

                      <div className="p-2.5">
                        {!exists && (
                          <div className="mb-2 flex items-start gap-1.5 rounded-md border border-rose-400/25 bg-rose-400/10 px-2 py-1.5 text-[10px] leading-snug text-rose-300">
                            <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                            <span>Script is missing from this workspace. Remove it or restore the file.</span>
                          </div>
                        )}
                        <div className="mb-2.5">
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <label className="font-mono text-[9px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
                              Arguments
                            </label>
                            {refs.length > 0 && (
                              <span className="truncate font-mono text-[9px] text-sky-400">
                                {refs.map((key) => `{{${key}}}`).join(' ')}
                              </span>
                            )}
                          </div>
                          <input
                            value={step.argsTemplate}
                            onChange={(event) =>
                              updateQueueStep(step.id, { argsTemplate: event.target.value })
                            }
                            disabled={running}
                            maxLength={MAX_ARGS_TEMPLATE_CHARS}
                            placeholder={'--name "{{WHO}}"'}
                            aria-label={`Arguments for step ${index + 1}`}
                            spellCheck={false}
                            autoComplete="off"
                            className="h-8 w-full rounded-md border border-input bg-background/70 px-2 font-mono text-[10.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-60"
                          />
                        </div>
                        <div>
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <label className="font-mono text-[9px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
                              Capture stdout
                            </label>
                            <span className="truncate font-mono text-[9px] text-emerald-400/80">
                              {step.captureKey.trim() ? `→ {{${step.captureKey.trim()}}}` : 'optional'}
                            </span>
                          </div>
                          <CaptureField step={step} disabled={running} />
                        </div>
                        {runtime && (
                          <div
                            title={runtime.output}
                            className={cn(
                              'mt-2 flex items-center justify-between gap-2 rounded-md border px-2 py-1 font-mono text-[9.5px]',
                              status === 'success' && 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
                              status === 'failed' && 'border-rose-400/25 bg-rose-400/10 text-rose-300',
                              status === 'running' && 'border-sky-400/25 bg-sky-400/10 text-sky-300',
                              status === 'cancelled' && 'border-amber-400/25 bg-amber-400/10 text-amber-300',
                              status === 'skipped' && 'border-border bg-secondary/40 text-muted-foreground',
                              status === 'queued' && 'border-border bg-secondary/40 text-muted-foreground',
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <StepStatusIcon status={status} />
                              <span className="truncate">{statusLabel(status)}</span>
                            </span>
                            <span className="shrink-0 text-muted-foreground">
                              {runtime.exitCode !== undefined && runtime.exitCode !== null
                                ? `exit ${runtime.exitCode}`
                                : ''}
                              {runtime.durationMs !== undefined
                                ? `${runtime.exitCode !== undefined && runtime.exitCode !== null ? ' · ' : ''}${formatDuration(runtime.durationMs)}`
                                : ''}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {queue.steps.length === 0 && (
                  <div className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center p-8">
                    <div className="max-w-[400px] rounded-2xl border border-dashed border-border bg-card/70 px-6 py-7 text-center backdrop-blur">
                      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-secondary/50 text-foreground">
                        <Workflow size={19} />
                      </div>
                      <h2 className="mt-3 text-[15px] font-semibold tracking-[-0.015em] text-foreground">
                        Wire scripts together
                      </h2>
                      <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">
                        Click or drag scripts from the left panel onto this canvas. Steps run
                        sequentially and can exchange values through shared variable nodes.
                      </p>
                      <div className="mt-4 flex items-center justify-center gap-4 font-mono text-[9.5px] text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <FileCode2 size={11} /> {scripts.length} available
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Variable size={11} /> {queue.variables.length} shared
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card/85 px-2.5 py-1.5 font-mono text-[9px] text-muted-foreground backdrop-blur">
              <span className="flex items-center gap-1.5">
                <span className="h-px w-4 bg-muted-foreground/60" />
                sequence
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-px w-4 border-t border-dashed border-sky-400" />
                shared variable
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-px w-4 border-t border-dotted border-emerald-400" />
                captured stdout
              </span>
            </div>
          </div>

          <div
            className="relative flex shrink-0 flex-col border-t border-border bg-background"
            style={{ height: outputOpen ? outputHeight : 42 }}
          >
            {outputOpen && (
              <ResizeHandle
                orientation="horizontal"
                label="Resize queue output"
                className="left-0 right-0 top-[-3px]"
                onDrag={(delta) =>
                  setOutputHeight((height) => Math.max(140, Math.min(480, height - delta)))
                }
              />
            )}
            <div className="flex h-[42px] shrink-0 items-center gap-2 border-b border-border px-4">
              <button
                type="button"
                onClick={() => setOutputOpen((open) => !open)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                aria-expanded={outputOpen}
                title={outputOpen ? 'Collapse queue output' : 'Expand queue output'}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-secondary/50 text-muted-foreground">
                  <SquareTerminal size={12} />
                </span>
                <span className="text-[12px] font-medium text-foreground">Queue output</span>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9px]',
                    running && 'border-sky-400/30 bg-sky-400/10 text-sky-300',
                    !running &&
                      queueStatus === 'success' &&
                      'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
                    !running &&
                      queueStatus === 'failed' &&
                      'border-rose-400/30 bg-rose-400/10 text-rose-300',
                    !running &&
                      queueStatus === 'cancelled' &&
                      'border-amber-400/30 bg-amber-400/10 text-amber-300',
                    !running &&
                      queueStatus === 'idle' &&
                      'border-border bg-secondary/50 text-muted-foreground',
                  )}
                >
                  {running ? (
                    <Loader2 size={9} className="animate-spin" />
                  ) : queueStatus === 'success' ? (
                    <CheckCircle2 size={9} />
                  ) : queueStatus === 'failed' ? (
                    <XCircle size={9} />
                  ) : queueStatus === 'cancelled' ? (
                    <Ban size={9} />
                  ) : (
                    <Clock size={9} />
                  )}
                  {running
                    ? 'Running'
                    : queueStatus === 'success'
                      ? 'Complete'
                      : queueStatus === 'failed'
                        ? 'Failed'
                        : queueStatus === 'cancelled'
                          ? 'Cancelled'
                          : 'Idle'}
                </span>
                {running && queueRunning && (
                  <span className="ml-auto shrink-0 font-mono text-[10px] text-muted-foreground">
                    {Math.min(queueRunning.index + 1, queueRunning.total)}/{queueRunning.total} ·{' '}
                    {formatDuration(Math.max(0, now - queueRunning.startedAt))}
                  </span>
                )}
              </button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
                onClick={() => void copyOutput()}
                disabled={!queueOutput}
                aria-label="Copy queue output"
                title="Copy output"
              >
                <Copy />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
                onClick={clearQueueOutput}
                disabled={!queueOutput}
                aria-label="Clear queue output"
                title="Clear output"
              >
                <Eraser />
              </Button>
            </div>
            {outputOpen && (
              <div
                ref={outputRef}
                className="min-h-0 flex-1 overflow-y-auto bg-[#050807] px-4 py-3"
              >
                {queueOutput ? (
                  <AnsiText text={queueOutput} className="text-[11.5px]" />
                ) : (
                  <p className="font-mono text-[11px] leading-relaxed text-muted-foreground">
                    Run the Exe Queue to stream each step&apos;s output here. Captured stdout is
                    written back into the shared variables for later steps.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      <datalist id="queue-variable-keys">
        {queue.variables.map((variable) => (
          <option key={variable.id} value={variable.key} />
        ))}
      </datalist>
    </div>
  );
}
