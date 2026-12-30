import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  Loader2,
  Lock,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { DEFAULT_PANEL_SIZES, useAppStore } from '../lib/store';
import { cn, copyText, errorMessage } from '../lib/utils';
import type { ScriptMeta } from '../types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { ResizeHandle } from './ResizeHandle';

function categoryLabel(category: string): string {
  return category === '' ? 'Root' : category;
}

function ScriptRow({
  script,
  selected,
  onSelect,
  onContextMenu,
}: {
  script: ScriptMeta;
  selected: boolean;
  onSelect: () => void;
  onContextMenu: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      onContextMenu={onContextMenu}
      data-script-path={script.path}
      title={script.description ? `${script.path} - ${script.description}` : script.path}
      className={cn(
        'group flex h-8 w-full items-center gap-2 rounded-md border px-2 text-left transition-colors duration-150',
        selected
          ? 'border-border bg-secondary/70 text-foreground shadow-sm'
          : 'border-transparent text-foreground/85 hover:bg-muted/40 hover:text-foreground',
      )}
    >
      <span
        className={cn(
          'flex h-5 w-5 shrink-0 items-center justify-center rounded border font-mono text-[8px] font-semibold uppercase leading-none',
          selected
            ? 'border-border bg-background text-foreground'
            : 'border-border/70 bg-muted/30 text-muted-foreground',
        )}
      >
        {script.extension.slice(0, 3)}
      </span>
      <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium tracking-[-0.01em]">
        {script.name}
      </span>
      {script.isFavorite && (
        <Star size={10.5} className="shrink-0 fill-foreground text-foreground" />
      )}
      {script.isLocked && <Lock size={10.5} className="shrink-0 text-warning" />}
    </button>
  );
}

export function LibraryPanel() {
  const scripts = useAppStore((state) => state.scripts);
  const folders = useAppStore((state) => state.folders);
  const selectedPath = useAppStore((state) => state.selectedPath);
  const search = useAppStore((state) => state.search);
  const setSearch = useAppStore((state) => state.setSearch);
  const categoryFilter = useAppStore((state) => state.categoryFilter);
  const setCategoryFilter = useAppStore((state) => state.setCategoryFilter);
  const selectScript = useAppStore((state) => state.selectScript);
  const openNewScript = useAppStore((state) => state.openNewScript);
  const openNewFolder = useAppStore((state) => state.openNewFolder);
  const libraryWidth = useAppStore((state) => state.libraryWidth);
  const setLibraryWidth = useAppStore((state) => state.setLibraryWidth);
  const runtime = useAppStore((state) => state.runtime);
  const requestDelete = useAppStore((state) => state.requestDelete);
  const toast = useAppStore((state) => state.toast);
  const searchRef = useRef<HTMLInputElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  const [openingFolder, setOpeningFolder] = useState(false);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [contextMenu, setContextMenu] = useState<{
    path: string;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    contextMenuRef.current?.focus({ preventScroll: true });
    const close = () => setContextMenu(null);
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && contextMenuRef.current?.contains(target)) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [contextMenu]);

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
    const names = new Set<string>(folders);
    for (const script of scripts) {
      names.add(script.category);
    }
    const entries = [...names].map((name) => ({
      name,
      count: scripts.filter((script) =>
        name === ''
          ? script.category === ''
          : script.category === name || script.category.startsWith(`${name}/`),
      ).length,
    }));
    entries.sort((a, b) => {
      if (a.name === '') return -1;
      if (b.name === '') return 1;
      return a.name.localeCompare(b.name);
    });
    return entries;
  }, [folders, scripts]);

  const favoriteCount = useMemo(
    () => scripts.filter((script) => script.isFavorite).length,
    [scripts],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return scripts.filter((script) => {
      if (categoryFilter === 'favorites' && !script.isFavorite) return false;
      if (categoryFilter.startsWith('cat:')) {
        const folder = categoryFilter.slice(4);
        if (folder === '') {
          if (script.category !== '') return false;
        } else if (script.category !== folder && !script.category.startsWith(`${folder}/`)) {
          return false;
        }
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

  const query = search.trim().toLowerCase();
  const selectedFolder = categoryFilter.startsWith('cat:') ? categoryFilter.slice(4) : null;

  const folderNames = useMemo(() => {
    const names = new Set<string>(folders);
    for (const script of scripts) {
      if (script.category) names.add(script.category);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [folders, scripts]);

  const folderGroups = useMemo(() => {
    if (selectedFolder === '') return [];
    return folderNames
      .filter((folder) => {
        const direct = filtered.filter((script) => script.category === folder);
        if (selectedFolder) {
          return folder === selectedFolder || folder.startsWith(`${selectedFolder}/`);
        }
        if (query) {
          return direct.length > 0 || folder.toLowerCase().includes(query);
        }
        if (categoryFilter === 'favorites') {
          return direct.length > 0;
        }
        return true;
      })
      .map((folder) => {
        const direct = filtered.filter((script) => script.category === folder);
        const total = filtered.filter(
          (script) => script.category === folder || script.category.startsWith(`${folder}/`),
        ).length;
        return { folder, scripts: direct, total };
      });
  }, [folderNames, filtered, selectedFolder, query, categoryFilter]);

  const rootScripts = useMemo(
    () => filtered.filter((script) => script.category === ''),
    [filtered],
  );

  const toggleFolder = (folder: string) => {
    setCollapsedFolders((current) => ({ ...current, [folder]: !current[folder] }));
  };

  const openWorkspaceFolder = async () => {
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

  const openScriptContextMenu = (
    script: ScriptMeta,
    event: ReactMouseEvent<HTMLButtonElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const menuWidth = 208;
    const menuHeight = 112;
    const x = Math.min(Math.max(8, event.clientX), window.innerWidth - menuWidth - 8);
    const y = Math.min(Math.max(8, event.clientY), window.innerHeight - menuHeight - 8);
    setContextMenu({ path: script.path, x, y });
  };

  const copyScriptPath = async (path: string) => {
    const ok = await copyText(path);
    toast(ok ? 'Path copied to clipboard' : 'Could not access the clipboard', ok ? 'success' : 'error');
  };

  const filterClass = (active: boolean) =>
    cn(
      'group flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors',
      active
        ? 'bg-secondary font-medium text-foreground'
        : 'text-muted-foreground hover:bg-muted/40 hover:text-foreground',
    );

  const hasResults = rootScripts.length > 0 || folderGroups.length > 0;

  return (
    <aside
      className="relative flex h-full shrink-0 flex-col border-r border-border bg-background"
      style={{ width: libraryWidth }}
    >
      <div className="px-5 pb-4 pt-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-semibold leading-none tracking-[-0.03em] text-foreground">
              Library
            </h1>
            <p className="mt-2 text-[12px] text-muted-foreground">
              {scripts.length === 0
                ? folders.length > 0
                  ? `${folders.length} folder${folders.length === 1 ? '' : 's'} ready`
                  : 'No scripts yet'
                : `${scripts.length} script${scripts.length === 1 ? '' : 's'} in this workspace`}
            </p>
          </div>
          <Badge
            variant="outline"
            className="mb-0.5 font-mono text-[10px] font-normal text-muted-foreground"
          >
            {scripts.length.toString().padStart(2, '0')}
          </Badge>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <Button className="h-9 min-w-0 flex-1 justify-between" onClick={() => openNewScript()}>
            <span className="flex items-center gap-2">
              <Plus className="size-4" />
              New script
            </span>
            <Kbd className="bg-primary-foreground/10 text-primary-foreground/70">N</Kbd>
          </Button>
          <Button
            variant="outline"
            className="h-9 shrink-0 px-2.5"
            onClick={openNewFolder}
            title="New folder"
            aria-label="New folder"
          >
            <FolderPlus className="size-4" />
            Folder
          </Button>
        </div>

        <div className="relative mt-3">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={searchRef}
            id="library-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search scripts and folders…"
            className="h-9 pl-8 pr-8 text-xs md:text-xs"
            spellCheck={false}
            autoComplete="off"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Clear search"
            >
              <X size={12} />
            </button>
          ) : (
            <Kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2">/</Kbd>
          )}
        </div>
      </div>

      <div className="px-3">
        <div className="mono-label px-2 pb-1.5">Collections</div>
        <div className="max-h-[min(182px,28vh)] space-y-0.5 overflow-y-auto pr-1">
          <button
            type="button"
            className={filterClass(categoryFilter === 'all')}
            onClick={() => setCategoryFilter('all')}
          >
            <span className="flex items-center gap-2">
              <Layers
                size={14}
                className={categoryFilter === 'all' ? 'text-foreground' : 'text-muted-foreground'}
              />
              All scripts
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">{scripts.length}</span>
          </button>
          <button
            type="button"
            className={filterClass(categoryFilter === 'favorites')}
            onClick={() => setCategoryFilter('favorites')}
          >
            <span className="flex items-center gap-2">
              <Star
                size={14}
                className={
                  categoryFilter === 'favorites'
                    ? 'fill-foreground text-foreground'
                    : 'text-muted-foreground'
                }
              />
              Favorites
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">{favoriteCount}</span>
          </button>
          {categories.map(({ name, count }) => {
            const value = `cat:${name}`;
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
                    size={14}
                    className={cn('shrink-0', active ? 'text-foreground' : 'text-muted-foreground')}
                  />
                  <span className="truncate">{categoryLabel(name)}</span>
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <Separator className="mx-5 my-3 w-auto" />

      <div className="flex items-center justify-between px-5 pb-2">
        <span className="mono-label">Scripts</span>
        <div className="flex items-center gap-2">
          {folders.length > 0 && (
            <span className="font-mono text-[10px] text-muted-foreground">
              {folders.length} folder{folders.length === 1 ? '' : 's'}
            </span>
          )}
          <span className="font-mono text-[10px] text-muted-foreground">{filtered.length}</span>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        {!hasResults ? (
          <div className="mx-2 mt-2 rounded-xl border border-dashed border-border px-4 py-7 text-center">
            <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-secondary/50 text-muted-foreground">
              <Search size={15} />
            </div>
            <p className="mt-3 text-[12.5px] font-medium text-foreground">
              {scripts.length === 0 && folders.length === 0 ? 'No scripts yet' : 'Nothing matches'}
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">
              {scripts.length === 0 && folders.length === 0
                ? 'Create your first folder or script to get started.'
                : 'Try another search or clear the active filter.'}
            </p>
            {scripts.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            {rootScripts.map((script) => (
              <ScriptRow
                key={script.path}
                script={script}
                selected={script.path === selectedPath}
                onSelect={() => void selectScript(script.path)}
                onContextMenu={(event) => openScriptContextMenu(script, event)}
              />
            ))}
            {folderGroups.map(({ folder, scripts: folderScripts, total }) => {
              const collapsed = Boolean(collapsedFolders[folder]);
              return (
                <div key={folder} className="rounded-lg">
                  <div className="flex items-center gap-0.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-muted/40">
                    <button
                      type="button"
                      onClick={() => toggleFolder(folder)}
                      aria-expanded={!collapsed}
                      className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      {collapsed ? (
                        <ChevronRight size={12} className="shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronDown size={12} className="shrink-0 text-muted-foreground" />
                      )}
                      {collapsed ? (
                        <Folder size={14} className="shrink-0 text-muted-foreground" />
                      ) : (
                        <FolderOpen size={14} className="shrink-0 text-muted-foreground" />
                      )}
                      <span className="truncate text-[12.5px] font-medium text-foreground/90">
                        {folder}
                      </span>
                      <span className="ml-auto pl-1 font-mono text-[10px] text-muted-foreground">
                        {total}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openNewScript(folder)}
                      title={`New script in ${folder}`}
                      aria-label={`New script in ${folder}`}
                      className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                  {!collapsed &&
                    (folderScripts.length > 0 ? (
                      <div className="ml-3 mt-0.5 space-y-1 border-l border-border/70 pl-2">
                        {folderScripts.map((script) => (
                          <ScriptRow
                            key={script.path}
                            script={script}
                            selected={script.path === selectedPath}
                            onSelect={() => void selectScript(script.path)}
                            onContextMenu={(event) => openScriptContextMenu(script, event)}
                          />
                        ))}
                      </div>
                    ) : total === 0 ? (
                      <div className="ml-6 mt-0.5 pb-1 pr-2 text-[11px] text-muted-foreground/80">
                        Empty — use + to add a script
                      </div>
                    ) : null)}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-border bg-card/30 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1" title={runtime?.workspacePath}>
            <div className="mono-label text-[9px]">Workspace</div>
            <div className="mt-1 truncate font-mono text-[10.5px] text-muted-foreground">
              {runtime?.workspacePath ?? '—'}
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            className="shrink-0 text-muted-foreground"
            onClick={() => void openWorkspaceFolder()}
            disabled={openingFolder}
            title="Open workspace folder"
            aria-label="Open workspace folder"
          >
            {openingFolder ? (
              <Loader2 className="animate-spin" />
            ) : (
              <FolderOpen className="size-4" />
            )}
          </Button>
        </div>
      </div>

      <ResizeHandle
        orientation="vertical"
        label="Resize library panel"
        className="right-[-3px]"
        onDrag={(delta) => setLibraryWidth(useAppStore.getState().libraryWidth + delta)}
        onDoubleClick={() => setLibraryWidth(DEFAULT_PANEL_SIZES.libraryWidth)}
      />

      {contextMenu &&
        createPortal(
          <div
            ref={contextMenuRef}
            role="menu"
            aria-label="Script actions"
            tabIndex={-1}
            className="fixed z-[90] w-[200px] overflow-hidden rounded-lg border border-border bg-card p-1 text-foreground shadow-2xl outline-none"
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onContextMenu={(event) => event.preventDefault()}
          >
            <div
              className="truncate px-2.5 pb-1.5 pt-1 font-mono text-[10px] text-muted-foreground"
              title={contextMenu.path}
            >
              {contextMenu.path}
            </div>
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
              onClick={() => {
                const path = contextMenu.path;
                setContextMenu(null);
                void copyScriptPath(path);
              }}
            >
              <Copy size={12.5} className="shrink-0 text-muted-foreground" />
              Copy path
            </button>
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] text-destructive transition-colors hover:bg-destructive/10 focus-visible:bg-destructive/10 focus-visible:outline-none"
              onClick={() => {
                const path = contextMenu.path;
                setContextMenu(null);
                requestDelete(path);
              }}
            >
              <Trash2 size={12.5} className="shrink-0" />
              Delete script
            </button>
          </div>,
          document.body,
        )}
    </aside>
  );
}
