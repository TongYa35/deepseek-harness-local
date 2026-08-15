/**
 * Pure display derivations for the status sidebar. Every function is a
 * total conversion of the inputs — no I/O, no state — so the panel component
 * stays a thin reader and the figures stay unit-testable.
 * @module @deepseek-ai/dsh-client-ui-status-sidebar
 */

import type { ConversationNode } from '@deepseek-ai/dsh-client-runtime/client'
import type { PricingTable } from '../wire.ts'

/** Token counts for one request, tolerating absent cache fields (the `unknown` node usage). */
export interface RequestTokens {
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
}

/** Per-1M-token USD price of one request's billed buckets. */
export function estimateCost(tokens: RequestTokens, price: PricingTable): number {
  return (
    tokens.inputTokens * price.input
    + tokens.outputTokens * price.output
    + tokens.cacheReadTokens * price.cacheRead
    + tokens.cacheWriteTokens * price.cacheWrite
  ) / 1_000_000
}

/** Billed prompt-side input of one request (the three disjoint buckets). */
export function billedInput(tokens: RequestTokens): number {
  return tokens.inputTokens + tokens.cacheReadTokens + tokens.cacheWriteTokens
}

/** Cache-hit share of a request's billed input, or null when nothing was billed. */
export function cacheHitRate(tokens: RequestTokens): number | null {
  const billed = billedInput(tokens)
  if (billed <= 0) return null
  return tokens.cacheReadTokens / billed
}

/** Parse an assistant node's opaque `usage` into the request-token shape (zeros for absent fields). */
export function requestTokensOf(usage: unknown): RequestTokens {
  if (typeof usage !== 'object' || usage === null) {
    return { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
  }
  const record = usage as Record<string, unknown>
  const numberOr = (key: string): number => typeof record[key] === 'number' ? record[key] : 0
  return {
    inputTokens: numberOr('inputTokens'),
    outputTokens: numberOr('outputTokens'),
    cacheReadTokens: numberOr('cacheReadTokens'),
    cacheWriteTokens: numberOr('cacheWriteTokens'),
  }
}

/** The newest assistant node whose usage is present, or undefined. */
export function lastAssistantUsage(nodes: readonly ConversationNode[]): RequestTokens | undefined {
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    const node = nodes[index]
    if (node?.kind !== 'assistant') continue
    if (node.usage === undefined) continue
    return requestTokensOf(node.usage)
  }
  return undefined
}

/** The newest assistant node's model identity (request config or provenance), or null. */
export function lastModel(nodes: readonly ConversationNode[]): string | null {
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    const node = nodes[index]
    if (node?.kind !== 'assistant') continue
    const configured = node.requestConfig?.model
    if (typeof configured === 'string' && configured.length > 0) return configured
    const proven = node.provenance?.model
    if (typeof proven === 'string' && proven.length > 0) return proven
  }
  return null
}

/** Compact token count: 517 / 12.2K / 517K / 1.2M (one decimal under three digits). */
export function formatTokens(n: number): string {
  const scaled = (value: number): string =>
    value >= 100 ? String(Math.round(value)) : String(Math.round(value * 10) / 10)
  if (n < 1_000) return String(n)
  if (n < 1_000_000) return `${scaled(n / 1_000)}K`
  return `${scaled(n / 1_000_000)}M`
}

/** Throughput in tokens per second, rounded to one decimal. */
export function formatThroughput(tokens: number, decodeMs: number): string | null {
  if (decodeMs <= 0) return null
  const perSecond = (tokens / decodeMs) * 1_000
  return String(Math.round(perSecond * 10) / 10)
}

/** Format a share as an integer percent, or null when the share is absent. */
export function formatPercent(rate: number | null): string | null {
  if (rate === null) return null
  return `${String(Math.round(rate * 100))}%`
}

/** Format a USD cost with four decimals (sub-cent figures are the norm for a request). */
export function formatCost(cost: number): string {
  return `$${cost.toFixed(4)}`
}
