import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CornerDownLeft,
  FileCode2,
  History,
  Lock,
  PanelRight,
  Play,
  Plus,
  Save,
  Search,
  Settings,
  SquareTerminal,
  Star,
  Command as CommandIcon,
  Workflow,
} from 'lucide-react';
import { useAppStore } from '../lib/store';
import { cn } from '../lib/utils';
import type { View } from '../types';

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  keywords?: string;
  icon: typeof FileCode2;
  iconClass?: string;
  run: () => void;
}

const VIEW_ICONS: Record<View, typeof FileCode2> = {
  scripts: FileCode2,
  queue: Workflow,
  terminal: SquareTerminal,
  runs: History,
  insights: Activity,
  settings: Settings,
};

const VIEW_LABELS: Record<View, string> = {
  scripts: 'Go to scripts',
  queue: 'Go to Exe Queue',
  terminal: 'Go to terminal',
  runs: 'Go to run history',
  insights: 'Go to insights',
  settings: 'Go to settings',
};

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const state = useAppStore.getState();
    const list: PaletteItem[] = [];

    (Object.keys(VIEW_LABELS) as View[]).forEach((view) => {
      list.push({
        id: `view-${view}`,
        group: 'Navigate',
        label: VIEW_LABELS[view],
        keywords: `view page ${view}`,
        icon: VIEW_ICONS[view],
        iconClass: 'text-sky',
        run: () => state.setView(view),
      });
    });

    list.push(
      {
        id: 'action-new-script',
        group: 'Actions',
        label: 'New script…',
        keywords: 'create file add',
        icon: Plus,
        iconClass: 'text-lime',
        run: () => {
          state.setView('scripts');
          state.openNewScript();
        },
      },
      {
        id: 'action-run-command',
        group: 'Actions',
        label: 'Run a quick command…',
        keywords: 'shell execute one-off terminal',
        icon: SquareTerminal,
        iconClass: 'text-lime',
        run: () => state.openCommandDialog(),
      },
      {
        id: 'action-run-queue',
        group: 'Actions',
        label: 'Run Exe Queue',
        keywords: 'queue batch sequence execute scripts canvas wireframe',
        icon: Workflow,
        iconClass: 'text-info',
        run: () => {
          state.setView('queue');
          void state.runQueue();
        },
      },
    );

    if (state.detail) {
      list.push(
        {
          id: 'action-save',
          group: 'Current script',
          label: 'Save script',
          hint: 'Ctrl S',
          keywords: 'write persist',
          icon: Save,
          run: () => void state.saveCurrent(),
        },
        {
          id: 'action-run',
          group: 'Current script',
          label: 'Run current script',
          hint: 'Ctrl ↵',
          keywords: 'execute play',
          icon: Play,
          run: () => {
            state.setView('scripts');
            void state.runCurrent();
          },
        },
        {
          id: 'action-favorite',
          group: 'Current script',
          label: state.detail.meta.isFavorite ? 'Remove from favorites' : 'Add to favorites',
          keywords: 'star pin',
          icon: Star,
          run: () => void state.toggleFavorite(state.detail!.meta.path),
        },
        {
          id: 'action-lock',
          group: 'Current script',
          label: state.detail.meta.isLocked
            ? 'Remove password lock…'
            : 'Lock script with a password…',
          keywords: 'protect security password',
          icon: Lock,
          run: () =>
            state.detail!.meta.isLocked
              ? state.requestRemoveLock(state.detail!.meta.path)
              : state.openLockDialog(state.detail!.meta.path),
        },
        {
          id: 'action-rename',
          group: 'Current script',
          label: 'Rename or move script…',
          keywords: 'path move',
          icon: FileCode2,
          run: () => state.openRenameDialog(state.detail!.meta.path),
        },
        {
          id: 'action-inspector',
          group: 'Actions',
          label: 'Toggle inspector',
          hint: 'Ctrl B',
          keywords: 'sidebar panel',
          icon: PanelRight,
          run: () => state.toggleInspector(),
        },
      );
    }

    state.scripts
      .slice()
      .sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite) || a.path.localeCompare(b.path))
      .forEach((script) => {
        list.push({
          id: `script-${script.path}`,
          group: 'Scripts',
          label: script.path,
          hint: script.description ?? undefined,
          keywords: `${script.name} ${script.category} ${script.extension} script`,
          icon: script.isLocked ? Lock : FileCode2,
          iconClass: script.isLocked ? 'text-amber' : 'text-lime',
          run: () => {
            state.setView('scripts');
            void state.selectScript(script.path);
          },
        });
      });

    return list;
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    const terms = q.split(/\s+/);
    return items.filter((item) => {
      const haystack = `${item.label} ${item.group} ${item.keywords ?? ''} ${item.hint ?? ''}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const node = listRef.current?.querySelector(`[data-index="${activeIndex}"]`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  if (!open) return null;

  const runItem = (item: PaletteItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  let lastGroup = '';

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="modal-card max-w-[580px] overflow-hidden"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={15} className="shrink-0 text-faint" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActiveIndex((index) => (filtered.length === 0 ? 0 : (index + 1) % filtered.length));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveIndex((index) =>
                  filtered.length === 0 ? 0 : (index - 1 + filtered.length) % filtered.length,
                );
              } else if (event.key === 'Enter') {
                event.preventDefault();
                runItem(filtered[activeIndex]);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              }
            }}
            placeholder="Type a command or search scripts…"
            className="h-[50px] min-w-0 flex-1 bg-transparent text-[13.5px] text-ivory outline-none placeholder:text-faint"
            spellCheck={false}
            autoComplete="off"
          />
          <span className="kbd shrink-0">Esc</span>
        </div>

        <div ref={listRef} className="max-h-[min(430px,52vh)] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
              <CommandIcon size={18} className="text-faint" />
              <p className="mt-2.5 text-[12.5px] text-muted">No matching commands</p>
              <p className="mt-1 text-[11px] text-faint">Try a script name or another action.</p>
            </div>
          ) : (
            filtered.map((item, index) => {
              const showGroup = item.group !== lastGroup;
              lastGroup = item.group;
              const active = index === activeIndex;
              return (
                <div key={item.id}>
                  {showGroup && (
                    <div className="mono-label px-2.5 pb-1 pt-2.5 text-[9px] first:pt-1">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    data-index={index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => runItem(item)}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition-colors',
                      active ? 'bg-panel-4 text-ivory' : 'text-[#b9c4bc]',
                    )}
                  >
                    <item.icon size={14} className={cn('shrink-0', item.iconClass ?? 'text-faint')} />
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">
                      {item.label}
                    </span>
                    {item.hint && (
                      <span className="hidden max-w-[190px] shrink-0 truncate font-mono text-[10px] text-faint sm:inline">
                        {item.hint}
                      </span>
                    )}
                    {active && (
                      <CornerDownLeft size={12} className="shrink-0 text-faint" />
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line bg-panel-2/50 px-3.5 py-2 text-[10px] text-faint">
          <div className="flex items-center gap-2.5">
            <span className="flex items-center gap-1">
              <span className="kbd">↑</span>
              <span className="kbd">↓</span>
              navigate
            </span>
            <span className="flex items-center gap-1">
              <span className="kbd">↵</span>
              select
            </span>
          </div>
          <span className="font-mono">bashmanager</span>
        </div>
      </div>
    </div>
  );
}
