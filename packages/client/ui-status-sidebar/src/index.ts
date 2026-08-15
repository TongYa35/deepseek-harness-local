/**
 * Status-sidebar plugin, node half: serves the generic `/status` RPC channel
 * the browser half reads. Two endpoints back the sidebar's host-dependent
 * rows — `git-branch` (reads `.git/HEAD` in the session working directory,
 * no subprocess) and `balance` (queries a configurable balance URL with the
 * configured credential) — plus `config`, which carries the display tunables
 * (compact ratio and the estimated-cost price table) so the browser half
 * stays a pure reader.
 *
 * The channel is registered on the shared Connection transport
 * (`ctx.connection.rpc.handle`) exactly like the gateway's `/api` interceptor,
 * so it inherits the transport's loopback trust fence.
 * @module @deepseek-ai/dsh-client-ui-status-sidebar
 */

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { z as zod } from 'zod'
import type { HostConnectionHandle } from '@deepseek-ai/dsh-client-connection'
import type { ConnectionRpcHandler } from '@deepseek-ai/dsh-client-connection'
import type { ResolvedCredential } from '@deepseek-ai/dsh-credentials'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type { RpcResult } from '@deepseek-ai/dsh-host-apiproxy/api'
import { STATUS_CHANNEL, type PricingTable } from './wire.ts'

/** Wire vocabulary shared with the browser half (types only on that side). */
export type { StatusBalanceValue, StatusConfigValue, StatusGitBranchValue } from './wire.ts'
export { STATUS_CHANNEL } from './wire.ts'
export type { PricingTable } from './wire.ts'

/** Cordis plugin name. */
export const name = 'ui-status-sidebar'

/** Required services: the host Connection transport (credentials stays optional — only the balance row reads it). */
export const inject = ['connection']

/** Plugin config: balance endpoint and the display tunables. */
export interface Config {
  /** Balance URL queried with `Authorization: Bearer <credential>`; unset disables the balance row. */
  balanceUrl?: string
  /** Credential reference resolved for the balance request. Defaults to `DEEPSEEK_API_KEY`. */
  balanceCredential?: string
  /** Context-window fraction that triggers compaction, shown on the 压缩阈值 row. Defaults to `0.8`. */
  compactRatio?: number
  /** Per-1M-token USD prices for estimated cost rows, keyed by model id with a `default` fallback. */
  pricing?: Record<string, PricingTable>
}

export const Config = zod.object({
  balanceUrl: zod.string().optional(),
  balanceCredential: zod.string().optional(),
  compactRatio: zod.number().min(0).max(1).optional(),
  pricing: zod.record(zod.string(), zod.object({
    input: zod.number().min(0),
    output: zod.number().min(0),
    cacheRead: zod.number().min(0),
    cacheWrite: zod.number().min(0),
  })).optional(),
})

/** Default price table matching DeepSeek's published per-1M-token USD rates at the time of writing. */
const DEFAULT_PRICING: Record<string, PricingTable> = {
  default: { input: 0.27, output: 1.1, cacheRead: 0.07, cacheWrite: 0.27 },
  'deepseek-chat': { input: 0.27, output: 1.1, cacheRead: 0.07, cacheWrite: 0.27 },
  'deepseek-reasoner': { input: 0.55, output: 2.19, cacheRead: 0.14, cacheWrite: 0.55 },
}

/** Read `ref: refs/heads/<branch>` from `.git/HEAD`, or the short sha when detached. */
async function readGitBranch(cwd: string): Promise<string | null> {
  let head: string
  try {
    head = await readFile(join(cwd, '.git', 'HEAD'), 'utf8')
  } catch {
    return null
  }
  const ref = head.trim()
  const symbolic = ref.match(/^ref:\s*refs\/heads\/(.+)$/)
  const branch = symbolic?.[1]
  if (branch !== undefined) return branch
  if (/^[0-9a-f]{40}$/i.test(ref)) return ref.slice(0, 7)
  return null
}

/** Resolve the balance credential to its secret, or undefined when unconfigured. */
async function resolveKey(ctx: Context, ref: string): Promise<ResolvedCredential | undefined> {
  const credentials = ctx.get('credentials')
  if (credentials === undefined) return undefined
  return await credentials.resolve(credentialRef(ref))
}

/** Query the balance URL; any failure yields null so the row degrades gracefully. */
async function queryBalance(ctx: Context, config: Config): Promise<{ display: string } | null> {
  const balanceUrl = config.balanceUrl
  if (balanceUrl === undefined) return null
  const credential = await resolveKey(ctx, config.balanceCredential ?? 'DEEPSEEK_API_KEY')
  if (credential === undefined) return null
  try {
    const response = await fetch(balanceUrl, {
      headers: { authorization: `Bearer ${credential.value}` },
    })
    if (!response.ok) return null
    const body = await response.json() as { balance_infos?: unknown }
    const infos = body.balance_infos
    if (!Array.isArray(infos) || infos.length === 0) return null
    const first: unknown = infos[0]
    if (typeof first !== 'object' || first === null) return null
    const info = first as { total_balance?: unknown; currency?: unknown }
    if (typeof info.total_balance !== 'number') return null
    const currency = typeof info.currency === 'string' ? info.currency : ''
    return { display: `${info.total_balance.toFixed(2)} ${currency}`.trim() }
  } catch {
    return null
  }
}

/**
 * Mount the `/status` channel: git-branch, balance, and config endpoints.
 * @param ctx - host plugin context carrying connection and credentials.
 * @param config - validated {@link Config}.
 */
export function apply(ctx: Context, config: Config): void {
  const handler: ConnectionRpcHandler = async (endpoint, payload) => {
    switch (endpoint) {
      case 'git-branch': {
        const cwd = (payload as { cwd?: unknown } | null)?.cwd
        const value = typeof cwd === 'string' && cwd.length > 0 ? await readGitBranch(cwd) : null
        const result: RpcResult<{ branch: string | null }> = { ok: true, value: { branch: value } }
        return result
      }
      case 'balance': {
        const value = await queryBalance(ctx, config)
        const result: RpcResult<{ display: string | null }> = { ok: true, value: { display: value?.display ?? null } }
        return result
      }
      case 'config': {
        const value = {
          compactRatio: config.compactRatio ?? 0.8,
          pricing: { ...DEFAULT_PRICING, ...config.pricing },
        }
        const result: RpcResult<{ compactRatio: number; pricing: Record<string, PricingTable> }> = { ok: true, value }
        return result
      }
      default: {
        const result: RpcResult<never> = {
          ok: false,
          error: { code: 'bad-request', message: `unknown status endpoint "${endpoint}"`, details: { issues: [] } },
        }
        return result
      }
    }
  }
  ctx.effect(() => {
    const connection = ctx.get('connection') as HostConnectionHandle
    const dispose = connection.rpc.handle(STATUS_CHANNEL, handler, { authority: 'loopback' })
    return () => { void dispose() }
  }, 'ui-status-sidebar: /status channel')
}
