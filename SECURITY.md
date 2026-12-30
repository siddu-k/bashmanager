# Security Policy

bashmanager runs local scripts with your user permissions, so we take security reports seriously. Thank you for helping keep users safe.

## Supported versions

| Version | Supported |
| --- | --- |
| `main` branch / `0.1.x` | ✅ Yes |

Security fixes are made on the active development branch and released as soon as practical.

## Reporting a vulnerability

**Please do not report security vulnerabilities through public GitHub issues, discussions, or pull requests.**

Instead:

1. Use GitHub's private vulnerability reporting for this repository if it is available: [Report a vulnerability](https://github.com/siddu-k/bashmanager/security/advisories/new).
2. If private reporting is unavailable, contact the maintainer privately through GitHub: [@siddu-k](https://github.com/siddu-k).

Please include:

- A clear description of the vulnerability and its impact
- Steps to reproduce or a minimal proof of concept
- Affected version, operating system, and shell environment
- Suggested fix or mitigation, if you have one

Do not include real secrets, passwords, or personal data in your report.

## Response timeline

| Action | Timeframe |
| --- | --- |
| Acknowledgement of report | Within 48 hours |
| Status update | Within 7 days |
| Patch or fix release | Within 30 days |

Timelines are best-effort targets. We will keep you updated if a fix takes longer, and we will coordinate disclosure with you after a patch is available.

## Scope

### In scope

- Bypassing script lock checks (reading, running, renaming, or deleting a locked script without its password)
- Path traversal or escaping the selected workspace through script paths, names, or command inputs
- Injection into shell invocations beyond the intended execution of a user-chosen script or command
- Exposure of passwords, password hashes, or local data to other users, logs, or the network
- Tauri capability, IPC, or Content Security Policy weaknesses that let untrusted content access native functionality
- Vulnerabilities in our Rust or frontend code that affect confidentiality, integrity, or availability

### Out of scope

- A script doing something malicious when you explicitly choose to run it. bashmanager is a script runner; executing local code is its purpose.
- Reading a script file directly from disk with another tool. Script locks gate actions inside bashmanager and do not encrypt files at rest.
- Vulnerabilities in the operating system, shell interpreters, Git, WebView2, or other third-party software. Report those to the respective vendor.
- Attacks that require an already-compromised machine or account.
- Missing hardening headers or best-practice suggestions with no demonstrated impact.

## Security design notes

- **Local-first:** bashmanager has no backend server, no accounts, and no telemetry. The WebView talks to the Rust core over Tauri IPC.
- **Workspace confinement:** Script paths are normalised and resolved inside the workspace before file operations. Unsupported extensions and escaping paths are rejected.
- **Least-privilege Tauri capabilities:** The main window receives core defaults, folder-open and confirmation dialogs, and only the window permissions required to update the title and close/destroy the window during the unsaved-changes flow. Native menu items emit fixed action IDs, and external links opened from the Help menu use hard-coded repository URLs.
- **Content Security Policy:** The Tauri config restricts scripts, styles, fonts, images, and connections to local assets and Tauri IPC.
- **Script locks:** Passwords are hashed with Argon2id and a random salt, verified in constant time by the Argon2 implementation, and the plaintext password is never stored. Passwords for unlocked scripts are held in memory for the current session only.
- **Plaintext files by design:** Scripts remain ordinary files in your workspace. Locks protect access inside the app, not the underlying filesystem.

## Safe harbour

We support good-faith security research that follows this policy. Please:

- Only test against installations and workspaces you own or have explicit permission to test.
- Avoid privacy violations, data destruction, and disruption to other users.
- Give us reasonable time to fix an issue before public disclosure.

We will not pursue legal action for accidental, good-faith security research conducted under this policy.

## References

- [bashmanager repository](https://github.com/siddu-k/bashmanager)
- [GitHub Security Advisories](https://docs.github.com/en/code-security/security-advisories)
- [GitHub private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
