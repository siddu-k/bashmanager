# bashmanager

**A local-first desktop workspace for shell scripts and everyday commands.**

bashmanager keeps your scripts as plain files in a folder you choose, gives them a fast editor and runner, and records every execution locally so you can see what is reliable and what keeps failing. No account, no cloud, no telemetry.

[![CI](https://github.com/siddu-k/bashmanager/actions/workflows/ci.yml/badge.svg)](https://github.com/siddu-k/bashmanager/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB)
![React 19](https://img.shields.io/badge/React-19-149ECA)
![Rust](https://img.shields.io/badge/Rust-2021-000000)
![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)

![bashmanager workspace preview](docs/assets/screenshot.png)

*Scripts workspace shown in browser preview mode with sample data.*

## Table of contents

- [Why bashmanager?](#why-bashmanager)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Usage](#usage)
- [Configuration and local data](#configuration-and-local-data)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Security](#security)
- [License](#license)

## Why bashmanager?

Shell scripts tend to pile up in folders with names like `scripts/`, `deploy/`, and `scratch/`. Remembering what each one does, finding the right one, and checking whether it actually worked last time gets harder as the folder grows.

bashmanager gives that folder a proper workspace:

- **Your files stay yours.** Scripts are read and edited directly on disk — there is no hidden copy in a database.
- **Everything runs locally.** The desktop app talks to its Rust backend over Tauri IPC, not a network server.
- **History is automatic.** Every script and ad-hoc command run is stored in local SQLite with its output, exit code, duration, and status.
- **Secrets stay out of the repo.** Individual scripts can be locked with an Argon2id password hash stored only on your machine.

> [!NOTE]
> bashmanager is in early development (`0.1.0`). The core workspace, runner, terminal, history, insights, and locks are usable, and contributions are welcome.

## Features

### Script library and editor

- Browse a workspace folder as collections, create nested folders, search scripts, and favourite the ones you use most.
- Create, rename, move, and delete scripts from the app, including creating scripts directly inside a chosen folder.
- CodeMirror 6 editor with shell syntax highlighting, adjustable font size, word-wrap toggle, dirty-state protection, and `Ctrl/Cmd+S` saving.
- Detects script descriptions from leading comments and shows them in the library.

### Runner

- Run the current script with arguments or run an ad-hoc command.
- Output streams live to the console and can be cancelled mid-run.
- Inspect script details, protection status, reliability stats, and recent runs in the inspector.
- Captures up to 200,000 characters of output per run.

### Exe Queue

- Attach multiple scripts to a queue and run them sequentially from a wireframe canvas.
- Drag script and shared-variable nodes around the canvas; wires show execution order, variable inputs, and captured stdout.
- Shared variables are exposed to step processes as environment variables and can be interpolated into arguments with `{{VAR}}` placeholders.
- Capture a step's stdout into a shared variable so later steps can reuse the result.
- Configure whether execution stops on the first failure, stream combined queue output, copy or clear the log, and cancel a running queue.

### Terminal

- Embedded real PTY session powered by `portable-pty` and xterm.js.
- Opened in the current workspace folder, with shell detection for your platform.

### Run history and insights

- Every execution is stored locally in SQLite with exit code, duration, arguments, status, and captured output.
- Filter runs by status, search history, and copy output.
- Insights view shows totals, success rate, average runtime, a 30-day activity chart, most active scripts, and recent failures.

### Script locks

- Protect individual scripts with a password.
- Passwords are hashed with Argon2id and a random salt; plaintext passwords never leave the machine.
- Locked scripts require the password to open, run, rename, or delete.

### Workspaces

- On first launch, confirm the suggested `Documents/bashmanager` workspace or pick your own folder.
- Point bashmanager at any local folder as your workspace later on.
- Switch folders from Settings or the workspace control; terminal sessions restart in the new folder.
- Set `BASHMANAGER_WORKSPACE` to override the default workspace for a launch.

### Native desktop experience

- Real native menu bar (File, Edit, View, Window, Help) with standard shortcuts for saving, running, navigation, full screen, and settings.
- Remembers window size, position, and maximized state between launches.
- Single-instance: launching bashmanager again focuses the existing window.
- Prompts before closing the window or quitting when the current script has unsaved edits.
- Native window title shows the active script and marks unsaved changes.
- Browser-style webview shortcuts (reload, zoom, print) are disabled; the app behaves like an application, not a page.

### Browser preview

- The React UI also runs in a regular browser against an in-memory mock backend for design review and frontend work.

## Tech stack

| Layer | Technology |
| --- | --- |
| Desktop shell | Tauri 2 with native menu, dialog, single-instance, and window-state plugins |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Zustand |
| UI primitives | shadcn/ui-style components, Radix UI, Lucide icons |
| Editor / terminal | CodeMirror 6, xterm.js |
| Backend | Rust, SQLite via bundled `rusqlite`, `portable-pty`, `argon2` |
| Tests | Vitest (frontend), `cargo test` (Rust) |

## Getting started

### Download an installer

Prebuilt installers for Windows, macOS, and Linux are attached to [GitHub releases](https://github.com/siddu-k/bashmanager/releases). The release workflow builds them when a version tag such as `v0.1.0` is pushed.

To build an installer locally:

```bash
cd desktop
pnpm install
pnpm tauri build
```

The native binary and installers are written under `desktop/src-tauri/target/release/` and `desktop/src-tauri/target/release/bundle/`.

### Prerequisites

- **Node.js** 20.19+ (developed on Node 26)
- **pnpm** 10+ (developed on pnpm 12)
- **Rust** 1.94+ stable with Cargo
- **Tauri 2 platform toolchain**:
  - **Windows** — Microsoft C++ Build Tools and WebView2 (preinstalled on Windows 10/11). Git Bash is auto-detected for running `.sh` scripts.
  - **macOS** — Xcode Command Line Tools (`xcode-select --install`)
  - **Linux** — `webkit2gtk-4.1`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `patchelf`, `libxdo-dev`, `libssl-dev`, and a C compiler. See the [Tauri prerequisites guide](https://v2.tauri.app/start/prerequisites/) for distro-specific commands.

### Install and run

```bash
git clone https://github.com/siddu-k/bashmanager.git
cd bashmanager/desktop
pnpm install

# Desktop app with hot reload
pnpm tauri dev
```

On first launch, bashmanager asks you to confirm the suggested workspace at `Documents/bashmanager` or choose another folder. Confirming the suggested workspace creates it and seeds a few example scripts when it is new or empty.

To try the browser preview against the mock backend instead:

```bash
cd desktop
pnpm dev:web
# open http://localhost:1420
```

> [!IMPORTANT]
> The browser preview does not read real files or execute real commands. Use the desktop app for real script execution, SQLite persistence, and native folder dialogs.

## Usage

### Workspaces

Open a folder as a workspace from **Settings → Workspace** or the workspace control in the sidebar. bashmanager scans up to 6 levels deep for scripts with these extensions:

`.sh` · `.bash` · `.zsh` · `.fish` · `.ps1` · `.bat` · `.cmd`

Directories become collections in the library. Top-level scripts appear under **Root**. Edits are saved directly to the files on disk.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + K` | Open command palette |
| `Ctrl/Cmd + N` | New script (desktop) |
| `Ctrl/Cmd + S` | Save current script |
| `Ctrl/Cmd + Enter` or `F5` | Run current script (`F5` in desktop) |
| `Ctrl/Cmd + B` | Toggle inspector |
| `Ctrl/Cmd + Shift + O` | Switch workspace (desktop) |
| `Ctrl/Cmd + ,` | Open settings (desktop) |
| `Ctrl/Cmd + 1` | Go to Scripts |
| `Ctrl/Cmd + 2` | Go to Exe Queue |
| `Ctrl/Cmd + 3` | Go to Terminal |
| `Ctrl/Cmd + 4` | Go to Runs |
| `Ctrl/Cmd + 5` | Go to Insights |
| `Ctrl/Cmd + 6` | Go to Settings |
| `Ctrl/Cmd + W` | Close window (desktop) |
| `Ctrl/Cmd + Q` | Quit bashmanager (desktop) |
| `/` | Focus script search |
| `N` | New script |

### Supported scripts

- Bash-family scripts run through the detected interpreter (shebang, `bash`, or the platform shell) with the workspace as the working directory.
- PowerShell and batch scripts run with PowerShell / `cmd.exe` on Windows.
- Processes are spawned asynchronously with streamed output; cancelling sends a process-group termination.

### Ad-hoc commands

Use the command palette or the command dialog to run a shell command in the workspace folder without creating a script first. Ad-hoc runs are recorded in history just like script runs.

### Exe Queue

Open **Exe Queue** from the sidebar (or `Ctrl/Cmd + 2`) to build a sequential script pipeline on a canvas:

- Click or drag scripts from the left panel onto the canvas to add steps. Reorder them with the up/down controls or by arranging the canvas.
- Add shared variables as canvas nodes. Their values are passed to every step as environment variables, and `{{VARIABLE}}` placeholders inside step arguments are replaced with the current value before running.
- Give a step a **Capture stdout** variable name to save its trimmed output into that shared variable after a successful run. Later steps can then read it as an environment variable or `{{VARIABLE}}`.
- Use **Run queue** to execute steps in order, stream output, and stop the queue from the same button. Invalid variables, missing scripts, or locked scripts are surfaced before or during the run.
- Queue configuration and shared variable values are saved locally per workspace.

## Configuration and local data

### Environment variables

| Variable | Description |
| --- | --- |
| `BASHMANAGER_WORKSPACE` | Absolute path to use as the workspace for this launch. Takes precedence over the saved workspace and default path. |

### Local data

bashmanager stores app data in the platform app-data directory under the Tauri identifier `app.bashmanager.desktop`:

| Platform | Database location |
| --- | --- |
| Windows | `%APPDATA%\app.bashmanager.desktop\bashmanager.sqlite3` |
| macOS | `~/Library/Application Support/app.bashmanager.desktop/bashmanager.sqlite3` |
| Linux | `~/.local/share/app.bashmanager.desktop/bashmanager.sqlite3` |

The SQLite database contains:

- `settings` — saved workspace path and app preferences
- `favorites` — favourited script paths
- `locks` — Argon2id password hashes for locked scripts
- `runs` — execution history (command, arguments, output, exit code, duration, status)

Editor preferences (font size, word wrap, inspector visibility, and last view) are stored in the WebView's `localStorage`. Window size, position, and maximized state are saved to `.window-state.json` in the app's config directory. bashmanager makes no network requests of its own.

> [!WARNING]
> Script locks protect actions inside bashmanager. They do not encrypt script files on disk. Anyone with filesystem access to your workspace can still read a locked script with another tool.

## Project structure

```text
.
├─ desktop/                     Tauri desktop app
│  ├─ src/                      React + TypeScript frontend
│  │  ├─ components/            Views, dialogs, and UI primitives
│  │  └─ lib/                   API wrapper, mock backend, store, desktop integration, utilities
│  ├─ src-tauri/                Rust backend and Tauri configuration
│  │  ├─ src/                   Commands, native menu, runner, terminal, database, security
│  │  └─ capabilities/          Tauri window and dialog permissions
│  ├─ index.html
│  ├─ package.json
│  └─ vite.config.ts
├─ docs/                        Architecture and testing documentation
├─ .github/                     CI and release workflows, issue templates, PR template
├─ CONTRIBUTING.md
├─ SECURITY.md
├─ CODE_OF_CONDUCT.md
└─ LICENSE
```

For a deeper walkthrough, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Testing

Run frontend checks from `desktop/`:

```bash
cd desktop
pnpm check      # TypeScript type check
pnpm test       # Vitest unit tests
pnpm build      # type check + production frontend bundle
```

Run Rust checks from `desktop/src-tauri/`:

```bash
cd desktop/src-tauri
cargo check
cargo test
```

CI runs the same checks on Linux for changes under `desktop/`. Pushing a `v*` tag runs the release workflow, which builds Windows, macOS (universal), and Linux installers into a draft GitHub release. See [docs/TESTING.md](docs/TESTING.md) for the full testing guide and manual smoke checklist.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — process model, frontend/backend modules, IPC commands, data flow, and security boundaries
- [Testing guide](docs/TESTING.md) — automated checks, manual QA, and CI details
- [Contributing guide](CONTRIBUTING.md) — development setup, coding standards, and pull request process
- [Security policy](SECURITY.md) — how to report vulnerabilities and what is in scope
- [Code of Conduct](CODE_OF_CONDUCT.md) — community expectations

## Contributing

Contributions of all sizes are welcome — bug fixes, features, documentation, tests, and design polish. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before opening a pull request.

Good first contributions include:

- Adding or improving tests around a feature you use
- Fixing issues labelled `good first issue` or `help wanted`
- Improving setup and usage documentation
- Reporting bugs with clear reproduction steps

## Security

Please do **not** report security vulnerabilities through public issues. Follow the [Security Policy](SECURITY.md) to report them privately.

## License

bashmanager is released under the [MIT License](LICENSE).
