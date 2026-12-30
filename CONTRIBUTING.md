# Contributing to bashmanager

Thank you for considering a contribution! bashmanager is a local-first desktop workspace for shell scripts, built with Tauri 2, React, and Rust. Contributions of all sizes are welcome — bug fixes, features, tests, documentation, design polish, and thoughtful issue reports.

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Table of contents

- [Ways to contribute](#ways-to-contribute)
- [Development setup](#development-setup)
- [Project layout](#project-layout)
- [Making changes](#making-changes)
- [Coding guidelines](#coding-guidelines)
- [Commit messages](#commit-messages)
- [Testing](#testing)
- [Pull request process](#pull-request-process)
- [Reporting bugs and requesting features](#reporting-bugs-and-requesting-features)
- [Reporting security issues](#reporting-security-issues)
- [Documentation contributions](#documentation-contributions)

## Ways to contribute

- **Fix bugs** — pick an open issue or report one with reproduction steps.
- **Build features** — discuss larger features in an issue before writing a large patch.
- **Improve tests** — frontend tests with Vitest, backend tests with `cargo test`.
- **Improve docs** — README, guides, examples, issue templates, and inline comments.
- **Review pull requests** — reproduce changes, review code, and share constructive feedback.
- **Improve the UI** — accessibility, keyboard navigation, layout polish, and clearer empty/error states.

Good places to start are issues labelled `good first issue` or `help wanted`.

## Development setup

### Prerequisites

- Node.js 20.19+ and pnpm 10+
- Rust 1.94+ stable with Cargo
- Tauri 2 platform dependencies:
  - **Windows** — Microsoft C++ Build Tools and WebView2
  - **macOS** — Xcode Command Line Tools
  - **Linux** — `webkit2gtk-4.1`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `patchelf`, `libxdo-dev`, `libssl-dev`, and a C compiler
- Git Bash or another supported shell if you want to run `.sh` scripts on Windows

See the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for distro-specific Linux packages.

### Run the desktop app

```bash
git clone https://github.com/<your-username>/bashmanager.git
cd bashmanager/desktop
pnpm install
pnpm tauri dev
```

The first launch uses `Documents/bashmanager` as its workspace (or `BASHMANAGER_WORKSPACE` if set) and seeds example scripts if the folder is empty.

### Run the browser preview

For frontend-only work you can skip Rust compilation:

```bash
cd desktop
pnpm dev:web
# open http://localhost:1420
```

The preview uses an in-memory mock backend (`desktop/src/lib/mock.ts`). It cannot execute real commands, read real files, or persist SQLite data.

### Useful commands

| Command | Where | Purpose |
| --- | --- | --- |
| `pnpm tauri dev` | `desktop/` | Run the full desktop app with hot reload |
| `pnpm dev:web` | `desktop/` | Run the browser preview with mock backend |
| `pnpm check` | `desktop/` | TypeScript type check |
| `pnpm test` | `desktop/` | Frontend unit tests |
| `pnpm build` | `desktop/` | Type check and production frontend bundle |
| `pnpm tauri build` | `desktop/` | Build native installers/packages |
| `cargo check` | `desktop/src-tauri/` | Rust compile check |
| `cargo test` | `desktop/src-tauri/` | Rust tests |

## Project layout

```text
desktop/
├─ src/                 React frontend
│  ├─ components/       Views, dialogs, and UI primitives
│  └─ lib/              API wrapper, mock backend, store, desktop integration, utilities
└─ src-tauri/           Rust/Tauri backend
   ├─ src/              Commands, native menu, workspace, runner, terminal, database, security
   └─ capabilities/     Tauri permissions

docs/                   Architecture and testing guides
.github/                CI and release workflows, issue templates, PR template
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module responsibilities, IPC commands, data flow, and security boundaries.

## Making changes

1. **Check existing issues** or open one to discuss the change before starting larger work.
2. **Fork and branch** from the current development branch:

   ```bash
   git checkout -b feat/short-description
   ```

   Use a descriptive branch name such as `fix/locked-script-cancel` or `docs/contributing-guide`.

3. **Keep changes focused.** One logical change per pull request is easier to review and revert.
4. **Add or update tests** when behaviour changes.
5. **Update documentation** when commands, configuration, UI, or architecture change.
6. **Run the checks** before opening a pull request.

## Coding guidelines

### General

- Keep the app local-first: no telemetry, analytics, or required network calls.
- Keep the browser preview working when you change the API layer by updating `desktop/src/lib/mock.ts` alongside `desktop/src/lib/api.ts`.
- When adding a desktop menu action, wire it in `desktop/src-tauri/src/menu.rs` and handle its event in `desktop/src/lib/desktop.ts`. Add any keyboard shortcut to `menuActionForShortcut` as well, because WebView2 can deliver keystrokes directly to the webview without firing the native accelerator; `runMenuAction` deduplicates the two paths.
- Avoid adding heavy dependencies unless they clearly earn their place.
- Match the existing code style and formatting in the files you touch.

### TypeScript and React

- Strict TypeScript is enabled; avoid `any` and unnecessary type assertions.
- Use function components and hooks. Keep shared state in `desktop/src/lib/store.ts`; keep components focused on presentation and interaction.
- Use the existing UI primitives in `desktop/src/components/ui/` and Tailwind theme tokens in `desktop/src/index.css` instead of hard-coded colours where possible.
- Preserve keyboard accessibility: every action should be reachable by keyboard, dialogs should manage focus, and icon-only buttons should have accessible labels or tooltips.
- Handle loading, empty, and error states explicitly.

### Rust and Tauri

- Return `AppResult<T>` from command handlers and map errors to clear, user-facing messages.
- Validate and resolve all workspace-relative paths through `workspace.rs` helpers; never join untrusted paths directly.
- Run blocking work such as password hashing or long I/O off the async runtime where appropriate.
- Keep command payloads camelCase-compatible via serde attributes and update `desktop/src/types.ts` to match.
- Do not log secrets or write passwords to disk.

### Styling

- Prefer Tailwind utilities and existing design tokens over ad-hoc CSS.
- Keep the dark theme consistent; check layouts at narrower window sizes and at default desktop size.
- Use existing fonts and spacing conventions rather than introducing new font families.

## Commit messages

Write clear, imperative commit messages. [Conventional Commits](https://www.conventionalcommits.org/) are preferred:

```text
feat: add script duplicate action
fix: cancel running process group on window close
docs: document workspace switching
test: cover renamed script metadata cleanup
chore: update pnpm dependencies
```

Keep the subject under about 72 characters. Use the body to explain *why* the change was made when that is not obvious.

## Testing

Before opening a pull request, run:

```bash
cd desktop
pnpm check
pnpm test
pnpm build

cd src-tauri
cargo check
cargo test
```

For UI, execution, terminal, or storage changes, also run the manual desktop smoke checklist in [docs/TESTING.md](docs/TESTING.md). Describe what you tested in the pull request template.

## Pull request process

1. Open the pull request when the change is ready for review, or as a draft if you want early feedback.
2. Fill in the pull request template: what changed, why, how it was tested, and screenshots for visual changes.
3. Link related issues with `Fixes #123` or `Closes #123`.
4. Ensure CI is green. If a check fails for an unrelated reason, explain it in the pull request.
5. Respond to review comments with follow-up commits; avoid force-pushing over active review unless necessary.
6. A maintainer will merge once the change is approved and checks pass. Do not force-push shared branches.

### What reviewers look for

- The change solves the linked issue and stays in scope.
- Tests cover new behaviour and failure paths.
- The browser preview still works when IPC or API code changes.
- Security-sensitive changes respect workspace path validation, lock authorization, and CSP rules.
- Documentation and templates stay accurate.

## Reporting bugs and requesting features

- Use the GitHub issue templates.
- For bugs, include steps to reproduce, expected vs. actual behaviour, the app version, your OS, and relevant logs or screenshots. Remove secrets and private paths from logs.
- For feature requests, describe the problem you are trying to solve, not only the proposed solution.
- Search existing issues before opening a new one. Duplicates are okay to close with a link to the original.

## Reporting security issues

Do **not** open a public issue for security vulnerabilities. Follow the [Security Policy](SECURITY.md) to report them privately.

## Documentation contributions

Documentation lives in:

- `README.md` — project overview, setup, usage, configuration
- `docs/` — architecture and testing guides
- `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md` — community and contribution policies
- `.github/` — issue and pull request templates

Keep documentation accurate as the app evolves. Clear examples and honest limitations are more valuable than marketing language.
