# Architecture

This document describes how bashmanager is put together: the process model, frontend and backend modules, how commands and data flow through the app, and where the security boundaries are.

## Overview

bashmanager is a single-window [Tauri 2](https://v2.tauri.app/) desktop application. It has two runtime layers:

| Layer | Location | Responsibility |
| --- | --- | --- |
| Frontend | `desktop/src/` | React UI, editor, terminal rendering, state management, browser-preview mock backend |
| Backend | `desktop/src-tauri/src/` | Filesystem workspace access, process execution, PTY terminals, SQLite persistence, password hashing |

The frontend never opens files, spawns processes, or touches SQLite directly. It calls typed Rust commands over Tauri's IPC bridge. Long-running operations (script runs and terminal sessions) stream events back over Tauri `Channel`s.

There is no HTTP server, no background daemon, and no outbound network access.

```mermaid
flowchart LR
    subgraph WebView["Tauri WebView (desktop/src)"]
        UI["React views and components"]
        Store["Zustand store"]
        API["lib/api.ts"]
        UI <--> Store
        Store <--> API
    end

    subgraph Rust["Rust core (desktop/src-tauri/src)"]
        Cmd["commands.rs<br/>Tauri command handlers"]
        WS["workspace.rs<br/>scan, validate, detect shells"]
        Run["runner.rs<br/>spawn, stream, cancel"]
        Term["terminal.rs<br/>portable-pty sessions"]
        DB["db.rs<br/>SQLite"]
        Sec["security.rs<br/>Argon2id"]
        Cmd --> WS
        Cmd --> Run
        Cmd --> Term
        Cmd --> DB
        Cmd --> Sec
    end

    API -- "invoke()" --> Cmd
    Cmd -- "Channel events" --> API
    WS --> Workspace["Local workspace folder<br/>(plain script files)"]
    DB --> SQLite["bashmanager.sqlite3<br/>in app data dir"]
    Run --> Shell["Shell / script process"]
    Term --> PTY["Interactive shell PTY"]
```

## Startup

1. Tauri starts the Rust process. The single-instance plugin claims the app identity (a second launch focuses the existing window), the window-state plugin restores the saved window geometry, and the native application menu is built from `menu.rs`.
2. The setup hook in `desktop/src-tauri/src/lib.rs` opens (or creates) `bashmanager.sqlite3` in the Tauri app-data directory.
3. The workspace is resolved in this order:
   - `BASHMANAGER_WORKSPACE` environment variable, if set and non-empty
   - saved `workspace` setting from SQLite
   - default `Documents/bashmanager` (falling back to the home or data directory)
4. If the workspace is newly created and empty, example scripts are seeded.
5. `AppState` is registered as managed state, holding the database, workspace path, data directory, active run cancellation senders, and terminal sessions.
6. The WebView loads the React app, which calls the `bootstrap` command and receives runtime details, scripts, recent runs, and analytics.

## Frontend

| Path | Purpose |
| --- | --- |
| `desktop/src/main.tsx` | React entry point and font/style imports |
| `desktop/src/App.tsx` | App shell, boot screen, global keyboard shortcuts (non-native fallbacks), view routing |
| `desktop/src/types.ts` | Shared TypeScript types mirroring Rust models |
| `desktop/src/index.css` | Tailwind CSS 4 theme tokens, base styles, and animations |
| `desktop/src/lib/api.ts` | Typed wrapper around Tauri `invoke` and `Channel`; routes to mock in a plain browser |
| `desktop/src/lib/desktop.ts` | Desktop-only integration: native menu actions, window title sync, unsaved-close prompt |
| `desktop/src/lib/store.ts` | Zustand store for app state, script editing, runs, locks, dialogs, and preferences |
| `desktop/src/lib/mock.ts` | In-memory mock backend used by `pnpm dev:web` |
| `desktop/src/lib/utils.ts` | Shared formatting, argument parsing, class-name, and error helpers |
| `desktop/src/lib/editorTheme.ts` | CodeMirror theme and shell language setup |
| `desktop/src/components/` | Feature views and dialogs (library, editor, console, terminal, history, insights, settings, locks, palette) |
| `desktop/src/components/ui/` | Reusable shadcn/ui-style primitives (button, dialog, dropdown, input, kbd, tabs, tooltip, and others) |

### State management

`store.ts` centralises app behaviour so components stay mostly presentational. It handles:

- bootstrapping and workspace switching
- loading, editing, saving, creating, renaming, and deleting scripts
- run lifecycle and cancellation
- password prompts for locked scripts (passwords are kept in memory for the session)
- favourites, locks, toasts, confirm dialogs, and command palette state
- editor and inspector preferences persisted in `localStorage`

### Browser preview mode

`api.ts` checks `isTauriEnv()` (whether `window.__TAURI_INTERNALS__` exists). In a plain browser, every API method delegates to `mockApi` in `mock.ts`. The mock provides seeded scripts, simulated streaming runs, a mock terminal, and synthetic analytics. This lets contributors work on the UI with `pnpm dev:web` without compiling Rust or touching real files.

Any new API method should be added to both the Tauri path and the mock so browser preview stays functional.

### Desktop integration

`desktop.ts` runs only when `__TAURI_INTERNALS__` is present. It:

- listens for the `menu-action` event emitted by the Rust native menu and translates each action (save, run, navigate, switch workspace, toggle inspector, command palette, close window, quit) into store calls;
- keeps the native window title in sync with the active script, dirty state (`●`), and workspace name;
- intercepts `onCloseRequested` when the editor has unsaved changes and asks for confirmation before destroying the window;
- uses the native `ask` dialog when switching workspaces from the menu with unsaved edits.

The Rust menu declares native accelerators for those actions (`Ctrl/Cmd+K/S/B/1–5`, `F5`, `Ctrl/Cmd+N/Shift+O/,/W/Q`). WebView2 on Windows can deliver keystrokes straight to the webview without invoking the native accelerator table, so `App.tsx` maps the same shortcuts through `menuActionForShortcut` and `runMenuAction`; `runMenuAction` collapses duplicates when both the native menu event and the webview keydown fire. Browser preview keeps its local keyboard handling without the desktop fallback.

## Backend

| Module | Responsibility |
| --- | --- |
| `lib.rs` | Tauri builder, single-instance/window-state/dialog plugin registration, menu wiring, setup, command registration, exit cleanup |
| `main.rs` | Thin binary entry point that calls the library |
| `menu.rs` | Native menu bar (File, Edit, View, Window, Help), accelerators, menu events, about dialog, documentation/issue links |
| `commands.rs` | All `#[tauri::command]` handlers, validation, and orchestration |
| `workspace.rs` | Workspace scanning, path safety, extension checks, shell/interpreter detection, script seeding, command preparation |
| `runner.rs` | Spawning script and command processes, streaming stdout/stderr, cancelling, output truncation |
| `terminal.rs` | Opening, writing to, resizing, and closing PTY sessions |
| `db.rs` | SQLite schema, settings, favourites, locks, run history, analytics computation |
| `security.rs` | Argon2id password hashing and verification |
| `state.rs` | Shared `AppState`, active runs, terminal session handles |
| `models.rs` | Serde models serialized to camelCase for the frontend |
| `error.rs` | `AppError` / `AppResult` error types |

### Tauri commands

The IPC surface is grouped into six areas:

| Area | Commands |
| --- | --- |
| Bootstrap and workspace | `bootstrap`, `refresh_scripts`, `set_workspace`, `open_workspace_folder` |
| Script files | `read_script`, `save_script`, `create_script`, `delete_script`, `rename_script` |
| Favourites and locks | `toggle_favorite`, `set_lock`, `remove_lock` |
| Execution and history | `run_script`, `run_command`, `cancel_run`, `list_runs`, `clear_runs`, `get_analytics` |
| Terminal | `terminal_open`, `terminal_write`, `terminal_resize`, `terminal_close` |
| App lifecycle | `quit_app` |

Streaming commands (`run_script`, `run_command`, `terminal_open`) take a Tauri `Channel` for events such as `started`, `output`, `finished`, or `exit`.

### Workspace scanning

`workspace.rs` scans the workspace recursively:

- Supported extensions: `.sh`, `.bash`, `.zsh`, `.fish`, `.ps1`, `.bat`, `.cmd`
- Maximum scan depth: 6 directory levels
- Maximum scripts returned: 2,000
- Directories become collections; files at the workspace root appear under `Root`
- Descriptions are extracted from leading comments where available
- Every relative path is normalised and resolved inside the workspace root before file operations

### Execution lifecycle

1. The frontend creates a run ID and calls `run_script` or `run_command` with a channel.
2. `commands.rs` validates the request. Locked scripts require a valid password before execution.
3. `runner.rs` prepares the platform-appropriate command, spawns it asynchronously in the workspace directory, and registers a cancellation sender in `AppState`.
4. Stdout and stderr are read concurrently and emitted to the frontend as `output` events.
5. On cancellation, the process group is terminated and the run is recorded as `cancelled`.
6. When the process exits, a `finished` event is emitted and a `RunRecord` is inserted into SQLite.
7. Stored output is capped at 200,000 characters per run.

### Terminal sessions

`terminal.rs` uses `portable-pty` to launch a real interactive shell in the workspace folder. Each session is tracked in `AppState` by ID. Terminal I/O is streamed to xterm.js over a Tauri channel. Switching workspaces and app exit close active sessions.

### Data model

SQLite uses WAL mode and contains four tables:

| Table | Key | Contents |
| --- | --- | --- |
| `settings` | `key` | Saved workspace path and other settings |
| `favorites` | `path` | Favourited script relative paths |
| `locks` | `path` | Argon2id password hash and creation time |
| `runs` | `id` | Kind, target, title, command, arguments, timestamps, duration, exit code, status, output |

Indexes on `runs(started_at)` and `runs(target)` support history listing and analytics queries. Analytics are computed in Rust from stored runs.

## Security boundaries

- **Local-only IPC.** The WebView has a Content Security Policy in `desktop/src-tauri/tauri.conf.json` that only permits local assets and Tauri IPC connections.
- **Workspace confinement.** Relative script paths from the frontend are normalised and rejected if they escape the workspace or use unsupported extensions.
- **Least-privilege capabilities.** The Tauri capability file grants core defaults, folder-open and confirmation dialogs, and only the window permissions needed for the title, close, and destroy calls used by the desktop integration. Native menu items emit fixed action IDs; documentation and issue links are opened from hard-coded URLs in Rust.
- **Password hashing.** Script locks use Argon2id with a random salt generated from the OS RNG. Password verification and hashing run on blocking worker threads. Only the hash is stored.
- **In-memory secrets.** Passwords entered to unlock a script are kept in the frontend store for the current session and are not written to disk.
- **Plain files by design.** Script files are not encrypted. Locks gate actions inside bashmanager and are not a filesystem-access control.
- **Untrusted scripts.** Running a script or ad-hoc command executes local code with your user permissions. Only run scripts you trust.

## Build and packaging

- `desktop/vite.config.ts` configures the React and Tailwind plugins and the `@` alias for `desktop/src`. Dev server runs on `127.0.0.1:1420` with strict port.
- `desktop/src-tauri/tauri.conf.json` defines the window, CSP, bundle metadata, app identifier, and dev/build hooks (`pnpm dev:web`, `pnpm build`).
- `pnpm build` type-checks and emits the production frontend bundle to `desktop/dist/`.
- `pnpm tauri build` compiles the release Rust binary and produces installers/packages for the current platform (Windows NSIS installer, macOS app/dmg, Linux AppImage/deb/rpm depending on available tools).
- `desktop/src-tauri/tauri.conf.json` sets desktop defaults: native decorations, centered 1480×940 window, disabled browser accelerator keys and zoom hotkeys, CSP, bundle metadata, and publisher/license fields.
- `.github/workflows/ci.yml` runs frontend checks and Rust tests on Linux for changes under `desktop/`.
- `.github/workflows/release.yml` runs on `v*` tags and builds Windows, universal macOS, and Linux artifacts into a draft GitHub release via `tauri-apps/tauri-action`.

## Where to make common changes

| Task | Files to start with |
| --- | --- |
| Add or change a UI view | `desktop/src/components/`, `desktop/src/App.tsx`, `desktop/src/components/Rail.tsx` |
| Add or change a native menu item | `desktop/src-tauri/src/menu.rs`, `desktop/src/lib/desktop.ts`, `desktop/src/App.tsx` (webview shortcut fallback) |
| Change window behaviour or permissions | `desktop/src-tauri/tauri.conf.json`, `desktop/src-tauri/capabilities/default.json`, `desktop/src/lib/desktop.ts` |
| Add an API action | `desktop/src/lib/api.ts`, `desktop/src/lib/mock.ts`, `desktop/src-tauri/src/commands.rs`, `desktop/src-tauri/src/lib.rs`, `desktop/src/types.ts` |
| Change script discovery | `desktop/src-tauri/src/workspace.rs` |
| Change run execution or output handling | `desktop/src-tauri/src/runner.rs`, `desktop/src-tauri/src/commands.rs` |
| Change history or analytics | `desktop/src-tauri/src/db.rs`, `desktop/src/components/HistoryView.tsx`, `desktop/src/components/InsightsView.tsx` |
| Change lock behaviour | `desktop/src-tauri/src/security.rs`, `desktop/src-tauri/src/commands.rs`, lock dialog components |
| Change theme or design tokens | `desktop/src/index.css`, `desktop/src/lib/editorTheme.ts`, `desktop/src/components/ui/` |

## Current limitations

- Single window; there is no multi-window or tabbed workspace support.
- Browser preview is a mock only and cannot execute commands or read real files.
- Script locks do not encrypt files at rest.
- Workspace scan depth and script count are capped (6 levels, 2,000 scripts).
- Run output stored per record is capped at 200,000 characters.
- Auto-update and code signing are not configured.
