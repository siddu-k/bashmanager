# bashmanager

A local-first desktop workspace for shell scripts and everyday commands — built with Tauri 2, React 19, TypeScript, and Rust.

bashmanager keeps your scripts as plain files in a folder you choose, gives them a fast editor and runner, and records every execution locally so you can see what is reliable and what keeps failing.

![stack](https://img.shields.io/badge/Tauri-2-24C8DB) ![stack](https://img.shields.io/badge/React-19-149ECA) ![stack](https://img.shields.io/badge/Rust-2021-000000) ![stack](https://img.shields.io/badge/SQLite-bundled-003B57)

## Features

- **Script library** — browse a workspace folder as collections, search scripts, favourite the ones you use most, and create, rename, move, or delete scripts from the app.
- **Editor** — CodeMirror 6 with shell highlighting, adjustable font size, word-wrap toggle, dirty-state protection, and `Ctrl/Cmd+S` saving.
- **Runner** — run the current script with arguments or run an ad-hoc command; output streams live, can be cancelled, and is captured in full.
- **Terminal** — an embedded real PTY session (xterm.js + portable-pty) opened in the workspace folder.
- **Run history** — every execution is stored in SQLite with exit code, duration, arguments, status, and captured output; filter by status, search, and copy output.
- **Insights** — run totals, success rate, average runtime, a 30-day activity chart, most active scripts, and recent failures.
- **Script locks** — protect individual scripts with an Argon2id password hash; locked scripts require the password to open, run, rename, or delete.
- **Workspaces** — switch to any local folder; each workspace has its own script library and run history namespace.
- **Browser preview** — the UI also runs in a regular browser against an in-memory mock backend for design review and frontend work.

## Stack

| Layer | Technology |
| --- | --- |
| Desktop shell | Tauri 2 |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Zustand |
| Editor / terminal | CodeMirror 6, xterm.js |
| Backend | Rust, SQLite via bundled `rusqlite`, `portable-pty`, `argon2` |
| Tests | Vitest (frontend), `cargo test` (Rust) |

## Repository layout

```
.
├─ v2/
│  ├─ src/                  React frontend (components, store, api wrapper, mock backend)
│  ├─ src-tauri/            Rust backend, Tauri config, icons
│  ├─ index.html
│  ├─ package.json
│  └─ vite.config.ts
└─ .github/
   └─ workflows/v2-ci.yml   Frontend + Rust CI
```

## Prerequisites

- Node.js 20.19+ (developed on Node 26)
- pnpm 10+ (developed on pnpm 12)
- Rust 1.85+ stable with Cargo
- Platform toolchain for Tauri 2:
  - **Windows** — Microsoft C++ Build Tools and WebView2 (preinstalled on Windows 10/11). Git Bash is auto-detected for running `.sh` scripts.
  - **macOS** — Xcode Command Line Tools (`xcode-select --install`)
  - **Linux** — `webkit2gtk-4.1`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf`, `libxdo-dev`, `libssl-dev`, and a C compiler

## Getting started

```bash
cd v2
pnpm install

# Desktop app with hot reload
pnpm tauri dev

# Browser preview against the mock backend (http://localhost:1420)
pnpm dev:web
```

The desktop app seeds the default workspace (`Documents/bashmanager`) with a few example scripts the first time it is created empty. Set `BASHMANAGER_WORKSPACE=/path/to/folder` to override the default for a launch.

## Scripts

| Command | Purpose |
| --- | --- |
| `pnpm dev:web` | Vite dev server with the in-memory mock backend |
| `pnpm tauri dev` | Run the full desktop app |
| `pnpm check` | TypeScript type check |
| `pnpm test` | Frontend unit tests (Vitest) |
| `pnpm build` | Type check and production frontend bundle |
| `pnpm tauri build` | Build native installers/packages |

Rust checks and tests run from `v2/src-tauri`:

```bash
cargo check
cargo test
```

## How it works

### Workspaces and files

A workspace is an ordinary folder. bashmanager scans it (up to 6 levels deep) for script files with the extensions `.sh`, `.bash`, `.zsh`, `.fish`, `.ps1`, `.bat`, and `.cmd`. Directories appear as collections in the library. All edits are saved directly to the files — there is no hidden database copy of script source.

### Execution

- Bash-family scripts run through the detected interpreter (shebang, `bash`, or platform shell) with the workspace as the working directory.
- PowerShell and batch scripts run with PowerShell / `cmd.exe` on Windows.
- Processes are spawned asynchronously with streamed output; cancelling sends a process-group termination.
- The last 200,000 characters of output are kept per run to bound database growth.

### Local data

- **SQLite database:** `<app data dir>/bashmanager.sqlite3` with `settings`, `favorites`, `locks`, and `runs` tables. On Windows this is under `%APPDATA%`, on macOS under `~/Library/Application Support`, and on Linux under `~/.local/share`, inside the app identifier folder `app.bashmanager.desktop`.
- **Preferences** (editor font size, wrap, inspector visibility, last view) are stored in `localStorage`.
- **Locks** store only Argon2id hashes with random salts; passwords never leave the machine.

bashmanager makes no network requests of its own. Everything stays on the local machine.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + K` | Open command palette |
| `Ctrl/Cmd + S` | Save current script |
| `Ctrl/Cmd + Enter` | Run current script |
| `Ctrl/Cmd + B` | Toggle inspector |
| `Ctrl/Cmd + 1–4` | Switch between Scripts, Terminal, Runs, Insights |
| `/` | Focus script search |
| `N` | New script |

## Browser preview vs. desktop

When `window.__TAURI_INTERNALS__` is absent (plain browser), `src/lib/api.ts` routes calls to `src/lib/mock.ts`: an in-memory workspace with seeded scripts, simulated runs, a mock terminal, and fake analytics. This mode is for UI development and visual QA only — no real files are read or executed. Folder browsing, native process execution, and persistent SQLite storage require the desktop app.

## CI

The `v2-ci.yml` workflow runs on changes under `v2/` and checks the frontend (type check, tests, production build) and the Rust backend (`cargo test`) on Linux. See `testing.md` for local test instructions.
