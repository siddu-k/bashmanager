import { useMemo, type CSSProperties } from 'react';
import { cn } from '../lib/utils';

interface AnsiStyle {
  fg?: string;
  bg?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
}

interface Segment {
  text: string;
  style: AnsiStyle;
}

const FG_BASIC: Record<number, string> = {
  30: '#525252',
  31: '#f87171',
  32: '#4ade80',
  33: '#facc15',
  34: '#60a5fa',
  35: '#c084fc',
  36: '#22d3ee',
  37: '#e5e5e5',
  90: '#737373',
  91: '#fca5a5',
  92: '#86efac',
  93: '#fde047',
  94: '#93c5fd',
  95: '#d8b4fe',
  96: '#67e8f9',
  97: '#fafafa',
};

const BG_BASIC: Record<number, string> = {
  40: '#262626',
  41: '#450a0a',
  42: '#052e16',
  43: '#422006',
  44: '#172554',
  45: '#3b0764',
  46: '#083344',
  47: '#e5e5e5',
  100: '#404040',
  101: '#7f1d1d',
  102: '#14532d',
  103: '#713f12',
  104: '#1e3a8a',
  105: '#581c87',
  106: '#164e63',
  107: '#ffffff',
};

const ESCAPE_RE = /\x1b\][^\x07]*(?:\x07|\x1b\\)|\x1b\[([0-9;?]*)([ -/]*)([@-~])|\x1b[@-_]/g;

function applySgr(codes: number[], current: AnsiStyle): AnsiStyle {
  const next: AnsiStyle = { ...current };
  if (codes.length === 0) codes = [0];
  for (let i = 0; i < codes.length; i += 1) {
    const code = codes[i];
    if (code === 0) {
      return {};
    } else if (code === 1) {
      next.bold = true;
    } else if (code === 2) {
      next.dim = true;
    } else if (code === 3) {
      next.italic = true;
    } else if (code === 4) {
      next.underline = true;
    } else if (code === 9) {
      next.strike = true;
    } else if (code === 22) {
      next.bold = false;
      next.dim = false;
    } else if (code === 23) {
      next.italic = false;
    } else if (code === 24) {
      next.underline = false;
    } else if (code === 29) {
      next.strike = false;
    } else if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) {
      next.fg = FG_BASIC[code];
    } else if (code === 39) {
      next.fg = undefined;
    } else if ((code >= 40 && code <= 47) || (code >= 100 && code <= 107)) {
      next.bg = BG_BASIC[code];
    } else if (code === 49) {
      next.bg = undefined;
    } else if (code === 38 || code === 48) {
      const target = code === 38 ? 'fg' : 'bg';
      if (codes[i + 1] === 5 && i + 2 < codes.length) {
        const idx = codes[i + 2];
        if (idx < 16) {
          const paletteCode = idx < 8 ? 30 + idx : 90 + (idx - 8);
          next[target] = (target === 'fg' ? FG_BASIC : BG_BASIC)[paletteCode];
        } else if (idx < 232) {
          const n = idx - 16;
          const r = Math.floor(n / 36);
          const g = Math.floor((n % 36) / 6);
          const b = n % 6;
          const c = (v: number) => (v === 0 ? 0 : 55 + v * 40);
          next[target] = `rgb(${c(r)}, ${c(g)}, ${c(b)})`;
        } else {
          const gray = 8 + (idx - 232) * 10;
          next[target] = `rgb(${gray}, ${gray}, ${gray})`;
        }
        i += 2;
      } else if (codes[i + 1] === 2 && i + 4 < codes.length) {
        next[target] = `rgb(${Math.min(255, codes[i + 2])}, ${Math.min(255, codes[i + 3])}, ${Math.min(255, codes[i + 4])})`;
        i += 4;
      }
    }
  }
  return next;
}

function parseAnsi(input: string): Segment[] {
  const segments: Segment[] = [];
  const text = input.replace(/\r\n/g, '\n').replace(/\r(?!\n)/g, '');
  let lastIndex = 0;
  let current: AnsiStyle = {};
  ESCAPE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ESCAPE_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index), style: current });
    }
    lastIndex = ESCAPE_RE.lastIndex;
    const finalChar = match[3];
    const params = match[1];
    if (finalChar === 'm' && params !== undefined) {
      const codes = params
        .split(';')
        .map((p) => (p === '' || p === '?' ? 0 : Number.parseInt(p, 10)))
        .filter((n) => Number.isFinite(n));
      current = applySgr(codes, current);
    }
  }
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), style: current });
  }
  return segments;
}

function styleFor(style: AnsiStyle): CSSProperties {
  const css: CSSProperties = {};
  if (style.fg) css.color = style.fg;
  if (style.bg) css.backgroundColor = style.bg;
  if (style.bold) css.fontWeight = 650;
  if (style.dim) css.opacity = 0.62;
  if (style.italic) css.fontStyle = 'italic';
  const decorations: string[] = [];
  if (style.underline) decorations.push('underline');
  if (style.strike) decorations.push('line-through');
  if (decorations.length) css.textDecoration = decorations.join(' ');
  return css;
}

export function AnsiText({ text, className }: { text: string; className?: string }) {
  const segments = useMemo(() => parseAnsi(text), [text]);
  return (
    <pre
      className={cn(
        'selectable m-0 whitespace-pre-wrap break-words font-mono text-[12px] leading-[1.7] text-foreground/90',
        className,
      )}
    >
      {segments.map((segment, index) =>
        segment.style.fg ||
        segment.style.bg ||
        segment.style.bold ||
        segment.style.dim ||
        segment.style.italic ||
        segment.style.underline ||
        segment.style.strike ? (
          <span key={index} style={styleFor(segment.style)}>
            {segment.text}
          </span>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </pre>
  );
}
