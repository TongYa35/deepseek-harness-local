# `@deepseek-ai/dsh-desktop`

English | [中文](README.zh.md)

Electron desktop shell over the existing dsh browser GUI. The shell spawns the `dsh web` host as a plain Node child process on an OS-assigned loopback port (`--port 0`), waits for the printed `dsh web:` URL line, and opens one native window on it. The renderer is the stock `@deepseek-ai/dsh-web-frontend` dist served by `dsh-web-app` — this package ships no renderer bundle, no preload script, and no IPC surface: browser–host traffic keeps riding the same HTTP/WebSocket loopback connection the ordinary browser uses.

The visual style of the GUI is aligned with Cherry Studio's design tokens (Inter typeface, oklch neutral scale, 10px base radius) at the token layer; the layout and feature set remain the dsh web GUI's own. See [`packages/client/ui-theme`](../../packages/client/ui-theme/README.md) for the theme system.

## Usage

```sh
pnpm --filter @deepseek-ai/dsh-desktop run dev   # build the main process, then launch Electron
```

`dev` runs the built `dsh` CLI from this workspace (`@deepseek-ai/dsh`'s `lib/bin.js`), so `pnpm run build` and `pnpm run build:web` must have produced it first. The Node executable is `node` on `PATH`; set `DSH_NODE` to pin a specific binary.

The window loads whatever the host prints, so `--port 0` is the norm: no port is configured or reserved by the shell. External `http(s)` links hand off to the system browser; other navigations are refused. Closing the last window tears down the dsh child tree (the host owns durable state and gets its shutdown path).

## Install (desktop shortcut)

Once the build outputs exist (`pnpm run build` + `pnpm run build:web`), create or refresh a desktop shortcut with:

```powershell
powershell -ExecutionPolicy Bypass -File apps/desktop/install-shortcut.ps1 [-Name "DeepSeek Harness"]
```

The shortcut launches the workspace's `electron.exe` with this package as the app directory (same composition as `dev`, no installer). It is idempotent: re-running overwrites the previous shortcut in place. The shortcut is a pointer into the repository, so moving the checkout breaks it — re-run the script from the new location to repair.

The shortcut and the window/taskbar icon are the branded whale mark in `assets/icon.ico`, generated from `apps/web/public/favicon.svg`:

```sh
pnpm --filter @deepseek-ai/dsh-desktop run build:icon   # re-run when the favicon changes
```

The taskbar grouping id is `com.deepseek.harness` (set via `setAppUserModelId`, matching electron-builder's `appId`).

## Known Limitations and Deferred Work

- **No packaged distribution yet** — `package:dir` (electron-builder `--dir`) exercises the packaging pipeline, but a shippable installer must bundle a Node runtime plus the `@deepseek-ai/dsh` lib/closure as extra resources; Electron's own Node cannot run the host directly because prebuilt native addons target the Node ABI, not Electron's.
- **Windows child teardown uses `taskkill /T /F`** — the CLI is not spawned inside a Windows job object, so graceful shutdown of host-owned grandchildren is not attempted there.

## Model Experience

None. The shell spawns and supervises a process; nothing here composes a model request.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.
