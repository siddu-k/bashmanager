# Testing Guide

This repository contains the v2 app in `v2/`: a React/TypeScript frontend and a Rust/Tauri backend. Frontend tests use Vitest; backend tests use `cargo test`.

## Prerequisites

- Node.js 20.19+ and pnpm 10+
- Rust 1.85+ with Cargo
- Tauri 2 platform dependencies (see `README.md`)

## Frontend checks

Run these from `v2/`:

```bash
cd v2
pnpm install

# TypeScript type check
pnpm check

# Unit tests
pnpm test

# Type check + production build
pnpm build
```

Frontend tests live next to the code as `*.test.ts` files (currently `src/lib/utils.test.ts`).

## Rust checks

Run these from `v2/src-tauri/`:

```bash
cd v2/src-tauri
cargo check
cargo test
```

The CI workflow builds the frontend first so the Tauri context has the assets it needs.

## Manual smoke tests

### Desktop app

```bash
cd v2
pnpm tauri dev
```

Verify the `bashmanager` window opens, scripts load, and a script can be opened, edited, and run.

### Browser preview

```bash
cd v2
pnpm dev:web
```

Open `http://localhost:1420`. This mode uses the in-memory mock backend from `src/lib/mock.ts`: scripts, runs, history, and terminal sessions are simulated, so no real files are read or executed.

## Using built-in browser preview safely

Do not use the browser preview to verify real filesystem writes, script execution, process cancellation, SQLite persistence, or native dialog behavior. Those require the desktop app. Use the preview for UI layout, styling, keyboard navigation, and mock interaction flows.
