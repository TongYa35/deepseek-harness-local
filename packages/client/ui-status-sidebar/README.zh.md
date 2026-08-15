# @deepseek-ai/dsh-client-ui-status-sidebar

[English](README.md) | 中文

右侧详情栏状态侧栏：一个参照 Reasonix 的当前会话只读摘要面板。该面板向 `details` 列表席位（Web 布局的右侧边栏）贡献一个条目，位于内置工具详情面板之上，展示工作区、模型、Git 分支、单次请求与会话的缓存命中率、token 数量、解码吞吐、估算 USD 费用、上下文占用、压缩阈值与提供商余额。

所有会话指标均来自框架标准套件——会话快照（`useSession`）与 `tokenUsage`、`contextPressure`、`sessionStats` 投影（`useProjection`）——因此面板不持有自己的数据。依赖宿主的行（Git 分支、余额）与显示参数（压缩比例、价格表）通过节点半边在 Connection 传输上注册的 `/status` 通用 RPC 通道（`ctx.connection.rpc.handle`）到达。浏览器半边的 `StatusProbe` 调用该通道，并将传输失败折叠为 `null`，因此通道缺失时面板优雅降级。

费用行为估算值，由 token 用量 × 可配置的每百万 token USD 价格表（`config.pricing`，按模型 id 键控，带 `default` 回退，与 DeepSeek 公开价格一致）计算得出。压缩阈值行默认 `0.8`（`config.compactRatio`），与基础压缩后端默认值一致。余额行以 `config.balanceCredential` 引用（默认 `DEEPSEEK_API_KEY`）通过凭据缝解析密钥后查询 `config.balanceUrl`（默认 `https://api.deepseek.com/user/balance`）。

Git 分支端点读取 `<cwd>/.git/HEAD`——符号 `ref: refs/heads/<branch>` 解析为分支名，分离的 40 位十六进制 HEAD 解析为短 sha，其他情况（或文件缺失）解析为 null。不启动任何子进程。

## 配置

| 键 | 默认值 | 含义 |
|---|---|---|
| `balanceUrl` | `https://api.deepseek.com/user/balance` | 以 `Authorization: Bearer <credential>` 查询的余额端点；未设置则禁用该行。 |
| `balanceCredential` | `DEEPSEEK_API_KEY` | 通过 `ctx.credentials` 解析的凭据引用。 |
| `compactRatio` | `0.8` | 压缩阈值行显示的上下文窗口比例。 |
| `pricing` | DeepSeek 公开价格 | 按模型 id 键控的每百万 token USD 价格，带 `default` 回退。 |

## 模型体验

无——本包向人类渲染宿主计算的会话状态，不接触任何提示词、消息、模式、流或工具结果。模型的会话视图仍由会话界面提供。

#### KV 缓存影响

无；本包从不组装或发送提供商请求。

## 已知限制与待办

- **费用行为估算值**——DSH 不跟踪提供商支出，因此面板根据 token 用量 × 可配置价格表推导费用，而非账单金额。
- **Git 分支只读且尽力而为**——端点读取会话工作目录中的 `.git/HEAD`，在非 git 工作树中报告 `null`；不校验与远程的一致性。
- **余额可选**——在配置 `balanceUrl` 且其凭据可解析前，该行保持 `—`。
