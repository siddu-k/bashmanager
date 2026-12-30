import { describe, expect, it } from 'vitest';
import type { ExeQueue, ScriptMeta } from '../types';
import {
  envFromVariables,
  extractVariableRefs,
  isValidVariableKey,
  nextVariableKey,
  normalizeQueue,
  renamePlaceholderKey,
  resolveStepArgs,
  validateQueueForRun,
} from './queue';

function script(path: string): ScriptMeta {
  return {
    path,
    name: path.split('/').pop() ?? path,
    category: path.includes('/') ? path.split('/').slice(0, -1).join('/') : '',
    extension: 'sh',
    size: 10,
    modifiedAt: new Date(0).toISOString(),
    isLocked: false,
    isFavorite: false,
    description: null,
  };
}

function queueWith(overrides: Partial<ExeQueue> = {}): ExeQueue {
  return {
    steps: [
      {
        id: 'step-1',
        scriptPath: 'hello.sh',
        argsTemplate: '--name "{{WHO}}"',
        captureKey: 'GREETING',
        x: 60,
        y: 320,
      },
    ],
    variables: [
      { id: 'var-1', key: 'WHO', value: 'Ada Lovelace', x: 40, y: 40 },
      { id: 'var-2', key: 'GREETING', value: '', x: 300, y: 40 },
    ],
    stopOnError: true,
    ...overrides,
  };
}

describe('queue variable helpers', () => {
  it('validates environment-safe variable names', () => {
    expect(isValidVariableKey('RELEASE_TAG')).toBe(true);
    expect(isValidVariableKey('_private2')).toBe(true);
    expect(isValidVariableKey('2fast')).toBe(false);
    expect(isValidVariableKey('has space')).toBe(false);
    expect(isValidVariableKey('')).toBe(false);
    expect(isValidVariableKey('x'.repeat(65))).toBe(false);
  });

  it('extracts unique placeholder refs with flexible whitespace', () => {
    expect(
      extractVariableRefs('--env {{ ENV }} --name "{{name}}" --again {{ENV}} --literal {{ignored-key}}'),
    ).toEqual(['ENV', 'name']);
  });

  it('resolves arguments through parsing and placeholder substitution', () => {
    const args = resolveStepArgs('--name "{{ WHO }}" --env {{ENV}}', {
      WHO: 'Ada Lovelace',
      ENV: 'production',
    });
    expect(args).toEqual(['--name', 'Ada Lovelace', '--env', 'production']);
  });

  it('renames only matching placeholders', () => {
    expect(renamePlaceholderKey('--token {{TOKEN}} --tweak {{TOKEN_2}}', 'TOKEN', 'AUTH_TOKEN')).toBe(
      '--token {{AUTH_TOKEN}} --tweak {{TOKEN_2}}',
    );
  });

  it('builds env maps from valid variables and suggests unique keys', () => {
    expect(envFromVariables(queueWith().variables)).toEqual({ WHO: 'Ada Lovelace', GREETING: '' });
    expect(nextVariableKey(queueWith().variables)).toBe('INPUT_1');
    expect(
      nextVariableKey([
        { id: 'a', key: 'INPUT_1', value: '', x: 0, y: 0 },
        { id: 'b', key: 'INPUT_2', value: '', x: 0, y: 0 },
      ]),
    ).toBe('INPUT_3');
  });
});

describe('normalizeQueue', () => {
  it('returns an empty queue for missing or malformed input', () => {
    expect(normalizeQueue(null)).toEqual({ steps: [], variables: [], stopOnError: true });
    expect(normalizeQueue('nope')).toEqual({ steps: [], variables: [], stopOnError: true });
  });

  it('sanitizes persisted values and recreates capture variables', () => {
    const normalized = normalizeQueue({
      stopOnError: false,
      variables: [
        { id: 'v1', key: 'WHO', value: 'Grace', x: 'bad', y: -20 },
        { id: 'v2', key: 'WHO', value: 'duplicate', x: 1, y: 1 },
        { id: 'v3', key: 'bad key', value: 'x', x: 1, y: 1 },
      ],
      steps: [
        {
          id: 's1',
          scriptPath: 'hello.sh',
          argsTemplate: '{{WHO}}',
          captureKey: 'RESULT',
          x: 100,
          y: 300,
        },
      ],
    });
    expect(normalized.stopOnError).toBe(false);
    expect(normalized.variables.map((variable) => variable.key)).toEqual(['WHO', 'RESULT']);
    expect(normalized.variables[0]).toMatchObject({ id: 'v1', value: 'Grace', y: 0 });
    expect(normalized.steps).toHaveLength(1);
    expect(normalized.steps[0].captureKey).toBe('RESULT');
  });
});

describe('validateQueueForRun', () => {
  const scripts = [script('hello.sh'), script('deploy/release.sh')];

  it('accepts a wired queue with defined variables and capture targets', () => {
    expect(validateQueueForRun(queueWith(), scripts)).toBeNull();
  });

  it('rejects empty queues, missing scripts, and unresolved placeholders', () => {
    expect(validateQueueForRun({ steps: [], variables: [], stopOnError: true }, scripts)).toMatch(
      /at least one script/,
    );
    expect(
      validateQueueForRun(
        queueWith({ steps: [{ ...queueWith().steps[0], scriptPath: 'gone.sh' }] }),
        scripts,
      ),
    ).toMatch(/missing from this workspace/);
    expect(
      validateQueueForRun(
        queueWith({ steps: [{ ...queueWith().steps[0], argsTemplate: '{{UNKNOWN}}' }] }),
        scripts,
      ),
    ).toMatch(/\{\{UNKNOWN\}\}/);
  });

  it('rejects arguments that exceed the backend template limit', () => {
    expect(
      validateQueueForRun(
        queueWith({
          steps: [{ ...queueWith().steps[0], argsTemplate: 'x'.repeat(10_001) }],
        }),
        scripts,
      ),
    ).toMatch(/Arguments for step 1 are too long/);
  });

  it('rejects invalid capture names, duplicate variables, and oversized values', () => {
    expect(
      validateQueueForRun(queueWith({ steps: [{ ...queueWith().steps[0], captureKey: '1BAD' }] }), scripts),
    ).toMatch(/invalid capture/);
    expect(
      validateQueueForRun(
        queueWith({
          variables: [
            ...queueWith().variables,
            { id: 'var-3', key: 'WHO', value: 'again', x: 0, y: 0 },
          ],
        }),
        scripts,
      ),
    ).toMatch(/defined more than once/);
    expect(
      validateQueueForRun(
        queueWith({
          variables: [
            { id: 'var-1', key: 'WHO', value: 'x'.repeat(8_001), x: 0, y: 0 },
            { id: 'var-2', key: 'GREETING', value: '', x: 0, y: 0 },
          ],
        }),
        scripts,
      ),
    ).toMatch(/too long/);
  });
});
