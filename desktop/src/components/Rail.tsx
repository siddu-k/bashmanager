import {
  Activity,
  Command,
  FileCode2,
  History,
  Settings,
  SquareTerminal,
  Workflow,
} from 'lucide-react';
import type { View } from '../types';
import { useAppStore } from '../lib/store';
import { cn } from '../lib/utils';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { BrandMark } from './BrandMark';

const NAV_ITEMS: Array<{
  id: View;
  label: string;
  tooltip?: string;
  icon: typeof FileCode2;
  shortcut: string;
}> = [
  { id: 'scripts', label: 'Scripts', icon: FileCode2, shortcut: '1' },
  { id: 'queue', label: 'Queue', tooltip: 'Exe Queue', icon: Workflow, shortcut: '2' },
  { id: 'terminal', label: 'Terminal', icon: SquareTerminal, shortcut: '3' },
  { id: 'runs', label: 'Runs', icon: History, shortcut: '4' },
  { id: 'insights', label: 'Insights', icon: Activity, shortcut: '5' },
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
    <aside className="flex h-full w-16 shrink-0 flex-col items-center border-r border-border bg-sidebar py-4">
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => setView('scripts')}
            className="rounded-xl outline-none transition-transform hover:scale-[1.03] focus-visible:ring-2 focus-visible:ring-ring active:scale-95"
            aria-label="Go to scripts"
          >
            <BrandMark size={36} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">bashmanager — Scripts</TooltipContent>
      </Tooltip>

      <nav className="mt-6 flex flex-1 flex-col items-center gap-1.5" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const active = view === item.id;
          return (
            <Tooltip key={item.id}>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant={active ? 'secondary' : 'ghost'}
                  size="icon"
                  onClick={() => setView(item.id)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={item.tooltip ?? item.label}
                  className={cn(
                    'relative flex-col gap-1 rounded-xl text-muted-foreground',
                    active && 'bg-secondary text-foreground shadow-sm',
                  )}
                  style={{ width: 44, height: 44 }}
                >
                  {active && (
                    <span className="absolute -left-[11px] top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-foreground" />
                  )}
                  <item.icon className="size-[18px]" />
                  <span className="font-mono text-[8px] font-medium uppercase leading-none tracking-[0.06em]">
                    {item.label}
                  </span>
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right" className="flex items-center gap-2">
                {item.tooltip ?? item.label}
                <Kbd>Ctrl {item.shortcut}</Kbd>
              </TooltipContent>
            </Tooltip>
          );
        })}
      </nav>

      <div className="flex flex-col items-center gap-1.5 pb-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onOpenPalette}
              aria-label="Open command palette"
              className="text-muted-foreground hover:text-foreground"
            >
              <Command className="size-[17px]" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" className="flex items-center gap-2">
            Command palette
            <Kbd>Ctrl K</Kbd>
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={view === 'settings' ? 'secondary' : 'ghost'}
              size="icon"
              onClick={() => setView('settings')}
              aria-label="Settings"
              className={cn(
                'text-muted-foreground hover:text-foreground',
                view === 'settings' && 'bg-secondary text-foreground shadow-sm',
              )}
            >
              <Settings className="size-[17px]" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" className="flex items-center gap-2">
            Settings
            <Kbd>Ctrl 6</Kbd>
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="mt-1 flex cursor-default flex-col items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-success" />
              <span className="font-mono text-[8.5px] font-medium tracking-[0.12em] text-muted-foreground">
                {PLATFORM_LABEL[runtime?.platform ?? ''] ?? 'APP'}
              </span>
            </div>
          </TooltipTrigger>
          <TooltipContent side="right">
            {runtime ? `${runtime.osLabel} · ${runtime.shell}` : 'Loading runtime'}
          </TooltipContent>
        </Tooltip>
      </div>
    </aside>
  );
}
