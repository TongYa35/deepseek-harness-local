# `@deepseek-ai/dsh-desktop`

[English](README.md) | 中文

现有 dsh 浏览器 GUI 之上的 Electron 桌面壳。壳以普通 Node 子进程方式启动 `dsh web` 宿主，端口由操作系统在 loopback 上分配（`--port 0`），等待其打印的 `dsh web:` URL 行，然后在上面打开一个原生窗口。渲染进程就是 `dsh-web-app` 提供的标准 `@deepseek-ai/dsh-web-frontend` dist——本包不携带任何渲染端产物、preload 脚本或 IPC 面：浏览器与宿主的流量继续走普通浏览器所用的同一 HTTP/WebSocket loopback 连接。

GUI 的视觉风格在 token 层向 Cherry Studio 的设计 token 对齐（Inter 字体、oklch 中性色阶、10px 基准圆角）；布局与功能仍是 dsh web GUI 自己的。主题体系见 [`packages/client/ui-theme`](../../packages/client/ui-theme/README.md)。

## 用法

```sh
pnpm --filter @deepseek-ai/dsh-desktop run dev   # build the main process, then launch Electron
```

`dev` 运行本仓库构建好的 `dsh` CLI（`@deepseek-ai/dsh` 的 `lib/bin.js`），因此必须先执行过 `pnpm run build` 与 `pnpm run build:web`。Node 可执行文件取 `PATH` 上的 `node`；设置 `DSH_NODE` 可指定固定二进制。

窗口加载宿主打印的 URL，因此 `--port 0` 是常态：壳不配置也不预留端口。外部 `http(s)` 链接交给系统浏览器，其他导航一律拒绝。关闭最后一个窗口会拆除 dsh 子进程树（宿主拥有持久化状态，会走完自己的关闭路径）。

## 安装（桌面快捷方式）

构建产物就绪后（`pnpm run build` + `pnpm run build:web`），用以下命令创建或刷新桌面快捷方式：

```powershell
powershell -ExecutionPolicy Bypass -File apps/desktop/install-shortcut.ps1 [-Name "DeepSeek Harness"]
```

快捷方式以本包为应用目录启动仓库内的 `electron.exe`（与 `dev` 相同的组成方式，无需安装器）。脚本幂等：重复运行会在原处覆盖更新。快捷方式是指向仓库的指针，移动 checkout 后即失效——在新位置重新运行脚本即可修复。

快捷方式与窗口/任务栏图标是 `assets/icon.ico` 中的品牌鲸鱼标记，由 `apps/web/public/favicon.svg` 生成：

```sh
pnpm --filter @deepseek-ai/dsh-desktop run build:icon   # re-run when the favicon changes
```

任务栏分组标识为 `com.deepseek.harness`（通过 `setAppUserModelId` 设置，与 electron-builder 的 `appId` 一致）。

## 已知限制与后续工作

- **尚无打包分发** — `package:dir`（electron-builder `--dir`）演练打包流水线，但可安装的发行包必须把 Node 运行时与 `@deepseek-ai/dsh` 的 lib/依赖闭包作为额外资源带入；Electron 自带的 Node 不能直接运行宿主，因为预编译原生插件面向 Node ABI 而非 Electron ABI。
- **Windows 子进程拆除使用 `taskkill /T /F`** — CLI 不运行在 Windows 作业对象内，因此不会尝试优雅关闭宿主拥有的孙进程。

## Model Experience

无。壳只负责派生与监督进程；本包不组装任何模型请求。

#### KV Cache effect

无；本包既不组装也不发送 provider 请求。
