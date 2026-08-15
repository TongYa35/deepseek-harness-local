# Agent Note: Electron 桌面壳与 Cherry Studio 对齐的视觉 token

[English](2026-08-15-electron-desktop-shell-cherry-visual-tokens.md)

Status: implemented

## Problem

dsh 的产品面仅限浏览器（`dsh web` + `apps/web`），而我们被要求参照的 GUI——Cherry Studio——是桌面应用。由此产生两个缺口：现有 GUI 之上没有原生窗口壳；视觉主题（蓝灰 rgb 色板、平台字体栈）与 Cherry Studio 的暗色、oklch 中性色、Inter 字体的观感不同。

## Decision

**桌面壳作为兄弟进程，而非内嵌宿主。** `apps/desktop`（`@deepseek-ai/dsh-desktop`）是一个只含 Electron 主进程的包：它以普通 Node 子进程方式启动构建好的 `dsh` CLI（`web --port 0`），解析其打印的 `dsh web:` URL 行作为就绪信号，并在该 loopback URL 上打开一个 `BrowserWindow`。渲染进程就是 `dsh-web-app` 提供的标准 web GUI；没有 preload 脚本、没有 IPC 面、没有渲染端产物。外部 http(s) 链接交给 `shell.openExternal`，其他导航一律拒绝。退出会阻塞在子进程拆除上（Windows 用 `taskkill /T /F`，其他平台对 detached 进程组发 SIGTERM），让宿主为持久化状态走完自己的关闭路径。

**视觉对齐发生在 token 层。** `packages/client/ui-theme` 是对齐的唯一归属：`Inter` 前置于 `--dsw-font-family`，`design-platform.css` 的暗色分支采用 Cherry Studio 的 oklch 中性色阶（`--cs-neutral-*` 序列）及其表面锚点——基底 `oklch(0.209 0 0)`（Cherry `--cs-background` 的实色化，因为网页没有可合成的窗口表面）、侧边栏 `oklch(0.2393 0 0)`（Cherry `--cs-sidebar`）、弹层/卡片带 `oklch(0.27 0 0)`——并在替换静态引用之处采用 Cherry 的语义填充：边框（subtle 5% / border 10% / strong 20% / selected 30%）、升起按钮填充（白 10% = `--cs-secondary`）、用户消息气泡（`rgba(255,255,255,0.08)` = `--chat-user`）。输入卡片保持对色板阶梯 `850` 档的引用，该档现携带 0.27 弹层亮度。浅色分支、布局、几何与所有组件样式表均未改动：核心路径组件完全通过 `--dsw-*` token 解析，e2e 套件断言行为（token 翻转、重绘、字体族区分），从不锁定颜色字面量。

## Alternatives considered

### 为何不在 Electron 主进程内运行 harness 宿主？

Electron 的 Node 与预编译原生插件（以及整个 `@deepseek-ai/dsh` 依赖闭包）所面向的 Node 是不同 ABI，内嵌 Cordis 树会迫使每个原生依赖都做 electron-rebuild 管理。子进程模型原样复用已发布的 CLI，保持宿主的生命周期与沙箱不受影响，且与窗口相互独立地失败。

### 为何不做浏览器–宿主流量的 IPC 桥？

`dsh-host-webserver` 的 README 把 IPC 桥姿态列为未来 Electron 路径，但现有 loopback HTTP/WebSocket 载体在 Electron renderer 中原样可用，另建桥接只是增加第二条传输而无用户可见收益。因此壳像普通浏览器一样加载打印出的 loopback URL。

### 为何不移植 Cherry 的品牌绿？

绿色是 Cherry Studio 的品牌色，不属于被采纳的视觉风格层。dsh 保留自己的 DeepSeek 蓝品牌 token；对齐的只有中性色阶、字体与表面语义。

### 为何只对齐暗色分支？

要求对标的是 Cherry 的暗色主题；浅色分支保留既有值，其白色系结构与 Cherry 本就一致。改写浅色分支只会把评审面翻倍，而无对应的需求。

## Consequences

- 原生窗口壳通过 `pnpm run desktop:dev`（根脚本）可用，文档在 `apps/desktop/README.md`；Windows 桌面快捷方式通过 `apps/desktop/install-shortcut.ps1` 安装（幂等，指向仓库内的 electron.exe 并以应用目录为参数）。快捷方式与窗口/任务栏图标为 `apps/desktop/assets/icon.ico`——web favicon 重色为品牌蓝并由 `scripts/build-icon.mjs`（纯 Node 的 playwright 渲染，经 `build:icon` 运行）光栅化为 16/32/48/256；窗口经 BrowserWindow 的 `icon` 选项设置，并以 `setAppUserModelId('com.deepseek.harness')` 分组。其已知限制记录：可发布的安装包需捆绑 Node 运行时与 `@deepseek-ai/dsh` 闭包（Electron 的 Node 不能直接运行宿主），且 Windows 拆除基于 `taskkill`，因为 CLI 不运行在作业对象内。
- 暗色色板现在混用两种值语法（中性色阶用 `oklch()`，其余保留旧 `rgb()`/`rgba()`）。两者都是标准 CSS，且该混用仅限于暗色静态块。
- `pnpm-workspace.yaml` 新增 `electron: true` 与 `electron-winstaller: false` 构建脚本审批；`package.json` 新增 `desktop:dev` / `desktop:build`。
- 验证：`packages/client/ui-theme` 与 `ui-layout` 的 vitest 套件（120 个测试）通过，包括 `scrollbar-styles` 的 elevated-surface 阶梯检查——因保留了 `850` 档引用，输入卡片仍被视为 elevated；`cold-blank-session` 与 `onboarding-deepseek-config` web e2e 在重建的 dist 上通过；壳本身完成端到端冒烟（spawn、URL 解析、窗口加载、CDP token 读取）。
