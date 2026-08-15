/**
 * Wire vocabulary shared by both halves of the status-sidebar plugin: the
 * `/status` RPC channel name plus the request/result shapes the browser half
 * calls and the node half serves. Pure types plus one string constant, so
 * both the host bundle and the browser bundle inline it without platform
 * dependencies.
 * @module @deepseek-ai/dsh-client-ui-status-sidebar
 */

/** Generic Connection RPC channel serving the status endpoints. */
export const STATUS_CHANNEL = '/status' as const

/** `git-branch` request: the session working directory to inspect. */
export interface StatusGitBranchRequest {
  readonly cwd: string
}

/** `git-branch` result: the current branch, or null outside a git worktree. */
export interface StatusGitBranchValue {
  readonly branch: string | null
}

/** `balance` result: a ready-to-display balance string, or null when unavailable. */
export interface StatusBalanceValue {
  readonly display: string | null
}

/** Per-1M-token USD prices used for the estimated cost rows. */
export interface PricingTable {
  readonly input: number
  readonly output: number
  readonly cacheRead: number
  readonly cacheWrite: number
}

/** `config` result: display tunables served by the node half. */
export interface StatusConfigValue {
  readonly compactRatio: number
  readonly pricing: Record<string, PricingTable>
}
