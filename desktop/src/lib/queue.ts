import type { ExeQueue, QueueStep, QueueVariable, ScriptMeta } from '../types';
import { parseArgs, randomId } from './utils';

export const QUEUE_STEP_WIDTH = 288;
export const QUEUE_STEP_PORT_Y = 44;
export const QUEUE_VAR_WIDTH = 240;
export const QUEUE_VAR_HEIGHT = 152;

export const MAX_QUEUE_STEPS = 100;
export const MAX_QUEUE_VARIABLES = 64;
export const MAX_VARIABLE_KEY_CHARS = 64;
export const MAX_VARIABLE_VALUE_CHARS = 8_000;
export const MAX_VARIABLES_TOTAL_CHARS = 16_000;
export const MAX_ARGS_TEMPLATE_CHARS = 10_000;

export const VARIABLE_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const VARIABLE_REF_REGEX = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

export function createEmptyQueue(): ExeQueue {
  return { steps: [], variables: [], stopOnError: true };
}

export function isValidVariableKey(key: string): boolean {
  return key.length > 0 && key.length <= MAX_VARIABLE_KEY_CHARS && VARIABLE_KEY_PATTERN.test(key);
}

/** Unique `{{VAR}}` references in a step argument template, in first-seen order. */
export function extractVariableRefs(template: string): string[] {
  const refs: string[] = [];
  const seen = new Set<string>();
  for (const match of template.matchAll(VARIABLE_REF_REGEX)) {
    const key = match[1];
    if (!seen.has(key)) {
      seen.add(key);
      refs.push(key);
    }
  }
  VARIABLE_REF_REGEX.lastIndex = 0;
  return refs;
}

export function replaceVariableRefs(template: string, values: Record<string, string>): string {
  return template.replace(VARIABLE_REF_REGEX, (_match, key: string) => values[key] ?? '');
}

/** Parse an argument template after substituting `{{VAR}}` values. */
export function resolveStepArgs(template: string, values: Record<string, string>): string[] {
  return parseArgs(replaceVariableRefs(template, values));
}

export function renamePlaceholderKey(template: string, oldKey: string, newKey: string): string {
  return template.replace(VARIABLE_REF_REGEX, (match, key: string) =>
    key === oldKey ? `{{${newKey}}}` : match,
  );
}

export function envFromVariables(variables: QueueVariable[]): Record<string, string> {
  const env: Record<string, string> = {};
  for (const variable of variables) {
    if (isValidVariableKey(variable.key)) env[variable.key] = variable.value;
  }
  return env;
}

export function nextVariableKey(variables: QueueVariable[]): string {
  const used = new Set(variables.map((variable) => variable.key));
  let index = 1;
  while (used.has(`INPUT_${index}`)) index += 1;
  return `INPUT_${index}`;
}

export function defaultStepPosition(index: number): { x: number; y: number } {
  return { x: 60 + index * 340, y: 380 };
}

export function defaultVariablePosition(index: number): { x: number; y: number } {
  return {
    x: 40 + (index % 4) * 268,
    y: 24 + Math.floor(index / 4) * 176,
  };
}

/** Place a capture variable directly above the step that produces it. */
export function captureVariablePosition(step: QueueStep): { x: number; y: number } {
  return {
    x: step.x + Math.round((QUEUE_STEP_WIDTH - QUEUE_VAR_WIDTH) / 2),
    y: Math.max(24, step.y - QUEUE_VAR_HEIGHT - 36),
  };
}

function finiteCoordinate(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : fallback;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

/**
 * Defensive parser for queue settings coming from SQLite/localStorage.
 * Keeps the step/script/position invariants the store relies on.
 */
export function normalizeQueue(raw: unknown): ExeQueue {
  const source = asRecord(raw);
  if (!source) return createEmptyQueue();

  const variables: QueueVariable[] = [];
  const usedKeys = new Set<string>();
  const rawVariables = Array.isArray(source.variables) ? source.variables : [];
  for (const entry of rawVariables) {
    const item = asRecord(entry);
    if (!item) continue;
    const key = typeof item.key === 'string' ? item.key.trim() : '';
    if (!isValidVariableKey(key) || usedKeys.has(key)) continue;
    if (variables.length >= MAX_QUEUE_VARIABLES) break;
    usedKeys.add(key);
    const index = variables.length;
    const fallback = defaultVariablePosition(index);
    variables.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id : `var-${randomId()}`,
      key,
      value: typeof item.value === 'string' ? item.value : '',
      x: finiteCoordinate(item.x, fallback.x),
      y: finiteCoordinate(item.y, fallback.y),
    });
  }

  const steps: QueueStep[] = [];
  const rawSteps = Array.isArray(source.steps) ? source.steps : [];
  for (const entry of rawSteps) {
    const item = asRecord(entry);
    if (!item) continue;
    if (steps.length >= MAX_QUEUE_STEPS) break;
    const scriptPath = typeof item.scriptPath === 'string' ? item.scriptPath.trim() : '';
    if (!scriptPath) continue;
    const index = steps.length;
    const fallback = defaultStepPosition(index);
    const captureKey = typeof item.captureKey === 'string' ? item.captureKey.trim() : '';
    const step: QueueStep = {
      id: typeof item.id === 'string' && item.id.trim() ? item.id : `step-${randomId()}`,
      scriptPath,
      argsTemplate: typeof item.argsTemplate === 'string' ? item.argsTemplate : '',
      captureKey: isValidVariableKey(captureKey) ? captureKey : '',
      x: finiteCoordinate(item.x, fallback.x),
      y: finiteCoordinate(item.y, fallback.y),
    };
    steps.push(step);
    if (step.captureKey && !usedKeys.has(step.captureKey) && variables.length < MAX_QUEUE_VARIABLES) {
      usedKeys.add(step.captureKey);
      const position = captureVariablePosition(step);
      variables.push({
        id: `var-${randomId()}`,
        key: step.captureKey,
        value: '',
        x: position.x,
        y: position.y,
      });
    }
  }

  return {
    steps,
    variables,
    stopOnError: typeof source.stopOnError === 'boolean' ? source.stopOnError : true,
  };
}

/** Returns a user-facing error message, or null when the queue is runnable. */
export function validateQueueForRun(queue: ExeQueue, scripts: ScriptMeta[]): string | null {
  if (queue.steps.length === 0) {
    return 'Add at least one script to the Exe Queue';
  }
  if (queue.steps.length > MAX_QUEUE_STEPS) {
    return `An Exe Queue can contain at most ${MAX_QUEUE_STEPS} steps`;
  }
  if (queue.variables.length > MAX_QUEUE_VARIABLES) {
    return `An Exe Queue can share at most ${MAX_QUEUE_VARIABLES} variables`;
  }

  const variables = new Map<string, QueueVariable>();
  let totalChars = 0;
  for (const variable of queue.variables) {
    if (!isValidVariableKey(variable.key)) {
      return `Variable name "${variable.key}" is invalid. Use letters, numbers, and underscores, starting with a letter or underscore.`;
    }
    if (variables.has(variable.key)) {
      return `Variable "${variable.key}" is defined more than once.`;
    }
    if (variable.value.includes('\0')) {
      return `Variable "${variable.key}" contains a null character.`;
    }
    if (variable.value.length > MAX_VARIABLE_VALUE_CHARS) {
      return `Variable "${variable.key}" is too long (maximum ${MAX_VARIABLE_VALUE_CHARS.toLocaleString()} characters).`;
    }
    totalChars += variable.value.length;
    if (totalChars > MAX_VARIABLES_TOTAL_CHARS) {
      return `Shared variables are too large (maximum ${MAX_VARIABLES_TOTAL_CHARS.toLocaleString()} characters in total).`;
    }
    variables.set(variable.key, variable);
  }

  const scriptPaths = new Set(scripts.map((script) => script.path));
  for (let index = 0; index < queue.steps.length; index += 1) {
    const step = queue.steps[index];
    const label = index + 1;
    if (!step.scriptPath || !scriptPaths.has(step.scriptPath)) {
      return `Step ${label} points to a script that is missing from this workspace: ${step.scriptPath || '(none)'}`;
    }
    if (step.argsTemplate.length > MAX_ARGS_TEMPLATE_CHARS) {
      return `Arguments for step ${label} are too long (maximum ${MAX_ARGS_TEMPLATE_CHARS.toLocaleString()} characters).`;
    }
    const capture = step.captureKey.trim();
    if (capture && !isValidVariableKey(capture)) {
      return `Step ${label} has an invalid capture variable name "${capture}".`;
    }
    if (capture && !variables.has(capture)) {
      return `Step ${label} captures stdout into {{${capture}}}, but no shared variable uses that name.`;
    }
    for (const ref of extractVariableRefs(step.argsTemplate)) {
      if (!variables.has(ref)) {
        return `Step ${label} uses {{${ref}}} but no shared variable has that name.`;
      }
    }
  }

  return null;
}
