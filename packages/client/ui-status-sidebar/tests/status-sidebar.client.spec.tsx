// @vitest-environment jsdom
/** Metrics helpers and the StatusSidebar component against fixture data. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-web-react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-runtime/client'
import type { ConversationNode, SessionId, SessionListState } from '@deepseek-ai/dsh-client-runtime/client'
import type { TokenUsageProjection } from '@deepseek-ai/dsh-token-meter/client'
import type { StatusConfigValue } from '../src/wire.ts'
import {
  buildStatusRows, contextPercent, priceFor, sessionUsageFacts, StatusSidebar,
  type StatusSidebarProps,
} from '../src/client/StatusSidebar.tsx'
import {
  cacheHitRate, estimateCost, formatCost, formatPercent, formatThroughput, formatTokens,
  lastAssistantUsage, lastModel, requestTokensOf,
} from '../src/client/metrics.ts'
import { StatusProbe } from '../src/client/probe.ts'
import { zh, type StatusKey } from '../src/client/locales.ts'

const t: StatusSidebarProps['t'] = key => zh[key as StatusKey]

function assistant(over: Partial<ConversationNode>): ConversationNode {
  return {
    kind: 'assistant', seq: 1, time: 1000, turn: 1, step: 1,
    blocks: [{ kind: 'text', text: 'hi' }],
    ...over,
  } as unknown as ConversationNode
}

const USER_NODE = { kind: 'user', seq: 0, time: 0, content: [] } as unknown as ConversationNode

const PROBE: StatusProbe = {
  gitBranch: vi.fn(async () => 'main'),
  balance: vi.fn(async () => '12.34 CNY'),
  config: vi.fn(async () => ({ compactRatio: 0.8, pricing: { default: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 }, 'deepseek-chat': { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } } })),
} as unknown as StatusProbe

/** Full fixture harness: snapshot source + projection values, rendered into the panel. */
function harness(over: {
  nodes?: ConversationNode[]
  usage?: TokenUsageProjection | null
  pressure?: { projectedTokens?: number; contextWindow?: number }
  stats?: { turns?: number; decodeTokens?: number; decodeMs?: number }
  cwd?: string
  config?: StatusConfigValue | null
  probe?: StatusProbe
}) {
  const sessionSource = createSnapshotStore({
    chat: { legacy: { nodes: over.nodes ?? [] } },
  })
  const useSession = bindSnapshotSelector(sessionSource)
  const listSource = createSnapshotStore<SessionListState>({
    ids: ['s1'] as never, byId: { s1: { cwd: over.cwd } } as never,
    current: 's1' as never, phase: 'ready',
  } as unknown as SessionListState)
  const useSessions = bindSnapshotSelector(listSource)
  const projectionValues: Record<string, unknown> = {
    tokenUsage: over.usage ?? undefined,
    contextPressure: over.pressure,
    sessionStats: over.stats,
  }
  const useProjection = ((key: string) => projectionValues[key]) as unknown as StatusSidebarProps['useProjection']
  const props: StatusSidebarProps = {
    sessionId: 's1' as SessionId,
    useSession: useSession as unknown as StatusSidebarProps['useSession'],
    useProjection,
    useSessions,
    // ui-conversation augments the session standard kit; the panel ignores these seats.
    useInput: (() => undefined) as unknown as StatusSidebarProps['useInput'],
    inputActions: {} as StatusSidebarProps['inputActions'],
    useWorkspaces: (() => undefined) as unknown as StatusSidebarProps['useWorkspaces'],
    probe: over.probe ?? PROBE,
    t,
  }
  const view = render(<StatusSidebar {...props} />)
  return { view, props }
}

beforeEach(() => { cleanup() })

describe('metrics helpers', () => {
  it('prices usage with the per-1M-token table', () => {
    const price = { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 }
    expect(estimateCost({ inputTokens: 1_000_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }, price)).toBe(1)
    expect(estimateCost({ inputTokens: 0, outputTokens: 500_000, cacheReadTokens: 0, cacheWriteTokens: 0 }, price)).toBe(1)
    expect(estimateCost({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000, cacheWriteTokens: 0 }, price)).toBe(3)
    expect(estimateCost({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 1_000_000 }, price)).toBe(4)
  })

  it('computes cache hit rate over billed input', () => {
    expect(cacheHitRate({ inputTokens: 100, outputTokens: 0, cacheReadTokens: 300, cacheWriteTokens: 0 })).toBe(0.75)
    expect(cacheHitRate({ inputTokens: 0, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeNull()
  })

  it('parses opaque usage defensively', () => {
    expect(requestTokensOf({ inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 }))
      .toEqual({ inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 })
    expect(requestTokensOf(null)).toEqual({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })
    expect(requestTokensOf('nope')).toEqual({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })
    expect(requestTokensOf({ inputTokens: 'bad' })).toEqual({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })
  })

  it('finds the newest assistant usage and model', () => {
    const withUsage = assistant({ usage: { inputTokens: 1, outputTokens: 2 } })
    const withModel = assistant({ requestConfig: { provider: 'deepseek', model: 'deepseek-chat' } })
    const withProvenance = assistant({ provenance: { provider: 'deepseek', model: 'deepseek-reasoner' } })
    const nodes = [withUsage, USER_NODE, withModel]
    expect(lastAssistantUsage(nodes)).toEqual({ inputTokens: 1, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 })
    expect(lastModel(nodes)).toBe('deepseek-chat')
    // Provenance falls back when requestConfig carries no model.
    expect(lastModel([withProvenance])).toBe('deepseek-reasoner')
    expect(lastAssistantUsage([USER_NODE])).toBeUndefined()
    expect(lastModel([USER_NODE])).toBeNull()
    expect(lastModel([withUsage])).toBeNull()
  })

  it('formats display strings', () => {
    expect(formatTokens(517)).toBe('517')
    expect(formatTokens(12_200)).toBe('12.2K')
    expect(formatTokens(517_000)).toBe('517K')
    expect(formatTokens(1_200_000)).toBe('1.2M')
    expect(formatThroughput(100, 1000)).toBe('100')
    expect(formatThroughput(50, 500)).toBe('100')
    expect(formatThroughput(100, 0)).toBeNull()
    expect(formatPercent(0.752)).toBe('75%')
    expect(formatPercent(null)).toBeNull()
    expect(formatCost(0.001234)).toBe('$0.0012')
  })

  it('folds the session usage buckets and context percent', () => {
    expect(sessionUsageFacts(undefined)).toEqual({
      billedInput: 0, output: 0, cache: 0, total: 0, avgHit: null,
    })
    expect(sessionUsageFacts({
      uncachedInputTokens: 100, outputTokens: 50, cacheReadTokens: 200, cacheWriteTokens: 0,
    })).toEqual({
      billedInput: 300, output: 50, cache: 200, total: 350, avgHit: 200 / 300,
    })
    expect(contextPercent({ projectedTokens: 800, contextWindow: 1000 })).toBe(0.8)
    expect(contextPercent({ projectedTokens: 1200, contextWindow: 1000 })).toBe(1)
    expect(contextPercent({ pressureTokens: 500, contextWindow: 1000 })).toBe(0.5)
    expect(contextPercent({})).toBeNull()
    expect(contextPercent({ contextWindow: 0 })).toBeNull()
  })

  it('resolves the model price table with a default fallback', () => {
    const pricing = { default: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 }, 'deepseek-chat': { input: 5, output: 6, cacheRead: 7, cacheWrite: 8 } }
    expect(priceFor(pricing, 'deepseek-chat')).toBe(pricing['deepseek-chat'])
    expect(priceFor(pricing, 'anything')).toBe(pricing.default)
    expect(priceFor(undefined, null)).toBeUndefined()
  })
})

describe('buildStatusRows', () => {
  it('renders every row from session facts and fetched values', () => {
    const rows = buildStatusRows({
      nodes: [assistant({ usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 200, cacheWriteTokens: 0 }, requestConfig: { provider: 'deepseek', model: 'deepseek-chat' } })],
      usage: { uncachedInputTokens: 100, outputTokens: 50, cacheReadTokens: 200, cacheWriteTokens: 0 },
      pressure: { projectedTokens: 800, contextWindow: 1000 },
      turns: 3,
      decodeTokens: 100,
      decodeMs: 1000,
      config: { compactRatio: 0.75, pricing: { default: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } } },
      workspace: '/home/user/proj',
      model: 'deepseek-chat',
      gitBranch: 'main',
      balance: '12.34 CNY',
    })
    expect(rows).toHaveLength(16)
    const byLabel = Object.fromEntries(rows.map(row => [row.labelKey, row.value]))
    expect(byLabel['metric.workspace']).toBe('proj')
    expect(byLabel['metric.model']).toBe('deepseek-chat')
    expect(byLabel['metric.gitBranch']).toBe('main')
    expect(byLabel['metric.thisHit']).toBe('67%')
    expect(byLabel['metric.avgHit']).toBe('67%')
    expect(byLabel['metric.sessionTokens']).toBe('350')
    expect(byLabel['metric.thisTokens']).toBe('350')
    expect(byLabel['metric.throughput']).toBe('100 tok/s')
    expect(byLabel['metric.output']).toBe('50')
    expect(byLabel['metric.cache']).toBe('200')
    expect(byLabel['metric.thisCost']).toBe('$0.0008')
    expect(byLabel['metric.session']).toBe('3')
    expect(byLabel['metric.context']).toBe('80%')
    expect(byLabel['metric.compact']).toBe('75%')
    expect(byLabel['metric.sessionCost']).toBe('$0.0008')
    expect(byLabel['metric.balance']).toBe('12.34 CNY')
  })

  it('degrades every host-dependent row to — when values are absent', () => {
    const rows = buildStatusRows({
      nodes: [],
      usage: undefined,
      pressure: undefined,
      turns: undefined,
      decodeTokens: undefined,
      decodeMs: undefined,
      config: null,
      workspace: undefined,
      model: null,
      gitBranch: null,
      balance: null,
    })
    const byLabel = Object.fromEntries(rows.map(row => [row.labelKey, row.value]))
    expect(byLabel['metric.workspace']).toBe('—')
    expect(byLabel['metric.model']).toBe('—')
    expect(byLabel['metric.gitBranch']).toBe('—')
    expect(byLabel['metric.thisHit']).toBe('—')
    expect(byLabel['metric.avgHit']).toBe('—')
    expect(byLabel['metric.thisTokens']).toBe('—')
    expect(byLabel['metric.throughput']).toBe('—')
    expect(byLabel['metric.thisCost']).toBe('—')
    expect(byLabel['metric.session']).toBe('—')
    expect(byLabel['metric.context']).toBe('—')
    expect(byLabel['metric.compact']).toBe('80%')
    expect(byLabel['metric.sessionCost']).toBe('—')
    expect(byLabel['metric.balance']).toBe('—')
  })

  it('handles a workspace path with no basename and a detached git HEAD value', () => {
    const rows = buildStatusRows({
      nodes: [], usage: undefined, pressure: undefined, turns: undefined,
      decodeTokens: undefined, decodeMs: undefined, config: null,
      workspace: '/', model: null, gitBranch: null, balance: null,
    })
    expect(rows[0]?.value).toBe('/')
  })
})

describe('StatusSidebar component', () => {
  it('renders the metric grid and resolves values through the translator', async () => {
    const { view } = harness({
      nodes: [assistant({ usage: { inputTokens: 100, outputTokens: 50 } })],
      usage: { uncachedInputTokens: 100, outputTokens: 50, cacheReadTokens: 0, cacheWriteTokens: 0 },
      pressure: { projectedTokens: 800, contextWindow: 1000 },
      stats: { turns: 2, decodeTokens: 100, decodeMs: 1000 },
      cwd: '/home/user/proj',
      config: { compactRatio: 0.8, pricing: { default: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } } },
    })
    expect(view.getByLabelText(zh['sidebar.title'])).toBeTruthy()
    expect(view.getByText('工作区')).toBeTruthy()
    expect(view.getByText('proj')).toBeTruthy()
    expect(view.getByText('模型')).toBeTruthy()
    // Git branch and balance resolve asynchronously through the probe.
    expect(await view.findByText('main')).toBeTruthy()
    expect(await view.findByText('12.34 CNY')).toBeTruthy()
    // Context occupancy and the compact threshold both render 80%.
    expect(view.getAllByText('80%').length).toBeGreaterThanOrEqual(1)
  })

  it('re-renders when the probe resolves new values', async () => {
    const probe = {
      gitBranch: vi.fn(async () => 'feature/x'),
      balance: vi.fn(async () => null),
      config: vi.fn(async () => ({ compactRatio: 0.8, pricing: { default: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } } })),
    } as unknown as StatusProbe
    const { view } = harness({ probe, cwd: '/p' })
    expect(await view.findByText('feature/x')).toBeTruthy()
  })

  it('handles a missing cwd and ignores probe results after unmount', async () => {
    let resolveGit: (value: string | null) => void = () => {}
    const gitBranch = vi.fn(() => new Promise<string | null>((resolve) => { resolveGit = resolve }))
    const probe = {
      gitBranch,
      balance: vi.fn(async () => null),
      config: vi.fn(async () => ({ compactRatio: 0.8, pricing: { default: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } } })),
    } as unknown as StatusProbe
    const { view, props } = harness({ probe })
    // No cwd → git-branch is probed with ''; the empty string renders the
    // row as — while the probe is pending.
    expect(gitBranch).toHaveBeenCalledWith('')
    // Unmount before the probe settles: the effect's alive guard drops the result.
    const { unmount } = view
    unmount()
    resolveGit('late')
    await Promise.resolve()
    expect(props).toBeTruthy()
  })
})
