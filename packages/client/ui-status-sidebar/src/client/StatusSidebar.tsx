/**
 * StatusSidebar: the right-details-column status panel, a Reasonix-style
 * read-only summary of the current session. Everything derivable client-side
 * (workspace, model, cache rates, token figures, throughput, estimated cost,
 * context pressure) is computed from the session snapshot and projections;
 * the host-dependent rows (git branch, provider balance) and the display
 * tunables (compact ratio, price table) arrive through the `/status` RPC
 * channel. The panel owns no state of its own beyond the fetched values.
 */

import { useEffect, useState } from 'react'
import type { ConversationNode } from '@deepseek-ai/dsh-client-runtime/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ContextPressureProjection, TokenUsageProjection } from '@deepseek-ai/dsh-token-meter/client'
import type {} from '@deepseek-ai/dsh-token-meter/client'
import type {} from '@deepseek-ai/dsh-session-stats/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { NS } from './locales.ts'
import type { PricingTable, StatusConfigValue } from '../wire.ts'
import {
  cacheHitRate, estimateCost, formatCost, formatPercent, formatThroughput, formatTokens,
  lastAssistantUsage, lastModel,
} from './metrics.ts'
import type { StatusProbe } from './probe.ts'
import css from './StatusSidebar.module.css'

/** Fold the durable session token usage into display buckets. */
export interface SessionUsageFacts {
  readonly billedInput: number
  readonly output: number
  readonly cache: number
  readonly total: number
  readonly avgHit: number | null
}

/** Fold the durable session token usage into display buckets. */
export function sessionUsageFacts(usage: TokenUsageProjection | undefined): SessionUsageFacts {
  const uncached = usage?.uncachedInputTokens ?? 0
  const output = usage?.outputTokens ?? 0
  const cacheRead = usage?.cacheReadTokens ?? 0
  const cacheWrite = usage?.cacheWriteTokens ?? 0
  const billedInput = uncached + cacheRead + cacheWrite
  return {
    billedInput,
    output,
    cache: cacheRead + cacheWrite,
    total: billedInput + output,
    avgHit: billedInput > 0 ? cacheRead / billedInput : null,
  }
}

/** Context occupancy as a rate in [0, 1], or null until both figures exist. */
export function contextPercent(pressure: ContextPressureProjection | undefined): number | null {
  const used = pressure?.projectedTokens ?? pressure?.pressureTokens
  if (used === undefined || pressure?.contextWindow === undefined || pressure.contextWindow <= 0) return null
  return Math.min(1, used / pressure.contextWindow)
}

/** One rendered metric row (label resolved by the component, value here). */
export interface StatusRow {
  readonly labelKey: StatusLabelKey
  readonly value: string
  readonly title?: string
}

/** The label keys the row builder emits (the `status` namespace metric keys). */
export type StatusLabelKey =
  | 'metric.workspace'
  | 'metric.model'
  | 'metric.gitBranch'
  | 'metric.thisHit'
  | 'metric.avgHit'
  | 'metric.sessionTokens'
  | 'metric.thisTokens'
  | 'metric.throughput'
  | 'metric.output'
  | 'metric.cache'
  | 'metric.thisCost'
  | 'metric.session'
  | 'metric.context'
  | 'metric.compact'
  | 'metric.sessionCost'
  | 'metric.balance'

/** Resolve the price table for one model, falling back to the `default` entry. */
export function priceFor(pricing: Record<string, PricingTable> | undefined, model: string | null): PricingTable | undefined {
  if (pricing === undefined) return undefined
  return (model !== null && pricing[model] !== undefined) ? pricing[model] : pricing.default
}

/** Session-level figures the rows derive from. */
export interface StatusRowsInput {
  readonly nodes: readonly ConversationNode[]
  readonly usage: TokenUsageProjection | undefined
  readonly pressure: ContextPressureProjection | undefined
  readonly turns: number | undefined
  readonly decodeTokens: number | undefined
  readonly decodeMs: number | undefined
  readonly config: StatusConfigValue | null
  readonly workspace: string | undefined
  readonly model: string | null
  readonly gitBranch: string | null
  readonly balance: string | null
}

/**
 * Build the display rows from the session facts. Pure: the component feeds it
 * the snapshot/projection values plus the fetched host values, and it returns
 * the rows in fixed display order.
 */
export function buildStatusRows(deps: StatusRowsInput): StatusRow[] {
  const facts = sessionUsageFacts(deps.usage)
  const last = lastAssistantUsage(deps.nodes)
  const thisHit = last !== undefined ? cacheHitRate(last) : null
  const price = priceFor(deps.config?.pricing, deps.model)
  const thisCost = last !== undefined && price !== undefined ? estimateCost(last, price) : null
  const sessionCost = price !== undefined ? estimateCost({
    inputTokens: deps.usage?.uncachedInputTokens ?? 0,
    outputTokens: deps.usage?.outputTokens ?? 0,
    cacheReadTokens: deps.usage?.cacheReadTokens ?? 0,
    cacheWriteTokens: deps.usage?.cacheWriteTokens ?? 0,
  }, price) : null
  const throughput = deps.decodeTokens !== undefined && deps.decodeMs !== undefined
    ? formatThroughput(deps.decodeTokens, deps.decodeMs)
    : null
  const compact = deps.config?.compactRatio ?? 0.8
  const workspace = deps.workspace !== undefined && deps.workspace !== ''
    ? deps.workspace.split(/[/\\]/).filter(Boolean).at(-1) ?? deps.workspace
    : null
  const rows: StatusRow[] = [
    { labelKey: 'metric.workspace', value: workspace ?? '—', ...(deps.workspace !== undefined ? { title: deps.workspace } : {}) },
    { labelKey: 'metric.model', value: deps.model ?? '—' },
    { labelKey: 'metric.gitBranch', value: deps.gitBranch ?? '—' },
    { labelKey: 'metric.thisHit', value: formatPercent(thisHit) ?? '—' },
    { labelKey: 'metric.avgHit', value: formatPercent(facts.avgHit) ?? '—' },
    { labelKey: 'metric.sessionTokens', value: formatTokens(facts.total) },
    { labelKey: 'metric.thisTokens', value: last !== undefined ? formatTokens(
      last.inputTokens + last.outputTokens + last.cacheReadTokens + last.cacheWriteTokens,
    ) : '—' },
    { labelKey: 'metric.throughput', value: throughput !== null ? `${throughput} tok/s` : '—' },
    { labelKey: 'metric.output', value: formatTokens(facts.output) },
    { labelKey: 'metric.cache', value: formatTokens(facts.cache) },
    { labelKey: 'metric.thisCost', value: thisCost !== null ? formatCost(thisCost) : '—' },
    { labelKey: 'metric.session', value: deps.turns !== undefined ? String(deps.turns) : '—' },
    { labelKey: 'metric.context', value: formatPercent(contextPercent(deps.pressure)) ?? '—' },
    { labelKey: 'metric.compact', value: `${Math.round(compact * 100)}%` },
    { labelKey: 'metric.sessionCost', value: sessionCost !== null ? formatCost(sessionCost) : '—' },
    { labelKey: 'metric.balance', value: deps.balance ?? '—' },
  ]
  return rows
}

/** Full composed props: the details slot's runtime kit plus the injected probe and the status locale seat. */
export type StatusSidebarProps = PropsRuntime<'details'> & PropsLocale<typeof NS> & { probe: StatusProbe }

/**
 * Details-column status panel for the current session.
 * @param props - session standard kit plus the injected `/status` probe and translator.
 * @returns the metric rows.
 */
export function StatusSidebar({ sessionId, useSession, useProjection, useSessions, probe, t }: StatusSidebarProps) {
  const nodes = useSession(s => s.chat.legacy.nodes)
  const usage = useProjection('tokenUsage')
  const pressure = useProjection('contextPressure')
  const stats = useProjection('sessionStats')
  const cwd = useSessions(list => list.byId[sessionId]?.cwd)
  const [gitBranch, setGitBranch] = useState<string | null>(null)
  const [balance, setBalance] = useState<string | null>(null)
  const [config, setConfig] = useState<StatusConfigValue | null>(null)

  useEffect(() => {
    let alive = true
    void Promise.all([
      probe.gitBranch(cwd ?? ''),
      probe.balance(),
      probe.config(),
    ]).then(([nextGit, nextBalance, nextConfig]) => {
      if (!alive) return
      setGitBranch(nextGit)
      setBalance(nextBalance)
      setConfig(nextConfig)
    })
    return () => { alive = false }
  }, [cwd, probe])

  const model = lastModel(nodes)
  const rows = buildStatusRows({
    nodes,
    usage,
    pressure,
    turns: stats?.turns,
    decodeTokens: stats?.decodeTokens,
    decodeMs: stats?.decodeMs,
    config,
    workspace: cwd,
    model,
    gitBranch,
    balance,
  })

  return (
    <section className={css.root} aria-label={t('sidebar.title')}>
      <header className={css.header}>{t('sidebar.title')}</header>
      <dl className={css.grid}>
        {rows.map(row => (
          <div className={css.row} key={row.labelKey}>
            <dt className={css.label}>{t(row.labelKey)}</dt>
            <dd className={css.value} title={row.title}>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
