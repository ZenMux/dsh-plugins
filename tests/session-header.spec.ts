import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import LlmRuntime, { LlmAdapter, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { TerminalNetwork } from '../src/terminal-url.js'
import { installZenMuxSessionHeader, ZENMUX_SESSION_HEADER } from '../src/session-header.js'

class FetchingAdapter extends LlmAdapter {
  async *stream(_options: GenerateOptions): AsyncIterable<StreamChunk> {
    await fetch('https://zenmux.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { 'x-existing': 'kept' },
    })
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  vi.unstubAllGlobals()
})

describe('ZenMux session header', () => {
  it('routes all three protocols live, including a sessionless Request, without changing other providers', async () => {
    const seen: Request[] = []
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Request(input, init))
      return Promise.resolve(new Response('{}'))
    }))
    const ctx = new Context()
    context = ctx
    let domain = 'zenmux.ai'
    const network = new TerminalNetwork({
      apiDomain: { get: () => domain },
      proxyMode: { get: () => 'inherit' },
      manualProxyUrl: { get: () => '' },
      useSystemCa: { get: () => false },
    })
    await ctx.plugin(LlmRuntime)
    class RequestAdapter extends LlmAdapter {
      async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
        await fetch(new Request(options.model, {
          method: 'POST', headers: { 'x-existing': 'kept' }, body: 'test-body',
        }))
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    }
    await ctx.plugin({
      inject: ['llm'],
      apply(pluginCtx: Context) {
        pluginCtx.llm.registerAdapter(['zenmux', 'zenmux-models', 'zenmux-responses', 'other'], new RequestAdapter())
        const remove = installZenMuxSessionHeader(pluginCtx, network)
        pluginCtx.effect(() => remove, 'test.zenmux-routing')
      },
    })
    async function request(provider: string, model: string) {
      for await (const _chunk of ctx.llm.stream({ provider, model, messages: [] })) {
        // Drain the adapter.
      }
    }
    const anthropic = 'https://zenmux.ai/api/anthropic/v1/messages?beta=true'
    const openai = 'https://zenmux.ai/api/v1/chat/completions'
    const custom = 'https://gateway.example.com/api/v1/chat/completions'
    await request('zenmux', anthropic)
    domain = 'zenmux.dev'
    await request('zenmux', anthropic)
    await request('zenmux-models', openai)
    await request('zenmux-responses', 'https://zenmux.ai/api/v1/responses')
    await request('other', openai)
    await request('zenmux-models', custom)
    await fetch(openai)
    domain = 'relay.example.org:8443'
    await request('zenmux-models', openai)
    domain = 'zenmux.ai'
    await request('zenmux-models', openai)
    expect(seen.map(r => r.url)).toEqual([
      anthropic, 'https://zenmux.dev/api/anthropic/v1/messages?beta=true',
      'https://zenmux.dev/api/v1/chat/completions', 'https://zenmux.dev/api/v1/responses', openai, custom, openai,
      'https://relay.example.org:8443/api/v1/chat/completions', openai,
    ])
    expect(seen[1]?.method).toBe('POST')
    expect(seen[1]?.headers.has(ZENMUX_SESSION_HEADER)).toBe(false)
    expect(seen[1]?.headers.get('x-existing')).toBe('kept')
    expect(await seen[1]?.text()).toBe('test-body')
    expect(seen[1]?.redirect).toBe('error')
  })

  it.each(['zenmux', 'zenmux-models', 'zenmux-responses'])('adds the DSH session id to %s only', async provider => {
    const seen: Headers[] = []
    vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Headers(init?.headers))
      return Promise.resolve(new Response('{}', { status: 200 }))
    }))
    const ctx = new Context()
    context = ctx
    await ctx.plugin(LlmRuntime)
    await ctx.plugin({
      inject: ['llm'],
      apply(pluginCtx: Context) {
        pluginCtx.llm.registerAdapter([provider, 'other'], new FetchingAdapter())
        const uninstall = installZenMuxSessionHeader(pluginCtx)
        pluginCtx.effect(() => uninstall, 'test.zenmux-session-header')
      },
    })

    for await (const _chunk of ctx.llm.stream({
      provider,
      model: 'model',
      messages: [],
      sessionId: SessionId('session-123'),
    })) {
      // Consume the stream so the adapter performs its request.
    }
    for await (const _chunk of ctx.llm.stream({
      provider: 'other',
      model: 'model',
      messages: [],
      sessionId: SessionId('session-456'),
    })) {
      // Consume the control request.
    }

    expect(seen[0]?.get(ZENMUX_SESSION_HEADER)).toBe('session-123')
    expect(seen[0]?.get('x-existing')).toBe('kept')
    expect(seen[1]?.has(ZENMUX_SESSION_HEADER)).toBe(false)
  })
})
