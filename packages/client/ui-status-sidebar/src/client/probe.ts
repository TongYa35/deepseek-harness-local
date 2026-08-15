/**
 * StatusProbe: the browser-side caller of the node half's `/status` RPC
 * channel. Each method maps one channel endpoint to a display value, folding
 * transport failures into `null` so the panel degrades gracefully when the
 * host channel is absent.
 * @module @deepseek-ai/dsh-client-ui-status-sidebar
 */

import type { ConnectionHandle } from '@deepseek-ai/dsh-api-remotes/client'
import { STATUS_CHANNEL } from '../wire.ts'
import type { StatusBalanceValue, StatusConfigValue, StatusGitBranchValue } from '../wire.ts'

/**
 * Thin RPC client for the status endpoints. The connection handle is injected
 * by the plugin's apply (never constructed by a component), and every method
 * resolves to a display-ready value or null.
 */
export class StatusProbe {
  /**
   * @param connection - the browser Connection handle exposing the generic RPC channel.
   */
  constructor(private readonly connection: ConnectionHandle) {}

  /** Resolve the current git branch of one working directory, or null. */
  async gitBranch(cwd: string): Promise<string | null> {
    if (cwd === '') return null
    const result = await this.connection.rpc.call(STATUS_CHANNEL, 'git-branch', { cwd })
    if (!result.ok) return null
    return (result.value as StatusGitBranchValue).branch
  }

  /** Resolve the provider balance display string, or null. */
  async balance(): Promise<string | null> {
    const result = await this.connection.rpc.call(STATUS_CHANNEL, 'balance', {})
    if (!result.ok) return null
    return (result.value as StatusBalanceValue).display
  }

  /** Resolve the display tunables (compact ratio + price table), or null. */
  async config(): Promise<StatusConfigValue | null> {
    const result = await this.connection.rpc.call(STATUS_CHANNEL, 'config', {})
    if (!result.ok) return null
    return result.value as StatusConfigValue
  }
}
