# @deepseek-ai/dsh-client-ui-status-sidebar

English | [中文](README.zh.md)

Right-details-column status sidebar: a Reasonix-style read-only summary of the current session. The panel contributes one entry to the `details` list seat (the right sidebar of the web layout) above the shipped tool-details panel, and shows the workspace, the model, the git branch, per-request and session cache-hit rates, token figures, decode throughput, estimated USD cost, context occupancy, the compaction threshold, and the provider balance.

All session figures derive from the framework standard kit — the conversation snapshot (`useSession`) and the `tokenUsage`, `contextPressure`, and `sessionStats` projections (`useProjection`) — so the panel adds no data of its own. The host-dependent rows (git branch, balance) and the display tunables (compact ratio, price table) arrive through the `/status` generic RPC channel that the node half registers on the Connection transport (`ctx.connection.rpc.handle`). The browser half's `StatusProbe` calls that channel and folds transport failures into `null`, so the panel degrades gracefully when the channel is absent.

Cost rows are estimates computed from token usage × a configurable per-1M-token USD price table (`config.pricing`, keyed by model id with a `default` fallback matching DeepSeek's published rates). The compact-threshold row defaults to `0.8` (`config.compactRatio`), matching the basic compaction backend's default. The balance row queries `config.balanceUrl` (default `https://api.deepseek.com/user/balance`) with the `config.balanceCredential` reference (default `DEEPSEEK_API_KEY`) resolved through the credentials seam.

The git-branch endpoint reads `<cwd>/.git/HEAD` — a symbolic `ref: refs/heads/<branch>` resolves to the branch name, a detached 40-hex HEAD to its short sha, and anything else (or a missing file) to null. No subprocess is spawned.

## Config

| Key | Default | Meaning |
|---|---|---|
| `balanceUrl` | `https://api.deepseek.com/user/balance` | Balance endpoint queried with `Authorization: Bearer <credential>`; unset disables the row. |
| `balanceCredential` | `DEEPSEEK_API_KEY` | Credential reference resolved through `ctx.credentials`. |
| `compactRatio` | `0.8` | Context-window fraction shown on the 压缩阈值 row. |
| `pricing` | DeepSeek published rates | Per-1M-token USD prices keyed by model id with a `default` fallback. |

## Model Experience

None, as this package renders host-computed session state for a human and touches no prompt, message, schema, stream, or tool result. The model's own view of the session stays with the conversation surface.

#### KV Cache effect

None; the package never assembles or sends provider requests.

## Known Limitations and Deferred Work

- **Cost rows are estimates** — DSH does not track provider spend, so the panel derives cost from token usage × a configurable price table rather than an invoiced figure.
- **Git branch is read-only and best-effort** — the endpoint reads `.git/HEAD` in the session working directory and reports `null` outside a git worktree; it does not verify the branch against the remote.
- **Balance is optional** — the row stays `—` until `balanceUrl` is configured and its credential resolves.
