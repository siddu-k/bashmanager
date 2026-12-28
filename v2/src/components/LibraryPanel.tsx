import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Folder,
  FolderOpen,
  Layers,
  Lock,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAppStore } from '../lib/store';
import { cn, errorMessage } from '../lib/utils';
import type { ScriptMeta } from '../types';

const EXT_COLORS: Record<string, string> = {
  sh: 'text-lime border-lime/25 bg-lime/[0.07]',
  bash: 'text-lime border-lime/25 bg-lime/[0.07]',
  zsh: 'text-sky border-sky/25 bg-sky/[0.07]',
  fish: 'text-mint border-mint/25 bg-mint/[0.07]',
  ps1: 'text-sky border-sky/25 bg-sky/[0.07]',
  bat: 'text-amber border-amber/25 bg-amber/[0.07]',
  cmd: 'text-amber border-amber/25 bg-amber/[0.07]',
};

function categoryLabel(category: string): string {
  return category === '' ? 'Root' : category;
}

function ScriptRow({
  script,
  selected,
  onSelect,
}: {
  script: ScriptMeta;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      data-script-path={script.path}
      className={cn(
        'group flex w-full items-center gap-2.5 rounded-[11px] border px-2.5 py-2.5 text-left transition-all duration-150',
        selected
          ? 'border-line-strong bg-panel-3 shadow-[inset_0_1px_0_rgba(238,241,230,0.04)]'
          : 'border-transparent hover:border-line hover:bg-panel-2/70',
      )}
    >
      <span
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border font-mono text-[9px] font-semibold uppercase tracking-[0.02em]',
          EXT_COLORS[script.extension] ?? 'border-line bg-panel-2 text-muted',
          selected && 'ring-1 ring-inset ring-white/[0.06]',
        )}
      >
        {script.extension.slice(0, 3)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span
            className={cn(
              'truncate text-[13px] font-medium tracking-[-0.01em]',
              selected ? 'text-ivory' : 'text-[#d5dbd0] group-hover:text-ivory',
            )}
          >
            {script.name}
          </span>
          {script.isFavorite && (
            <Star size={10.5} className="shrink-0 fill-lime text-lime" />
          )}
          {script.isLocked && <Lock size={10.5} className="shrink-0 text-amber" />}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 truncate font-mono text-[10px] text-faint">
          <span className="truncate">{categoryLabel(script.category)}</span>
          {script.description && (
            <>
              <span className="h-0.5 w-0.5 shrink-0 rounded-full bg-faint" />
              <span className="truncate font-sans text-[11px] text-[#6f8077]">
                {script.description}
              </span>
            </>
          )}
        </span>
      </span>
    </button>
  );
}

export function LibraryPanel() {
  const scripts = useAppStore((state) => state.scripts);
  const selectedPath = useAppStore((state) => state.selectedPath);
  const search = useAppStore((state) => state.search);
  const setSearch = useAppStore((state) => state.setSearch);
  const categoryFilter = useAppStore((state) => state.categoryFilter);
  const setCategoryFilter = useAppStore((state) => state.setCategoryFilter);
  const selectScript = useAppStore((state) => state.selectScript);
  const openNewScript = useAppStore((state) => state.openNewScript);
  const runtime = useAppStore((state) => state.runtime);
  const toast = useAppStore((state) => state.toast);
  const searchRef = useRef<HTMLInputElement>(null);

  const [openingFolder, setOpeningFolder] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const script of scripts) {
      counts.set(script.category, (counts.get(script.category) ?? 0) + 1);
    }
    return [...counts.entries()].sort(([a], [b]) => {
      if (a === '') return -1;
      if (b === '') return 1;
      return a.localeCompare(b);
    });
  }, [scripts]);

  const favoriteCount = useMemo(
    () => scripts.filter((script) => script.isFavorite).length,
    [scripts],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return scripts.filter((script) => {
      if (categoryFilter === 'favorites' && !script.isFavorite) return false;
      if (categoryFilter.startsWith('cat:') && script.category !== categoryFilter.slice(4)) {
        return false;
      }
      if (!query) return true;
      return (
        script.name.toLowerCase().includes(query) ||
        script.path.toLowerCase().includes(query) ||
        (script.description ?? '').toLowerCase().includes(query) ||
        script.category.toLowerCase().includes(query)
      );
    });
  }, [scripts, search, categoryFilter]);

  const openFolder = async () => {
    if (openingFolder) return;
    setOpeningFolder(true);
    try {
      await api.openWorkspaceFolder();
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setOpeningFolder(false);
    }
  };

  const filterClass = (active: boolean) =>
    cn(
      'group flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-[7px] text-left text-[12.5px] transition-colors',
      active
        ? 'bg-white/[0.065] font-medium text-ivory'
        : 'text-muted hover:bg-white/[0.035] hover:text-ivory',
    );

  return (
    <aside className="flex h-full w-[296px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="px-5 pb-4 pt-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-[24px] font-semibold leading-none tracking-[-0.035em] text-ivory">
              Library
            </h1>
            <p className="mt-2 text-[12px] text-[#7c8c83]">
              {scripts.length === 0
                ? 'No scripts yet'
                : `${scripts.length} script${scripts.length === 1 ? '' : 's'} in this workspace`}
            </p>
          </div>
          <span className="mb-0.5 rounded-full border border-line bg-panel-2 px-2 py-0.5 font-mono text-[10px] text-faint">
            {scripts.length.toString().padStart(2, '0')}
          </span>
        </div>

        <button
          type="button"
          onClick={openNewScript}
          className="btn btn-primary mt-4 w-full"
        >
          <Plus size={15} strokeWidth={2.4} />
          New script
          <span className="ml-auto rounded-[5px] bg-black/15 px-1.5 py-0.5 font-mono text-[9.5px] font-medium">
            N
          </span>
        </button>

        <div className="relative mt-3">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
          />
          <input
            ref={searchRef}
            id="library-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search scripts…"
            className="input h-[35px] pl-8 pr-8 text-[12.5px]"
            spellCheck={false}
            autoComplete="off"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-faint hover:bg-white/5 hover:text-ivory"
              aria-label="Clear search"
            >
              <X size={12} />
            </button>
          ) : (
            <span className="kbd pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2">
              /
            </span>
          )}
        </div>
      </div>

      <div className="px-3">
        <div className="mono-label px-2 pb-1.5">Collections</div>
        <div className="space-y-0.5">
          <button
            type="button"
            className={filterClass(categoryFilter === 'all')}
            onClick={() => setCategoryFilter('all')}
          >
            <span className="flex items-center gap-2">
              <Layers size={13.5} className={categoryFilter === 'all' ? 'text-lime' : ''} />
              All scripts
            </span>
            <span className="font-mono text-[10px] text-faint">{scripts.length}</span>
          </button>
          <button
            type="button"
            className={filterClass(categoryFilter === 'favorites')}
            onClick={() => setCategoryFilter('favorites')}
          >
            <span className="flex items-center gap-2">
              <Star
                size={13.5}
                className={categoryFilter === 'favorites' ? 'fill-lime text-lime' : ''}
              />
              Favorites
            </span>
            <span className="font-mono text-[10px] text-faint">{favoriteCount}</span>
          </button>
          {categories.map(([category, count]) => {
            const value = `cat:${category}`;
            const active = categoryFilter === value;
            return (
              <button
                key={value}
                type="button"
                className={filterClass(active)}
                onClick={() => setCategoryFilter(value)}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Folder
                    size={13.5}
                    className={cn('shrink-0', active ? 'text-lime' : 'text-faint')}
                  />
                  <span className="truncate">{categoryLabel(category)}</span>
                </span>
                <span className="font-mono text-[10px] text-faint">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mx-5 my-3 h-px bg-line" />

      <div className="flex items-center justify-between px-5 pb-2">
        <span className="mono-label">Scripts</span>
        <span className="font-mono text-[10px] text-faint">{filtered.length}</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        {filtered.length === 0 ? (
          <div className="mx-2 mt-2 rounded-xl border border-dashed border-line-strong px-4 py-7 text-center">
            <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-panel-2 text-faint">
              <Search size={15} />
            </div>
            <p className="mt-3 text-[12.5px] font-medium text-ivory">
              {scripts.length === 0 ? 'No scripts yet' : 'Nothing matches'}
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-faint">
              {scripts.length === 0
                ? 'Create your first script to get started.'
                : 'Try another search or clear the active filter.'}
            </p>
            {scripts.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm mt-3"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-1">
            {filtered.map((script) => (
              <ScriptRow
                key={script.path}
                script={script}
                selected={script.path === selectedPath}
                onSelect={() => void selectScript(script.path)}
              />
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-line bg-[#0a0f0d] px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1" title={runtime?.workspacePath}>
            <div className="mono-label text-[9px]">Workspace</div>
            <div className="mt-1 truncate font-mono text-[10.5px] text-[#8d9c93]">
              {runtime?.workspacePath ?? '—'}
            </div>
          </div>
          <button
            type="button"
            className="icon-btn h-7 w-7 shrink-0"
            onClick={() => void openFolder()}
            title="Open workspace folder"
            aria-label="Open workspace folder"
          >
            <FolderOpen size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}
