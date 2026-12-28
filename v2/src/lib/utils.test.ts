import { describe, expect, it } from 'vitest';
import {
  extensionLabel,
  formatBytes,
  formatDuration,
  parseArgs,
  parentPath,
  baseName,
  lineCount,
  stripAnsi,
} from './utils';

describe('parseArgs', () => {
  it('splits whitespace separated arguments', () => {
    expect(parseArgs('--verbose --env production')).toEqual([
      '--verbose',
      '--env',
      'production',
    ]);
  });

  it('keeps single and double quoted strings together', () => {
    expect(parseArgs(`"hello world" 'two words' plain`)).toEqual([
      'hello world',
      'two words',
      'plain',
    ]);
  });

  it('supports escapes and empty quoted arguments', () => {
    expect(parseArgs(`one\\ two "" ''`)).toEqual(['one two', '', '']);
    expect(parseArgs(`"say \\"hi\\""`)).toEqual(['say "hi"']);
  });

  it('returns an empty list for blank input', () => {
    expect(parseArgs('   ')).toEqual([]);
  });

  it('handles paths with spaces', () => {
    expect(parseArgs('--target "/tmp/my folder/out"')).toEqual([
      '--target',
      '/tmp/my folder/out',
    ]);
  });
});

describe('formatting helpers', () => {
  it('formats durations across ranges', () => {
    expect(formatDuration(420)).toBe('420ms');
    expect(formatDuration(2400)).toBe('2.40s');
    expect(formatDuration(12_300)).toBe('12.3s');
    expect(formatDuration(75_000)).toBe('1m 15s');
    expect(formatDuration(3_900_000)).toBe('1h 5m');
  });

  it('formats byte sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
  });

  it('derives path and line helpers', () => {
    expect(baseName('deploy/prod/release.sh')).toBe('release.sh');
    expect(parentPath('deploy/prod/release.sh')).toBe('deploy/prod');
    expect(parentPath('hello.sh')).toBe('');
    expect(lineCount('a\nb\nc')).toBe(3);
    expect(lineCount('')).toBe(0);
    expect(extensionLabel('ps1')).toBe('ps1');
  });

  it('strips ANSI color sequences', () => {
    expect(stripAnsi('\x1b[1;32m✓ done\x1b[0m\r\nnext')).toBe('✓ done\nnext');
  });
});
