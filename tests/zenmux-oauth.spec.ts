import { mkdtemp, rm } from 'node:fs/promises'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { brandString, type Branded } from '@deepseek-ai/dsh-brand'
import CommandRuntime from '@deepseek-ai/dsh-commands'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import LocalCredentialProvider from '@deepseek-ai/dsh-credentials-local'
import WebServer from '@deepseek-ai/dsh-host-webserver'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SessionStore from '@deepseek-ai/dsh-session-store'
import * as zenmuxOAuth from '@zenmux/dsh-plugins'
import { CommandSessionData, registerCommandAgent } from './command-agent.js'
import type { RefreshModel } from '../src/model-refresh.js'
import { BROWSER_AUTO_OPEN_DISABLED_LINE } from '../src/shared.ts'

const RESPONSES_DIRECTORY = 'https://zenmux.ai/api/frontend/model/listByFilter?supported_protocol=responses'
const DAY_MS = 24 * 60 * 60 * 1000
const ACCESS_REF = credentialRef('DSH_TEST_ZENMUX_OAUTH_ACCESS')
const TOKENS_REF = credentialRef('DSH_TEST_ZENMUX_OAUTH_TOKENS')
const METADATA = {
  issuer: 'https://zenmux.ai',
  authorization_endpoint: 'https://zenmux.ai/oauth/authorize',
  token_endpoint: 'https://zenmux.ai/oauth/token',
  revocation_endpoint: 'https://zenmux.ai/oauth/revoke',
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
}

let root: string | undefined
let context: Context | undefined

beforeEach(() => {
  vi.stubEnv('HTTPS_PROXY', '')
  vi.stubEnv('https_proxy', '')
  vi.stubEnv('ZENMUX_API_BASE_URL', '')
  vi.stubEnv('ZENMUX_ANTHROPIC_BASE_URL', '')
})

afterEach(async () => {
  await context?.fiber.dispose()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

interface Harness {
  readonly ctx: Context
  readonly agent: Agent
  readonly plugin: Awaited<ReturnType<Context['plugin']>>
}

/** Mount the real command, credential, session, and OAuth plugins. */
async function harness(
  beforeOAuth?: (ctx: Context) => Promise<void>,
  proxyUrl = '',
  overrides: Partial<zenmuxOAuth.Config> = {},
): Promise<Harness> {
  root = await mkdtemp(join(tmpdir(), 'dsh-zenmux-oauth-'))
  const ctx = new Context()
  context = ctx
  await ctx.plugin(CommandSessionData)
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(CommandRuntime)
  await ctx.plugin(LocalCredentialProvider, { path: join(root, '.credentials.yaml'), watch: false })
  await beforeOAuth?.(ctx)
  const defaults = zenmuxOAuth.Config()
  const plugin = await ctx.plugin(zenmuxOAuth, {
    ...defaults,
    apiDomain: defaults.apiDomain.get(),
    proxyMode: defaults.proxyMode.get(),
    manualProxyUrl: defaults.manualProxyUrl.get(),
    useSystemCa: defaults.useSystemCa.get(),
    lastModelRefreshAt: defaults.lastModelRefreshAt.get(),
    clientId: 'zpc_TpZNdEix0d_c_bFrBrUzwXOp',
    scopes: ['inference:invoke', 'offline_access'],
    callbackPort: 0,
    proxyUrl,
    accessTokenRef: ACCESS_REF,
    tokenSetRef: TOKENS_REF,
    loginTimeoutMs: 5_000,
    requestTimeoutMs: 5_000,
    refreshSkewMs: 1_000,
    ...overrides,
  })
  const agent = await registerCommandAgent(ctx, 'zenmux-oauth')
  return { ctx, agent, plugin }
}

/** Execute the command through the same registry boundary as the Web adapter. */
async function run(test: Harness, input = ''): Promise<{ kind: string; text?: string }> {
  const result = await test.ctx.commands.execute(
    test.agent,
    `/zenmux${input}`,
    [],
    new AbortController().signal,
  )
  if (result === undefined) throw new Error('zenmux command was not registered')
  return result.result
}

/** Perform a loopback GET without using the mocked global fetch. */
function callback(url: string): Promise<{ status: number; body: string; headers: Record<string, string | string[] | undefined> }> {
  return new Promise((resolve, reject) => {
    get(url, (response) => {
      const chunks: string[] = []
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        chunks.push(chunk)
      })
      response.on('end', () => {
        resolve({ status: response.statusCode ?? 0, body: chunks.join(''), headers: response.headers })
      })
    }).once('error', reject)
  })
}

/** Return OAuth metadata, token responses, and revocation through one fetch mock. */
function mockOAuth(
  tokenResponses: Array<Record<string, unknown>>,
  metadata: Record<string, unknown> = METADATA,
  catalog?: (url: string) => Response | Promise<Response>,
): URLSearchParams[] {
  const responses = [...tokenResponses]
  const tokenRequests: URLSearchParams[] = []
  const mocked = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.endsWith('/.well-known/oauth-authorization-server')) {
      return new Response(JSON.stringify(metadata), { status: 200 })
    }
    if (url.endsWith('/oauth/token')) {
      if (!(init?.body instanceof URLSearchParams)) throw new Error('token request body was not URLSearchParams')
      tokenRequests.push(init.body)
      const next = responses.shift()
      if (next === undefined) throw new Error('unexpected token request')
      return new Response(JSON.stringify(next), { status: 200 })
    }
    if (url.endsWith('/oauth/revoke')) return new Response('', { status: 200 })
    if (catalog && (url.endsWith('/models') || url === RESPONSES_DIRECTORY)) return catalog(url)
    throw new Error(`unexpected OAuth request ${url} ${String(init?.method)}`)
  })
  vi.stubGlobal('fetch', mocked)
  return tokenRequests
}

function modelResponse(url: string, padding = ''): Response {
  if (url === RESPONSES_DIRECTORY) {
    return Response.json({ data: [{ slug: 'anthropic/model', suitable_api: 'messages,responses,chat.completions' }], padding })
  }
  const shared = { id: 'anthropic/model', display_name: 'Anthropic model', output_modalities: ['text'] }
  const data = url.includes('/anthropic/')
    ? [shared]
    : [shared, { id: 'openai/model', display_name: 'OpenAI model', output_modalities: ['text'] }]
  return Response.json({ data, padding })
}

/** Expose only the three model rows and the plugin's successful refresh timestamp. */
function modelSettings() {
  const rows = new Map<string, { models: readonly RefreshModel[]; revision: number }>()
  for (const ns of ['zenmux-responses', 'zenmux-anthropic', 'zenmux-openai']) {
    rows.set(ns, { models: [{ id: ns, name: ns, input: ['text'] }], revision: 0 })
  }
  const describe = ({ redactSecrets }: { redactSecrets: boolean }) => {
    if (!redactSecrets) throw new Error('Catalog refresh must request redacted settings')
    return Array.from(rows, ([ns, { models, revision }]) => ({ ns, revision, value: { models }, user: { models } }))
  }
  const update = vi.fn(async (
    ns: string,
    patch: { models: readonly RefreshModel[] } | { lastModelRefreshAt: number },
    revision?: number,
  ) => {
    if ('lastModelRefreshAt' in patch && ns === 'zenmux') return
    const row = rows.get(ns)
    if (!row || revision !== row.revision || !('models' in patch)) throw new Error('Unexpected model settings update')
    rows.set(ns, { models: patch.models, revision: row.revision + 1 })
  })
  return { describe, update }
}

/** Extract the single authorization URL from the login command result. */
function loginUrl(result: { text?: string }): URL {
  const line = result.text?.split('\n').find(value => value.startsWith('https://'))
  if (line === undefined) throw new Error('login result did not contain an authorization URL')
  return new URL(line)
}

describe('ZenMux plugin registration', () => {
  it('registers a Loader-safe command and disposes it', async () => {
    const test = await harness()
    expect(zenmuxOAuth.name).toBe('zenmux')
    expect(zenmuxOAuth.inject).toEqual(['commands', 'credentials'])
    expect('default' in zenmuxOAuth).toBe(false)
    expect(test.ctx.commands.list(test.agent)).toContainEqual({
      name: 'zenmux',
      description: 'sign in to ZenMux, refresh its model catalog, or view authentication status',
      input: { hint: '[login|status|logout|models refresh]' },
    })

    await test.plugin.dispose()
    expect(test.ctx.commands.find(test.agent, 'zenmux')).toBeUndefined()
  })

  it('reports an unavailable optional settings service without violating Cordis injection', async () => {
    const test = await harness()
    const result = await run(test, ' models refresh')
    expect(result).toEqual({
      kind: 'error',
      text: 'DSH settings service is unavailable; restart DSH and try again.',
    })
  })

  it.each(['zenmux.ai', 'zenmux.dev', 'relay.example.org:8443'])('loads large catalogs through %s', async apiDomain => {
    const settings = modelSettings()
    const catalogPadding = 'x'.repeat(70 * 1024)
    mockOAuth([], METADATA, url => modelResponse(url, catalogPadding))
    const test = await harness(async (ctx) => {
      await ctx.credentials.set(ACCESS_REF, 'manual-access')
      ctx.provide('settings', settings)
    }, '', { apiDomain })

    await expect(run(test, ' models refresh')).resolves.toEqual({
      kind: 'success',
      text: 'ZenMux models refreshed: 1 Responses + 1 Anthropic + 2 OpenAI Chat.',
    })
    const origin = `https://${apiDomain}`
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
      `${origin}/api/v1/models`, `${origin}/api/anthropic/v1/models`, RESPONSES_DIRECTORY,
    ])
    expect(settings.update).toHaveBeenNthCalledWith(1, 'zenmux-responses', {
      models: [expect.objectContaining({ id: 'anthropic/model' })],
    }, 0)
    expect(settings.update).toHaveBeenNthCalledWith(2, 'zenmux-anthropic', {
      models: [expect.objectContaining({ id: 'anthropic/model' })],
    }, 0)
    expect(settings.update).toHaveBeenNthCalledWith(3, 'zenmux-openai', {
      models: [expect.objectContaining({ id: 'anthropic/model' }), expect.objectContaining({ id: 'openai/model' })],
    }, 0)
    expect(settings.update).toHaveBeenLastCalledWith('zenmux', { lastModelRefreshAt: expect.any(Number) })
  })

  it('keeps all provider rows if the public Responses directory is unavailable', async () => {
    const settings = modelSettings()
    mockOAuth([], METADATA, url => url === RESPONSES_DIRECTORY ? new Response('', { status: 503 }) : modelResponse(url))
    const test = await harness(async ctx => {
      await ctx.credentials.set(ACCESS_REF, 'manual-access')
      ctx.provide('settings', settings)
    })
    const result = await run(test, ' models refresh')
    expect(result.kind).toBe('error')
    expect(result.text).toContain('Responses HTTP 503')
    expect(settings.update).not.toHaveBeenCalled()
  })

  it('requires remote DNS resolution for an explicit SOCKS route', async () => {
    await expect(harness(undefined, 'socks5://proxy.example.test:9999')).rejects.toThrow(
      'proxyUrl must use http://, https://, socks4a://, or socks5h://',
    )
  })

  it('inherits HTTPS_PROXY when proxyUrl is empty', async () => {
    vi.stubEnv('HTTPS_PROXY', 'ftp://proxy.example.test')
    await expect(harness()).rejects.toThrow(
      'proxyUrl must use http://, https://, socks4a://, or socks5h://',
    )
  })

  it('rejects a non-HTTPS non-loopback OAuth origin', async () => {
    await expect(harness(undefined, '', { oauthOrigin: 'http://auth.example.test' })).rejects.toThrow(
      'oauthOrigin must be an HTTPS origin',
    )
  })
})

describe('automatic ZenMux model refresh', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  })

  it.each([200, 503])('finishes login before requesting catalogs, including when the provider returns %i', async status => {
    const settings = modelSettings()
    const catalog = vi.fn((url: string) => {
      if (status !== 200 && url.includes('/anthropic/')) return new Response('private upstream details', { status })
      return modelResponse(url)
    })
    mockOAuth([{
      access_token: 'fresh-access',
      refresh_token: 'fresh-refresh',
      expires_in: 3600,
      token_type: 'Bearer',
    }], METADATA, catalog)
    const test = await harness(async ctx => {
      ctx.provide('settings', settings)
    }, '', { lastModelRefreshAt: Date.now() })
    const authorization = loginUrl(await run(test, ' login'))
    const redirect = new URL(authorization.searchParams.get('redirect_uri') ?? '')
    redirect.searchParams.set('state', authorization.searchParams.get('state') ?? '')
    redirect.searchParams.set('code', 'login-code')
    const page = await callback(redirect.href)
    expect(page.status).toBe(200)
    expect(page.body).not.toMatch(/fresh-access|fresh-refresh|login-code|private upstream details/)
    expect(catalog).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(0)
    expect(catalog).toHaveBeenCalledTimes(3)
    for (const [url, init] of vi.mocked(fetch).mock.calls.slice(-3)) {
      const expected = url === RESPONSES_DIRECTORY ? null : 'Bearer fresh-access'
      expect(new Headers(init?.headers).get('Authorization')).toBe(expected)
    }
    if (status === 200) {
      expect(settings.update).toHaveBeenCalledTimes(4)
      expect(settings.update).toHaveBeenLastCalledWith('zenmux', { lastModelRefreshAt: Date.now() })
    } else {
      expect(settings.update).not.toHaveBeenCalled()
    }
    expect((await run(test, ' status')).text).toContain('is connected')
    expect(await test.ctx.credentials.resolve(ACCESS_REF)).toMatchObject({ value: 'fresh-access' })
  })

  it('refreshes an expired access token before the first catalog sync of an upgraded profile', async () => {
    vi.useRealTimers()
    const settings = modelSettings()
    const tokens = mockOAuth([{
      access_token: 'access-after-upgrade',
      refresh_token: 'refresh-after-upgrade',
      expires_in: 3600,
      token_type: 'Bearer',
    }], METADATA, modelResponse)
    await harness(async ctx => {
      ctx.provide('settings', settings)
      await ctx.credentials.set(TOKENS_REF, JSON.stringify({
        version: 1,
        accessToken: 'expired-access',
        refreshToken: 'stored-refresh',
        tokenType: 'Bearer',
        expiresAt: Date.now() - 1,
      }))
    })
    await vi.waitFor(() => expect(settings.update).toHaveBeenCalledTimes(4))
    expect(tokens.map(body => body.get('grant_type'))).toEqual(['refresh_token'])
    for (const [url, init] of vi.mocked(fetch).mock.calls.slice(-3)) {
      const expected = url === RESPONSES_DIRECTORY ? null : 'Bearer access-after-upgrade'
      expect(new Headers(init?.headers).get('Authorization')).toBe(expected)
    }
  })

  it.each([0, 500])('resumes an authorized profile with %i ms remaining and stops polling on logout', async remaining => {
    const settings = modelSettings()
    const catalog = vi.fn(modelResponse)
    mockOAuth([], METADATA, catalog)
    const test = await harness(async ctx => {
      ctx.provide('settings', settings)
      await ctx.credentials.set(TOKENS_REF, JSON.stringify({
        version: 1,
        accessToken: 'restored-access',
        refreshToken: 'restored-refresh',
        tokenType: 'Bearer',
        expiresAt: Date.now() + 3 * DAY_MS,
      }))
    }, '', { lastModelRefreshAt: Date.now() - DAY_MS + remaining })

    if (remaining > 0) {
      await vi.advanceTimersByTimeAsync(remaining - 1)
      expect(catalog).not.toHaveBeenCalled()
    }
    await vi.advanceTimersByTimeAsync(remaining > 0 ? 1 : 0)
    expect(catalog).toHaveBeenCalledTimes(3)
    expect(settings.update).toHaveBeenLastCalledWith('zenmux', { lastModelRefreshAt: Date.now() })
    await vi.advanceTimersByTimeAsync(DAY_MS - 1)
    expect(catalog).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    expect(catalog).toHaveBeenCalledTimes(6)
    expect(settings.update).toHaveBeenLastCalledWith('zenmux', { lastModelRefreshAt: Date.now() })

    expect((await run(test, ' logout')).kind).toBe('success')
    await vi.advanceTimersByTimeAsync(DAY_MS)
    expect(catalog).toHaveBeenCalledTimes(6)
  })

  it('does not poll or update a profile without an OAuth login', async () => {
    const settings = modelSettings()
    mockOAuth([], METADATA, modelResponse)
    await harness(async ctx => {
      ctx.provide('settings', settings)
    })
    await vi.advanceTimersByTimeAsync(2 * DAY_MS)
    expect(fetch).not.toHaveBeenCalled()
    expect(settings.update).not.toHaveBeenCalled()
  })
})

describe('/zenmux OAuth PKCE lifecycle', () => {
  it('keeps authorization and completion on the issuer while routing host requests through zenmux.dev', async () => {
    const requests = mockOAuth([{
      access_token: 'alternate-access',
      refresh_token: 'alternate-refresh',
      expires_in: 1,
      token_type: 'Bearer',
    }, {
      access_token: 'refreshed-access',
      refresh_token: 'refreshed-refresh',
      expires_in: 3600,
      token_type: 'Bearer',
    }])
    const test = await harness(undefined, '', { apiDomain: 'zenmux.dev' })
    const login = await run(test, ' login')
    const authorization = loginUrl(login)
    expect(login.text).toContain('ZenMux OAuth origin: https://zenmux.ai')
    expect(authorization.origin + authorization.pathname).toBe('https://zenmux.ai/oauth/authorize')
    const redirect = new URL(authorization.searchParams.get('redirect_uri') ?? '')
    redirect.searchParams.set('state', authorization.searchParams.get('state') ?? '')
    redirect.searchParams.set('code', 'alternate-code')
    const page = await callback(redirect.href)
    expect(page.status).toBe(200)
    expect(page.body).toContain('src="https://zenmux.ai/platform/oauth-completed?clientId=')
    expect(page.headers['content-security-policy']).toContain('frame-src https://zenmux.ai;')
    expect(await test.ctx.credentials.resolve(ACCESS_REF)).toMatchObject({ value: 'refreshed-access' })
    expect((await run(test, ' logout')).kind).toBe('success')
    expect(requests.map(body => body.get('grant_type'))).toEqual(['authorization_code', 'refresh_token'])
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
      'https://zenmux.dev/.well-known/oauth-authorization-server',
      'https://zenmux.dev/oauth/token',
      'https://zenmux.dev/oauth/token',
      'https://zenmux.dev/oauth/revoke',
    ])
    for (const [, init] of vi.mocked(fetch).mock.calls) expect(init?.redirect).toBe('error')
  })

  it.each([
    { issuer: 'https://zenmux.dev' },
    { token_endpoint: 'https://zenmux.dev/oauth/token' },
    { authorization_endpoint: 'https://zenmux.ai.example.org/oauth/authorize' },
  ])('retains canonical discovery validation with the alternate transport (%j)', async (invalid) => {
    mockOAuth([], { ...METADATA, ...invalid })
    const test = await harness(undefined, '', { apiDomain: 'zenmux.dev' })
    expect((await run(test, ' login')).kind).toBe('error')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('uses the configured origin through login completion with browser auto-open disabled', async () => {
    const origin = 'https://auth.example.test:8443'
    mockOAuth([{
      access_token: 'custom-access',
      refresh_token: 'custom-refresh',
      expires_in: 3600,
      token_type: 'Bearer',
    }], {
      ...METADATA,
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      revocation_endpoint: `${origin}/oauth/revoke`,
    })
    const test = await harness(undefined, '', { oauthOrigin: `${origin}/`, clientId: 'custom-client', browserAutoOpen: false, apiDomain: 'zenmux.dev' })
    const login = await run(test, ' login')
    expect(login.kind).toBe('success')
    const authorization = loginUrl(login)
    expect(authorization.origin).toBe(origin)
    expect(login.text).toContain(`ZenMux OAuth origin: ${origin}`)
    expect(login.text).toContain(BROWSER_AUTO_OPEN_DISABLED_LINE)

    const redirect = new URL(authorization.searchParams.get('redirect_uri') ?? '')
    redirect.searchParams.set('code', 'custom-code')
    redirect.searchParams.set('state', authorization.searchParams.get('state') ?? '')
    const page = await callback(redirect.href)
    expect(page.status).toBe(200)
    expect(page.body).toContain(`src="${origin}/platform/oauth-completed?clientId=custom-client"`)
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
      `${origin}/.well-known/oauth-authorization-server`, `${origin}/oauth/token`,
    ])
    expect(page.headers['content-security-policy']).toBe(`default-src 'none'; frame-src ${origin}; style-src 'unsafe-inline'`)
  })

  it('logs in through one validated loopback callback and stores a recoverable token set', async () => {
    const tokenRequests = mockOAuth([{
      access_token: 'access-one',
      refresh_token: 'refresh-one',
      expires_in: 3600,
      token_type: 'Bearer',
      scope: 'inference:invoke offline_access',
    }])
    const test = await harness(async (ctx) => {
      await ctx.plugin(WebServer, { host: '127.0.0.1', port: 0 })
    })
    const login = await run(test, ' login')
    expect(login.kind).toBe('success')
    const authorization = loginUrl(login)
    expect(authorization.origin + authorization.pathname).toBe('https://zenmux.ai/oauth/authorize')
    expect(authorization.searchParams.get('client_id')).toBe('zpc_TpZNdEix0d_c_bFrBrUzwXOp')
    expect(authorization.searchParams.get('code_challenge_method')).toBe('S256')
    expect(authorization.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/u)
    const redirect = new URL(authorization.searchParams.get('redirect_uri') ?? '')
    expect(redirect.hostname).toBe('127.0.0.1')
    expect(redirect.pathname).toBe('/callback')

    const invalid = new URL(redirect)
    invalid.searchParams.set('code', 'ignored')
    invalid.searchParams.set('state', 'wrong')
    await expect(callback(invalid.href)).resolves.toMatchObject({ status: 400 })
    expect(await test.ctx.credentials.resolve(TOKENS_REF)).toBeUndefined()

    const accepted = new URL(redirect)
    accepted.searchParams.set('code', 'authorization-code')
    accepted.searchParams.set('state', authorization.searchParams.get('state') ?? '')
    const page = await callback(accepted.href)
    expect(page.status).toBe(200)
    expect(page.headers['content-type']).toBe('text/html; charset=utf-8')
    expect(page.headers['content-security-policy']).toBe("default-src 'none'; frame-src https://zenmux.ai; style-src 'unsafe-inline'")
    expect(page.headers['referrer-policy']).toBe('no-referrer')
    expect(page.body).toContain('<iframe')
    expect(page.body).toContain(
      'src="https://zenmux.ai/platform/oauth-completed?clientId=zpc_TpZNdEix0d_c_bFrBrUzwXOp"',
    )
    expect(page.body).not.toContain('authorization-code')
    expect(page.body).not.toContain('access-one')
    expect(await test.ctx.credentials.resolve(ACCESS_REF)).toEqual({ value: 'access-one', source: 'file' })
    const stored = await test.ctx.credentials.resolve(TOKENS_REF)
    expect(stored?.source).toBe('file')
    expect(JSON.parse(stored?.value ?? '{}')).toMatchObject({
      version: 1,
      accessToken: 'access-one',
      refreshToken: 'refresh-one',
      tokenType: 'Bearer',
    })
    const status = await run(test, ' status')
    expect(status.kind).toBe('success')
    expect(status.text).toContain('is connected')
    const statusUrl = `${test.ctx.webServer.getOrigin()}/zenmux/oauth/status`
    // The status route requires a DSH peer. A bare WebServer has no auth provider.
    await expect(callback(statusUrl)).resolves.toMatchObject({ status: 503 })
    test.ctx.on('webserver/authorize', () => ({
      kind: 'allow',
      peer: {
        id: brandString<Branded<'PeerId'>>('test-owner'),
        ctx: test.ctx,
        principal: { kind: 'owner' },
        signal: new AbortController().signal,
        interactions: 'none',
        async dispose() {},
      },
    }))
    const browserStatus = await callback(statusUrl)
    expect(browserStatus.status).toBe(200)
    expect(JSON.parse(browserStatus.body)).toMatchObject({
      connected: true,
      detail: expect.stringContaining('is connected'),
    })

    const body = tokenRequests[0]
    expect(body?.get('grant_type')).toBe('authorization_code')
    expect(body?.get('code_verifier')).toMatch(/^[A-Za-z0-9_-]{43}$/u)
    expect(body?.get('redirect_uri')).toBe(redirect.href)
  })

  it('repairs an interrupted mirror commit and refreshes an expired token after restart', async () => {
    mockOAuth([{
      access_token: 'access-new',
      refresh_token: 'refresh-new',
      expires_in: 3600,
      token_type: 'bearer',
    }])
    const expired = JSON.stringify({
      version: 1,
      accessToken: 'access-old',
      refreshToken: 'refresh-old',
      tokenType: 'Bearer',
      expiresAt: Date.now() - 1,
    })
    const test = await harness(async (ctx) => {
      await ctx.credentials.set(TOKENS_REF, expired)
      await ctx.credentials.set(ACCESS_REF, 'interrupted-mirror')
    })
    expect(await test.ctx.credentials.resolve(ACCESS_REF)).toEqual({ value: 'access-new', source: 'file' })
    const stored = await test.ctx.credentials.resolve(TOKENS_REF)
    expect(JSON.parse(stored?.value ?? '{}')).toMatchObject({
      accessToken: 'access-new',
      refreshToken: 'refresh-new',
    })
  })

  it('refreshes an expired token every time a consumer resolves the access credential', async () => {
    const tokenRequests = mockOAuth([{
      access_token: 'access-after-wake',
      refresh_token: 'refresh-after-wake',
      expires_in: 3600,
      token_type: 'Bearer',
    }])
    const expired = JSON.stringify({
      version: 1,
      accessToken: 'access-before-sleep',
      refreshToken: 'refresh-before-sleep',
      tokenType: 'Bearer',
      expiresAt: Date.now() - 1,
    })
    const test = await harness(async (ctx) => {
      await ctx.credentials.set(TOKENS_REF, expired)
      await ctx.credentials.set(ACCESS_REF, 'access-before-sleep')
    })

    expect(await test.ctx.credentials.resolve(ACCESS_REF)).toEqual({
      value: 'access-after-wake',
      source: 'file',
    })
    expect(tokenRequests).toHaveLength(1)
    expect(await test.ctx.credentials.resolve(ACCESS_REF)).toEqual({
      value: 'access-after-wake',
      source: 'file',
    })
    expect(tokenRequests).toHaveLength(1)
  })

  it('logs out without deleting an unrelated manually replaced API key', async () => {
    mockOAuth([])
    const stored = JSON.stringify({
      version: 1,
      accessToken: 'oauth-access',
      refreshToken: 'oauth-refresh',
      tokenType: 'Bearer',
      expiresAt: Date.now() + 3_600_000,
    })
    const test = await harness(async (ctx) => {
      await ctx.credentials.set(TOKENS_REF, stored)
      await ctx.credentials.set(ACCESS_REF, 'oauth-access')
    })
    await test.ctx.credentials.set(ACCESS_REF, 'manual-replacement')
    await expect(run(test, ' logout')).resolves.toEqual({ kind: 'success', text: 'ZenMux OAuth credentials removed.' })
    expect(await test.ctx.credentials.resolve(TOKENS_REF)).toBeUndefined()
    expect(await test.ctx.credentials.resolve(ACCESS_REF)).toEqual({ value: 'manual-replacement', source: 'file' })
  })
})
