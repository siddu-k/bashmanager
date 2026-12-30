import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Play,
  RotateCcw,
  Square,
  SquareTerminal,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAppStore } from '../lib/store';
import { cn, errorMessage, formatDuration, randomId } from '../lib/utils';
import type { RunRecord } from '../types';
import { AnsiText } from './AnsiText';
import { Modal } from './Modal';

export function CommandDialog() {
  const open = useAppStore((state) => state.commandDialogOpen);
  const closeCommandDialog = useAppStore((state) => state.closeCommandDialog);
  const refreshHistory = useAppStore((state) => state.refreshHistory);
  const toast = useAppStore((state) => state.toast);
  const runtime = useAppStore((state) => state.runtime);

  const [command, setCommand] = useState('');
  const [cwd, setCwd] = useState('');
  const [output, setOutput] = useState('');
  const [runId, setRunId] = useState<string | null>(null);
  const [result, setResult] = useState<RunRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const startedAtRef = useRef(0);
  const outputRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setCommand('');
    setCwd('');
    setOutput('');
    setRunId(null);
    setResult(null);
    setError(null);
    setElapsed(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!runId) return;
    const timer = window.setInterval(() => {
      setElapsed(Date.now() - startedAtRef.current);
    }, 100);
    return () => window.clearInterval(timer);
  }, [runId]);

  useEffect(() => {
    const node = outputRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [output]);

  const running = runId !== null;

  const execute = async () => {
    const cmd = command.trim();
    if (!cmd || running) return;
    const id = randomId();
    startedAtRef.current = Date.now();
    setRunId(id);
    setOutput('');
    setResult(null);
    setError(null);
    setElapsed(0);

    try {
      const record = await api.runCommand(
        { runId: id, command: cmd, cwd: cwd.trim() || undefined },
        (event) => {
          if (event.kind === 'output' && event.runId === id) {
            setOutput((current) => current + event.text);
          }
        },
      );
      setOutput(record.output || '');
      setResult(record);
      void refreshHistory();
      if (record.status === 'success') {
        toast('Command finished successfully', 'success');
      } else if (record.status === 'failed') {
        toast(`Command exited with code ${record.exitCode ?? 'unknown'}`, 'error');
      }
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      void refreshHistory();
    } finally {
      setRunId(null);
    }
  };

  const cancel = async () => {
    if (!runId) return;
    try {
      await api.cancelRun(runId);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const statusTone = running
    ? 'running'
    : error
      ? 'failed'
      : result
        ? result.status
        : 'idle';

  return (
    <Modal
      open={open}
      onClose={closeCommandDialog}
      eyebrow="Quick command"
      title="Run a command"
      widthClass="max-w-[640px]"
      closeOnBackdrop={!running}
      footer={
        <>
          <span className="mr-auto hidden items-center gap-1.5 font-mono text-[10px] text-faint sm:flex">
            <span className="text-lime">$</span>
            runs in {runtime?.shell ?? 'the system shell'} · recorded in history
          </span>
          {running ? (
            <button type="button" className="btn btn-danger" onClick={() => void cancel()}>
              <Square size={11} fill="currentColor" />
              Stop
            </button>
          ) : (
            <>
              {result && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setOutput('');
                    setResult(null);
                    setError(null);
                    void execute();
                  }}
                >
                  <RotateCcw size={13} />
                  Run again
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                disabled={!command.trim() || running}
                onClick={() => void execute()}
              >
                {running ? <Loader2 size={14} className="animate-spin-slow" /> : <Play size={13} fill="currentColor" />}
                {running ? 'Running…' : 'Run command'}
              </button>
            </>
          )}
        </>
      }
    >
      <div>
        <label className="field-label" htmlFor="command-input">
          Command
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[13px] text-lime">
            $
          </span>
          <input
            ref={inputRef}
            id="command-input"
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !running) {
                event.preventDefault();
                void execute();
              }
            }}
            disabled={running}
            className="input selectable h-[38px] pl-7 pr-3 font-mono text-[12.5px]"
            placeholder="echo 'hello' && date"
            spellCheck={false}
            autoComplete="off"
          />
        </div>
        <div className="mt-2 flex items-center gap-2">
          <label
            htmlFor="command-cwd"
            className="shrink-0 font-mono text-[10px] uppercase tracking-[0.1em] text-faint"
          >
            Subfolder
          </label>
          <div className="relative min-w-0 flex-1">
            <SquareTerminal
              size={12}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint"
            />
            <input
              id="command-cwd"
              value={cwd}
              onChange={(event) => setCwd(event.target.value)}
              disabled={running}
              className="input h-[30px] selectable pl-8 font-mono text-[11px]"
              placeholder="optional — relative to workspace root"
              spellCheck={false}
              autoComplete="off"
            />
          </div>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-line bg-[#070b09]">
          <div className="flex h-9 items-center justify-between border-b border-line bg-panel-2/60 px-3">
            <span className="mono-label text-[9px]">Output</span>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2 py-[2px] text-[10px] font-medium',
                statusTone === 'running' && 'border-amber/25 bg-amber/10 text-amber',
                statusTone === 'success' && 'border-lime/25 bg-lime/10 text-[#cfe970]',
                statusTone === 'failed' && 'border-coral/25 bg-coral/10 text-[#ff9885]',
                statusTone === 'cancelled' && 'border-amber/20 bg-amber/[0.06] text-amber/80',
                statusTone === 'idle' && 'border-line bg-panel-2 text-faint',
              )}
            >
              {running ? (
                <>
                  <Loader2 size={10} className="animate-spin-slow" /> Running · {formatDuration(elapsed)}
                </>
              ) : error ? (
                <>
                  <AlertTriangle size={10} /> Error
                </>
              ) : result?.status === 'success' ? (
                <>
                  <CheckCircle2 size={10} /> exit 0 · {formatDuration(result.durationMs)}
                </>
              ) : result?.status === 'cancelled' ? (
                <>
                  <Square size={9} /> Cancelled
                </>
              ) : result ? (
                <>
                  <XCircle size={10} /> exit {result.exitCode ?? '—'} · {formatDuration(result.durationMs)}
                </>
              ) : (
                'Waiting'
              )}
            </span>
          </div>
          <div ref={outputRef} className="h-[210px] overflow-y-auto p-3">
            {error ? (
              <p className="selectable whitespace-pre-wrap break-words font-mono text-[11.5px] leading-relaxed text-[#ff9d8a]">
                {error}
              </p>
            ) : output ? (
              <AnsiText text={output} />
            ) : running ? (
              <div className="flex items-center gap-2 py-1 font-mono text-[11.5px] text-muted">
                <Loader2 size={13} className="animate-spin-slow text-lime" />
                Starting…
              </div>
            ) : (
              <div className="flex h-full items-center justify-center text-center font-mono text-[11px] text-faint">
                {result
                  ? 'Command finished with no output.'
                  : 'Output streams here when you run the command.'}
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
