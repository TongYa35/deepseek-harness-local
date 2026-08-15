/**
 * ui-status-sidebar plugin halves: the browser entry's dictionary and
 * details-slot registrations against the real SlotRegistry (with fiber
 * teardown proving removal — HMR safety), the node half's `/status` RPC
 * channel behavior, the invariant companion, and the StatusProbe client.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import InvariantRegistry from '@deepseek-ai/dsh-invariants'
import { SlotRegistry } from '@deepseek-ai/dsh-client-runtime/client'
import { stubSettingsScope } from '@deepseek-ai/dsh-client-test-runtime'
import { apply as applyLocale, inject as localeInject } from '@deepseek-ai/dsh-client-locale/client'
import { apply, inject } from '../src/client/index.ts'
import { apply as applyNode } from '../src/index.ts'
import * as StatusInvariant from '../src/invariant.ts'
import { en, NS, zh } from '../src/client/locales.ts'
import { StatusProbe } from '../src/client/probe.ts'
import { STATUS_CHANNEL } from '../src/wire.ts'

/** Details-slot ledger reader: entry ids currently registered in the list. */
function detailsEntryIds(ctx: Context): (string | undefined)[] {
  return ctx.slots
    .entries('details')
    .map(entry => entry.options.id)
}

/** A ConnectionHandle double with a scripted RPC channel. */
type ScriptedRpcResult = { ok: boolean; value?: unknown }
function connectionWith(call: (channel: string, endpoint: string, payload: unknown) => Promise<ScriptedRpcResult>): import('@deepseek-ai/dsh-api-remotes/client').ConnectionHandle {
  return { rpc: { call } } as import('@deepseek-ai/dsh-api-remotes/client').ConnectionHandle
}

/** Boot the browser half over a real slot tree that declares the details list. */
async function bench(): Promise<{ ctx: Context; fiber: ReturnType<Context['plugin']> }> {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  ctx.slots.register({
    name: 'root',
    children: {
      'details': { kind: 'list', scope: 'session' },
    },
  } as never, () => null)
  ctx.provide('sessions', {})
  // The locale plugin binds a settings scope, which reads the connection handle
  // and the forwarded-event port.
  ctx.provide('connection', { api: { settings: {} }, isLoopback: false } as never)
  ctx.provide('remote', { $on: () => () => {} } as never)
  ctx.provide('settingsScope', { bind: () => stubSettingsScope().scope } as never)
  await ctx.plugin({ inject: localeInject, apply: applyLocale }).await()
  const fiber = ctx.plugin({ inject: [...inject], apply })
  await fiber.await()
  return { ctx, fiber }
}

describe('ui-status-sidebar browser half', () => {
  it('declares the services it binds', () => {
    expect(inject).toEqual(['sessions', 'slots', 'locale', 'connection'])
  })

  it('registers the details entry, and fiber teardown removes it (HMR safety)', async () => {
    const { ctx, fiber } = await bench()
    expect(detailsEntryIds(ctx)).toContain('status')
    // The entry's inject face resolves the /status probe from the connection.
    const entry = ctx.slots.entries('details')[0]
    const injected = (entry?.inject as unknown as (sessionId: string) => { probe: StatusProbe } | undefined)?.('s1')
    expect(injected?.probe).toBeInstanceOf(StatusProbe)
    await fiber.dispose()
    expect(detailsEntryIds(ctx)).not.toContain('status')
  })

  it('registers both dictionaries under its own namespace and releases them with the fiber', async () => {
    const { ctx, fiber } = await bench()
    const translate = ctx.locale.bind(NS)
    expect(translate('metric.workspace')).toBe(zh['metric.workspace'])
    ctx.locale.setLocale('en')
    expect(translate('metric.workspace')).toBe(en['metric.workspace'])

    // Withdrawn dictionaries leave the key unresolved rather than translated.
    await fiber.dispose()
    expect(translate('metric.workspace')).not.toBe(en['metric.workspace'])
  })

  it('keeps the English dictionary key-identical to the Chinese source of truth', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
  })
})

describe('ui-status-sidebar StatusProbe', () => {
  it('resolves each endpoint to its display value', async () => {
    const call = vi.fn(async (_channel: string, endpoint: string, _payload: unknown) => {
      if (endpoint === 'git-branch') return { ok: true, value: { branch: 'main' } }
      if (endpoint === 'balance') return { ok: true, value: { display: '12.34 CNY' } }
      return { ok: true, value: { compactRatio: 0.8, pricing: { default: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } } } }
    })
    const probe = new StatusProbe(connectionWith(call))
    await expect(probe.gitBranch('/proj')).resolves.toBe('main')
    await expect(probe.balance()).resolves.toBe('12.34 CNY')
    await expect(probe.config()).resolves.toEqual({
      compactRatio: 0.8,
      pricing: { default: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } },
    })
    expect(call.mock.calls.map(c => c[0])).toEqual([STATUS_CHANNEL, STATUS_CHANNEL, STATUS_CHANNEL])
  })

  it('folds transport failures and empty cwd into null', async () => {
    const failing = new StatusProbe(connectionWith(async () => ({ ok: false })))
    await expect(failing.gitBranch('/proj')).resolves.toBeNull()
    await expect(failing.balance()).resolves.toBeNull()
    await expect(failing.config()).resolves.toBeNull()
    // An empty cwd short-circuits before the RPC.
    const probe = new StatusProbe(connectionWith(vi.fn(async () => ({ ok: true, value: { branch: 'x' } }))))
    await expect(probe.gitBranch('')).resolves.toBeNull()
  })
})

/** Build a fake git worktree with the given .git/HEAD content. */
function fakeRepo(headContent: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'status-sidebar-'))
  const gitDir = join(dir, '.git')
  mkdirSync(gitDir, { recursive: true })
  writeFileSync(join(gitDir, 'HEAD'), headContent)
  return dir
}

/** One /status channel invocation from an applied node half. */
type RegisteredConfig = {
  balanceUrl?: string
  balanceCredential?: string
  compactRatio?: number
  pricing?: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }>
}
/** One /status channel invocation from an applied node half. */
type RegisteredHandler = (
  endpoint: string,
  payload: unknown,
) => Promise<{ ok: true; value?: unknown } | { ok: false; error: { code: string } }>

function registeredHandler(config: RegisteredConfig = {}, credential?: string): RegisteredHandler {
  const ctx = new Context()
  const handle = vi.fn()
  ctx.provide('connection', { rpc: { handle } } as never)
  ctx.provide('credentials', {
    resolve: vi.fn(async () => credential === undefined ? undefined : { value: credential, source: 'env' }),
  } as never)
  applyNode(ctx, config)
  expect(handle).toHaveBeenCalledTimes(1)
  expect(handle.mock.calls[0]?.[0]).toBe(STATUS_CHANNEL)
  return handle.mock.calls[0]?.[1] as RegisteredHandler
}

describe('ui-status-sidebar node half', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  it('serves git-branch for symbolic, detached, malformed, and absent HEADs', async () => {
    const handler = registeredHandler()
    const symbolic = await handler('git-branch', { cwd: fakeRepo('ref: refs/heads/main\n') })
    expect(symbolic).toEqual({ ok: true, value: { branch: 'main' } })
    const detached = await handler('git-branch', { cwd: fakeRepo('0123456789abcdef0123456789abcdef01234567\n') })
    expect(detached).toEqual({ ok: true, value: { branch: '0123456' } })
    // A HEAD that is neither symbolic nor a full sha resolves to null.
    const malformed = await handler('git-branch', { cwd: fakeRepo('not-a-ref\n') })
    expect(malformed).toEqual({ ok: true, value: { branch: null } })
    const absent = await handler('git-branch', { cwd: 'definitely-not-a-repo' })
    expect(absent).toEqual({ ok: true, value: { branch: null } })
    const noCwd = await handler('git-branch', {})
    expect(noCwd).toEqual({ ok: true, value: { branch: null } })
  })

  it('serves balance from the configured URL and folds failures to null', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ balance_infos: [{ total_balance: 12.34, currency: 'CNY' }] }),
      { status: 200 },
    )))
    const ok = await registeredHandler({ balanceUrl: 'https://example.test/balance' }, 'secret')('balance', {})
    expect(ok).toEqual({ ok: true, value: { display: '12.34 CNY' } })

    // A balance entry without a currency still displays the total.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ balance_infos: [{ total_balance: 5 }] }),
      { status: 200 },
    )))
    const noCurrency = await registeredHandler({ balanceUrl: 'https://example.test/balance' }, 'secret')('balance', {})
    expect(noCurrency).toEqual({ ok: true, value: { display: '5.00' } })

    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500 })))
    const badStatus = await registeredHandler({ balanceUrl: 'https://example.test/balance' }, 'secret')('balance', {})
    expect(badStatus).toEqual({ ok: true, value: { display: null } })

    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    const thrown = await registeredHandler({ balanceUrl: 'https://example.test/balance' }, 'secret')('balance', {})
    expect(thrown).toEqual({ ok: true, value: { display: null } })

    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ balance_infos: 'bad' }), { status: 200 })))
    const malformed = await registeredHandler({ balanceUrl: 'https://example.test/balance' }, 'secret')('balance', {})
    expect(malformed).toEqual({ ok: true, value: { display: null } })

    // A non-object first entry folds to null.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ balance_infos: [42] }), { status: 200 })))
    const nonObject = await registeredHandler({ balanceUrl: 'https://example.test/balance' }, 'secret')('balance', {})
    expect(nonObject).toEqual({ ok: true, value: { display: null } })

    // A balance entry without a numeric total folds to null.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ balance_infos: [{ total_balance: 'nope' }] }), { status: 200 })))
    const nonNumeric = await registeredHandler({ balanceUrl: 'https://example.test/balance' }, 'secret')('balance', {})
    expect(nonNumeric).toEqual({ ok: true, value: { display: null } })

    // No URL configured → the row stays null without any network call.
    const noUrl = await registeredHandler({}, 'secret')('balance', {})
    expect(noUrl).toEqual({ ok: true, value: { display: null } })

    // No credential service configured → the row stays null.
    const noCredentials = await registeredHandler({ balanceUrl: 'https://example.test/balance' })('balance', {})
    expect(noCredentials).toEqual({ ok: true, value: { display: null } })
  })

  it('serves config with defaults and overrides', async () => {
    const defaults = (await registeredHandler({})('config', {})) as { ok: true; value: { compactRatio: number; pricing: Record<string, unknown> } }
    expect(defaults.value.compactRatio).toBe(0.8)
    expect(Object.keys(defaults.value.pricing)).toContain('default')
    const overridden = (await registeredHandler({ compactRatio: 0.75, pricing: { 'deepseek-chat': { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 } } })('config', {})) as { ok: true; value: { compactRatio: number; pricing: Record<string, { input: number }> } }
    expect(overridden.value.compactRatio).toBe(0.75)
    expect(overridden.value.pricing['deepseek-chat']).toEqual({ input: 1, output: 2, cacheRead: 3, cacheWrite: 4 })
  })

  it('rejects unknown endpoints with a bad-request error', async () => {
    const result = await registeredHandler({})('nope', {})
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('bad-request')
  })

  it('balances null when the credential never resolves', async () => {
    const result = await registeredHandler({ balanceUrl: 'https://example.test/balance' })('balance', {})
    expect(result).toEqual({ ok: true, value: { display: null } })
  })

  it('balances null when no credentials service is mounted', async () => {
    const ctx = new Context()
    const handle = vi.fn()
    ctx.provide('connection', { rpc: { handle } } as never)
    applyNode(ctx, { balanceUrl: 'https://example.test/balance' })
    const handler = handle.mock.calls[0]?.[1] as (endpoint: string, payload: unknown) => Promise<{ ok: boolean; value?: unknown }>
    const result = await handler('balance', {})
    expect(result).toEqual({ ok: true, value: { display: null } })
  })

  it('unregisters the channel when the apply fiber is disposed', async () => {
    const ctx = new Context()
    const dispose = vi.fn(async () => {})
    const handle = vi.fn(() => dispose)
    ctx.provide('connection', { rpc: { handle } } as never)
    ctx.provide('credentials', { resolve: vi.fn(async () => undefined) } as never)
    const fiber = ctx.plugin({ inject: ['connection'], apply: applyNode }, {})
    await fiber.await()
    expect(handle).toHaveBeenCalledTimes(1)
    await fiber.dispose()
    expect(dispose).toHaveBeenCalledTimes(1)
  })
})

describe('ui-status-sidebar invariant companion', () => {
  it('reserves package ownership under its declared companion name', async () => {
    const ctx = new Context()
    await ctx.plugin(InvariantRegistry, { enabled: true })
    const fiber = ctx.plugin(StatusInvariant)
    await fiber.await()
    expect(StatusInvariant.name).toBe('client-ui-status-sidebar-invariant')
    expect(StatusInvariant.inject).toEqual(['invariants'])
    // Emitting an unrelated event proves the companion installed no audit.
    expect(() => { (ctx.emit as (event: string) => void)('slots/changed') }).not.toThrow()
    await fiber.dispose()
  })
})

afterEach(() => { rmSync(join(tmpdir(), 'status-sidebar-'), { recursive: true, force: true }) })
