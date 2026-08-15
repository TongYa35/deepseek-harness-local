# Agent Note: Electron desktop shell and Cherry Studio-aligned visual tokens

[中文](2026-08-15-electron-desktop-shell-cherry-visual-tokens.zh.md)

Status: implemented

## Problem

The dsh product surface was browser-only (`dsh web` + `apps/web`), while the reference GUI we were asked to follow — Cherry Studio — is a desktop application. Two gaps followed: no native window shell over the existing GUI, and a visual theme (blue-gray rgb palette, platform font stack) that read differently from Cherry Studio's dark, oklch-neutral, Inter-set look.

## Decision

**Desktop shell as sibling process, not embedded host.** `apps/desktop` (`@deepseek-ai/dsh-desktop`) is an Electron main-process-only package: it spawns the built `dsh` CLI (`web --port 0`) as a plain Node child process, parses the printed `dsh web:` URL line as its ready signal, and opens one `BrowserWindow` on that loopback URL. The renderer is the stock web GUI served by `dsh-web-app`; there is no preload script, no IPC surface, and no renderer bundle. External http(s) links hand off to `shell.openExternal`; other navigations are refused. Quit blocks on child teardown (`taskkill /T /F` on Windows, detached process group SIGTERM elsewhere) so the host gets its shutdown path for durable state.

**Visual alignment at the token layer.** `packages/client/ui-theme` is the single home of the alignment: `Inter` leads `--dsw-font-family`, and the dark branch of `design-platform.css` carries Cherry Studio's oklch neutral scale (`--cs-neutral-*` sequence) with its surface anchors — base `oklch(0.209 0 0)` (Cherry `--cs-background` solid, since a web page has no window surface to composite against), sidebar `oklch(0.2393 0 0)` (Cherry `--cs-sidebar`), popover/card band `oklch(0.27 0 0)` — plus Cherry's semantic fills where they replace a static reference: borders (subtle 5% / border 10% / strong 20% / selected 30%), elevated button fill (white 10% = `--cs-secondary`), user-message bubble (`rgba(255,255,255,0.08)` = `--chat-user`). The composer card keeps its palette-ladder reference to the `850` rung, which now carries the 0.27 popover lightness. The light branch, layout, geometry, and every component sheet are untouched: core-path components resolve entirely through `--dsw-*` tokens, and the e2e suite asserts behavior (token flips, repaint, font-family distinctness), never color literals.

## Alternatives considered

### Why not run the harness host inside the Electron main process?

Electron's Node runs a different ABI than the Node the prebuilt native addons (and the whole `@deepseek-ai/dsh` dependency closure) target, so embedding the Cordis tree would force electron-rebuild management for every native dependency. The subprocess model reuses the shipped CLI unmodified, keeps the host's lifecycle and sandboxing intact, and fails independently of the window.

### Why not an IPC bridge for browser–host traffic?

`dsh-host-webserver`'s README names the IPC-bridge posture as the future Electron path, but the existing loopback HTTP/WebSocket carriers work unchanged from an Electron renderer, and building the bridge would add a second transport with no user-visible benefit. The shell therefore loads the printed loopback URL like any browser.

### Why not port Cherry's brand green?

The green is Cherry Studio's brand color, not part of the visual-style layer being adopted. dsh keeps its DeepSeek blue brand tokens; only the neutral scale, typography, and surface semantics align.

### Why align only the dark branch?

The requested look is Cherry's dark theme; the light branch keeps its shipped values, which already share Cherry's white-based structure. A light-branch rewrite would double the review surface for no requested outcome.

## Consequences

- A native window shell exists via `pnpm run desktop:dev` (root script), documented in `apps/desktop/README.md`; a Windows desktop shortcut installs through `apps/desktop/install-shortcut.ps1` (idempotent, points at the workspace's electron.exe with the app directory as argument). The shortcut and window/taskbar icon are `apps/desktop/assets/icon.ico` — the web favicon recolorized in brand blue and rasterized at 16/32/48/256 by `scripts/build-icon.mjs` (a plain-Node playwright render, run via `build:icon`); the window sets it through BrowserWindow's `icon` option and groups under `setAppUserModelId('com.deepseek.harness')`. The Known Limitations record that a shippable installer needs a bundled Node runtime plus the `@deepseek-ai/dsh` closure (Electron's Node cannot run the host directly) and that Windows teardown is `taskkill`-based because the CLI runs outside a job object.
- The dark palette now mixes two value syntaxes (`oklch()` for the neutral scale, legacy `rgb()`/`rgba()` elsewhere). Both are standard CSS and the split is confined to the dark static block.
- `pnpm-workspace.yaml` gains `electron: true` and `electron-winstaller: false` build-script approvals; `package.json` gains `desktop:dev` / `desktop:build`.
- Verification: `packages/client/ui-theme` + `ui-layout` vitest suites (120 tests) pass, including `scrollbar-styles`'s elevated-surface ladder check, which still sees the composer card as elevated because the `850` rung reference was preserved; `cold-blank-session` and `onboarding-deepseek-config` web e2e pass on the rebuilt dist; the shell itself was smoke-tested end to end (spawn, URL parse, window load, token readout via CDP).
