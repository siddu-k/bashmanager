import {
  Activity,
  Command,
  FileCode2,
  History,
  Settings,
  SquareTerminal,
} from 'lucide-react';
import type { View } from '../types';
import { useAppStore } from '../lib/store';
import { cn } from '../lib/utils';
import { BrandMark } from './BrandMark';

const NAV_ITEMS: Array<{
  id: View;
  label: string;
  icon: typeof FileCode2;
  shortcut: string;
}> = [
  { id: 'scripts', label: 'Scripts', icon: FileCode2, shortcut: '1' },
  { id: 'terminal', label: 'Terminal', icon: SquareTerminal, shortcut: '2' },
  { id: 'runs', label: 'Runs', icon: History, shortcut: '3' },
  { id: 'insights', label: 'Insights', icon: Activity, shortcut: '4' },
];

const PLATFORM_LABEL: Record<string, string> = {
  windows: 'WIN',
  macos: 'MAC',
  linux: 'LNX',
};

export function Rail({ onOpenPalette }: { onOpenPalette: () => void }) {
  const view = useAppStore((state) => state.view);
  const setView = useAppStore((state) => state.setView);
  const runtime = useAppStore((state) => state.runtime);

  return (
    <aside className="flex h-full w-[68px] shrink-0 flex-col items-center border-r border-line bg-[#090d0b] py-4">
      <button
        type="button"
        onClick={() => setView('scripts')}
        className="focus-ring rounded-[14px] transition-transform hover:scale-[1.04] active:scale-95"
        title="bashmanager — Scripts"
        aria-label="Go to scripts"
      >
        <BrandMark size={36} />
      </button>

      <nav className="mt-6 flex flex-1 flex-col items-center gap-1.5" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              title={`${item.label} (Ctrl ${item.shortcut})`}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'group relative flex h-[52px] w-[54px] flex-col items-center justify-center gap-1 rounded-[13px] transition-all duration-150',
                active
                  ? 'bg-lime text-[#111706] shadow-[0_10px_26px_-12px_rgba(214,242,90,0.55)]'
                  : 'text-[#74847b] hover:bg-white/[0.05] hover:text-ivory',
              )}
            >
              {active && (
                <span className="absolute -left-[7px] top-1/2 h-5 w-[2.5px] -translate-y-1/2 rounded-r-full bg-lime" />
              )}
              <item.icon size={18} strokeWidth={active ? 2.25 : 1.8} />
              <span className="font-mono text-[8px] font-medium uppercase tracking-[0.07em]">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="flex flex-col items-center gap-2 pb-1">
        <button
          type="button"
          className="icon-btn focus-ring"
          onClick={onOpenPalette}
          title="Command palette (Ctrl K)"
          aria-label="Open command palette"
        >
          <Command size={17} />
        </button>
        <button
          type="button"
          className={cn(
            'icon-btn focus-ring',
            view === 'settings' && 'is-active',
          )}
          onClick={() => setView('settings')}
          title="Settings"
          aria-label="Settings"
        >
          <Settings size={17} />
        </button>
        <div
          className="mt-1 flex flex-col items-center gap-1.5"
          title={runtime ? `${runtime.osLabel} · ${runtime.shell}` : undefined}
        >
          <span className="h-1.5 w-1.5 rounded-full bg-lime/80 shadow-[0_0_8px_rgba(214,242,90,0.6)]" />
          <span className="font-mono text-[8.5px] font-medium tracking-[0.12em] text-faint">
            {PLATFORM_LABEL[runtime?.platform ?? ''] ?? 'APP'}
          </span>
        </div>
      </div>
    </aside>
  );
}
