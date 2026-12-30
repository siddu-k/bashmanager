# Testing Guide

bashmanager has a React/TypeScript frontend in `desktop/` and a Rust/Tauri backend in `desktop/src-tauri/`. Frontend tests use Vitest; backend tests use Cargo's built-in test runner.

## Test matrix

| Check | Command | Location |
| --- | --- | --- |
| TypeScript type check | `pnpm check` | `desktop/` |
| Frontend unit tests | `pnpm test` | `desktop/` |
| Production frontend build | `pnpm build` | `desktop/` |
| Rust compile check | `cargo check` | `desktop/src-tauri/` |
| Rust unit tests | `cargo test` | `desktop/src-tauri/` |

CI runs the frontend type check, unit tests, production build, and Rust tests on Linux.

## Prerequisites

- Node.js 20.19+ and pnpm 10+
- Rust 1.94+ with Cargo
- Tauri 2 platform dependencies (see the [README](../README.md#prerequisites))

Install frontend dependencies once:

```bash
cd desktop
pnpm install
```

## Frontend checks

Run from `desktop/`:

```bash
# TypeScript only
pnpm check

# Vitest unit tests
pnpm test

# Type check and production bundle
pnpm build
```

Frontend tests live next to the code as `*.test.ts` files. The current suite is `desktop/src/lib/utils.test.ts`. There is no watch-mode script configured; run `pnpm test` after each change, or use `pnpm exec vitest` for watch mode during local development.

## Rust checks

Run from `desktop/src-tauri/`:

```bash
cargo check
cargo test
```

Rust unit tests live in `#[cfg(test)]` modules next to the code they cover, including workspace path validation, extension checks, and password hashing/verification.

If the frontend has not been built yet, build it before running commands that embed frontend assets:

```bash
cd desktop
pnpm build
```

`cargo test` itself does not need a running app.

## Manual smoke tests

Automated tests cover helpers and core backend logic. Before opening a pull request that changes UI, IPC, execution, terminal, or storage behaviour, also run the desktop app:

```bash
cd desktop
pnpm tauri dev
```

### Desktop checklist

- [ ] The **bashmanager** window opens and loads the workspace without a boot error.
- [ ] The script library lists scripts and collections; search and collection filters narrow the list.
- [ ] Selecting a script loads its content into the editor.
- [ ] Editing marks the script dirty; saving updates the file on disk and clears the dirty state.
- [ ] Running a script streams output into the console and records a run in history.
- [ ] Cancelling a long-running script stops the process and records a cancelled run.
- [ ] Run history shows the new run with status, duration, and output; copy output works.
- [ ] Insights reflects the new run totals.
- [ ] The Terminal view opens a shell in the workspace folder and accepts input.
- [ ] Locking a script requires a password; reopening/running it prompts for that password; an incorrect password is rejected.
- [ ] Switching the workspace in Settings reloads the library and closes existing terminal sessions.
- [ ] Restarting the app preserves favourites, locks, runs, and the selected workspace.
- [ ] The native menu bar shows File, Edit, View, Window, and Help (plus the app menu on macOS); menu actions for save, run, workspace, settings, and view navigation work.
- [ ] `F5` runs the current script and `Ctrl/Cmd+,` opens Settings.
- [ ] Editing a script updates the window title with a dirty marker; closing the window or choosing Quit prompts before discarding changes, and Cancel keeps the window open.
- [ ] Resizing or maximizing the window and restarting restores the same window geometry.
- [ ] Launching bashmanager a second time focuses the existing window instead of opening another instance.
- [ ] Help → About bashmanager shows the native about dialog.

### Browser preview checklist

```bash
cd desktop
pnpm dev:web
# open http://localhost:1420
```

- [ ] The boot screen clears and the seeded library loads.
- [ ] Navigation across Scripts, Terminal, Runs, Insights, and Settings works.
- [ ] Dialogs, keyboard shortcuts (`Ctrl/Cmd + K`, `Ctrl/Cmd + B`, `/`, `N`), toasts, and responsive layouts behave correctly.
- [ ] Simulated run output streams and mock history updates.

> [!IMPORTANT]
> Browser preview uses `desktop/src/lib/mock.ts` and does not read real files, execute commands, or write SQLite. Use the desktop app to verify real filesystem, process, and persistence behaviour.

## Writing tests

### Frontend

- Add focused Vitest tests for pure helpers in `desktop/src/lib/` as `*.test.ts` files.
- Prefer testing store actions and API boundary behaviour over implementation details of presentational components.
- When adding a new API method, update both `desktop/src/lib/api.ts` and `desktop/src/lib/mock.ts` so browser preview stays in parity.
- Do not require a real Tauri window for unit tests.

### Rust

- Keep pure filesystem logic in `workspace.rs` testable with temporary directories.
- Use temporary workspaces and databases; never point tests at a developer's real Documents folder or app data.
- Mock or isolate process spawning in tests; do not run real Git commands, network calls, or long-running shells in unit tests.
- Cover both success and failure cases for path validation and security-sensitive code.

## Continuous integration

The workflow at `.github/workflows/ci.yml` runs on pushes to `main` and `master`, and on pull requests that touch `desktop/` or the workflow file.

Jobs:

1. **Frontend** — installs dependencies with `pnpm install --frozen-lockfile`, then runs `pnpm check`, `pnpm test`, and `pnpm build` in `desktop/`.
2. **Rust** — installs Tauri Linux dependencies, builds the frontend, caches Cargo artifacts, and runs `cargo test` in `desktop/src-tauri/`.

Keep lockfiles committed when dependencies change so CI can use `--frozen-lockfile`.

## Release builds

Pushing a tag matching `v*` triggers `.github/workflows/release.yml`. It builds installers on Windows, universal macOS, and Ubuntu, then attaches them to a draft GitHub release via `tauri-apps/tauri-action`. Before tagging a release, run the full test matrix and the manual desktop smoke checklist on a clean build.
