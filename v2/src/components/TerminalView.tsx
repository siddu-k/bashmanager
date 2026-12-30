import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import {
  AlertTriangle,
  Eraser,
  Loader2,
  RotateCcw,
  SquareTerminal,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAppStore } from '../lib/store';
import { errorMessage } from '../lib/utils';
import type { TerminalSessionInfo } from '../types';

export function TerminalView() {
  const runtime = useAppStore((state) => state.runtime);
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const sessionRef = useRef<string | null>(null);
  const [session, setSession] = useState<TerminalSessionInfo | null>(null);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    setError(null);
    setStarting(true);
    setSession(null);

    const term = new Terminal({
      fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace',
      fontSize: 13,
      lineHeight: 1.38,
      letterSpacing: 0,
      cursorBlink: true,
      cursorStyle: 'bar',
      allowTransparency: true,
      scrollback: 6000,
      theme: {
        background: '#080c0a',
        foreground: '#dfe5da',
        cursor: '#d6f25a',
        cursorAccent: '#080c0a',
        selectionBackground: 'rgba(214, 242, 90, 0.24)',
        black: '#1d2823',
        red: '#ff7356',
        green: '#b8dc72',
        yellow: '#ffb454',
        blue: '#74c7ec',
        magenta: '#c9a0ff',
        cyan: '#5fe0c0',
        white: '#eef1e6',
        brightBlack: '#5f6e65',
        brightRed: '#ff9480',
        brightGreen: '#d6f25a',
        brightYellow: '#ffd089',
        brightBlue: '#9edcff',
        brightMagenta: '#d9b8ff',
        brightCyan: '#8ff5df',
        brightWhite: '#ffffff',
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    termRef.current = term;
    fitRef.current = fit;

    const safeFit = () => {
      try {
        fit.fit();
      } catch {
        // The terminal may be hidden or detached while resizing; the observer retries.
      }
    };
    requestAnimationFrame(safeFit);

    let dataListener: { dispose: () => void } | null = null;

    const sendResize = () => {
      safeFit();
      const sessionId = sessionRef.current;
      if (sessionId && term.cols > 0 && term.rows > 0) {
        void api.terminalResize(sessionId, term.cols, term.rows).catch(() => undefined);
      }
    };

    const resizeObserver = new ResizeObserver(() => {
      window.requestAnimationFrame(sendResize);
    });
    resizeObserver.observe(container);

    (async () => {
      try {
        safeFit();
        const info = await api.terminalOpen(
          { cols: term.cols || 80, rows: term.rows || 24, shell: null, cwd: null },
          (event) => {
            if (event.kind === 'output') {
              term.write(event.data);
            } else if (event.kind === 'exit') {
              if (!disposed) {
                term.write('\r\n\x1b[2m[shell session ended]\x1b[0m\r\n');
              }
            }
          },
        );
        if (disposed) {
          void api.terminalClose(info.sessionId).catch(() => undefined);
          return;
        }
        sessionRef.current = info.sessionId;
        setSession(info);
        setStarting(false);
        sendResize();
        dataListener = term.onData((data) => {
          const sessionId = sessionRef.current;
          if (!sessionId) return;
          void api.terminalWrite(sessionId, data).catch((err) => {
            term.write(`\r\n\x1b[31m${errorMessage(err)}\x1b[0m\r\n`);
          });
        });
        term.focus();
      } catch (err) {
        if (!disposed) {
          setStarting(false);
          setError(errorMessage(err));
        }
      }
    })();

    return () => {
      disposed = true;
      dataListener?.dispose();
      resizeObserver.disconnect();
      const sessionId = sessionRef.current;
      sessionRef.current = null;
      if (sessionId) {
        void api.terminalClose(sessionId).catch(() => undefined);
      }
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [nonce]);

  const clearTerminal = () => {
    termRef.current?.clear();
    termRef.current?.focus();
  };

  const shellLabel = session?.shell ?? runtime?.shell ?? 'shell';
  const cwd = session?.cwd ?? runtime?.workspacePath ?? '';

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[#080b0a]">
      <header className="flex h-[62px] shrink-0 items-center justify-between gap-4 border-b border-line bg-[#0b100e] px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-lime/25 bg-lime/[0.07] text-lime">
            <SquareTerminal size={17} />
          </div>
          <div className="min-w-0">
            <h1 className="text-[14px] font-semibold tracking-[-0.015em] text-ivory">Terminal</h1>
            <div className="mt-0.5 flex items-center gap-1.5 truncate font-mono text-[10px] text-faint">
              <span className="uppercase tracking-[0.1em] text-[#8b9a91]">{shellLabel}</span>
              <span>·</span>
              <span className="truncate" title={cwd}>
                {cwd || 'workspace'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className={
              error
                ? 'mr-1 inline-flex items-center gap-1.5 rounded-full border border-coral/25 bg-coral/[0.07] px-2 py-1 text-[10px] text-[#ff9885]'
                : starting
                  ? 'mr-1 inline-flex items-center gap-1.5 rounded-full border border-amber/25 bg-amber/[0.07] px-2 py-1 text-[10px] text-amber'
                  : 'mr-1 inline-flex items-center gap-1.5 rounded-full border border-lime/20 bg-lime/[0.06] px-2 py-1 text-[10px] text-[#cfe970]'
            }
          >
            <span
              className={
                error
                  ? 'h-1.5 w-1.5 rounded-full bg-coral'
                  : starting
                    ? 'h-1.5 w-1.5 animate-pulse-soft rounded-full bg-amber'
                    : 'h-1.5 w-1.5 rounded-full bg-lime'
              }
            />
            {error ? 'Unavailable' : starting ? 'Starting' : 'Connected'}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={clearTerminal}
            title="Clear terminal viewport"
          >
            <Eraser size={12.5} />
            Clear
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setNonce((value) => value + 1)}
            title="Start a fresh shell session"
          >
            <RotateCcw size={12.5} />
            Restart
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 p-3">
        <div className="relative h-full w-full overflow-hidden rounded-2xl border border-line bg-[#080c0a] shadow-[inset_0_1px_0_rgba(238,241,230,0.035),0_24px_60px_-30px_rgba(0,0,0,0.8)]">
          <div ref={containerRef} className="bm-terminal h-full w-full" />

          {starting && !error && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#080c0a]/80 backdrop-blur-[2px]">
              <div className="flex items-center gap-2.5 text-[12.5px] text-muted">
                <Loader2 size={15} className="animate-spin-slow text-lime" />
                Starting local shell…
              </div>
            </div>
          )}

          {error && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#080c0a]/90 p-6 backdrop-blur-sm">
              <div className="max-w-[380px] text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-coral/25 bg-coral/[0.08] text-coral">
                  <AlertTriangle size={18} />
                </div>
                <h2 className="mt-3.5 text-[16px] font-semibold tracking-[-0.02em] text-ivory">
                  Terminal unavailable
                </h2>
                <p className="selectable mt-2 break-words font-mono text-[11.5px] leading-relaxed text-[#c0a29a]">
                  {error}
                </p>
                <button
                  type="button"
                  className="btn btn-secondary mt-4"
                  onClick={() => setNonce((value) => value + 1)}
                >
                  <RotateCcw size={13} />
                  Try again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <footer className="flex h-9 shrink-0 items-center justify-between border-t border-line px-5 text-[10.5px] text-faint">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0">Local pseudo-terminal</span>
          <span className="text-line-strong">·</span>
          <span className="truncate">Commands run inside your workspace folder.</span>
        </div>
        <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
          <span className="kbd">Ctrl</span>
          <span className="kbd">C</span>
          <span>interrupts</span>
        </div>
      </footer>
    </div>
  );
}
