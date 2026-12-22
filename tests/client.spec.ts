import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import type { NetworkSettingsFace } from '../src/network-settings.tsx'
import type { NetworkOptions } from '../src/network-options.ts'
import {
  apply,
  authorizationUrlFromResult,
  authorizationUrlFromText,
  BROWSER_AUTO_OPEN_DISABLED_LINE,
  fetchZenMuxBrowserStatus,
  inject,
  name,
  openAuthorizationWindow,
} from '../src/client.ts'

const ZENMUX_AI_ORIGIN = 'ZenMux OAuth origin: https://zenmux.ai'

describe('ZenMux DSH Web client', () => {
  it('keeps the JSX runtime external so the browser bundle does not require process', async () => {
    const bundle = await readFile(fileURLToPath(new URL('../lib/client.js', import.meta.url)), 'utf8')
    expect(bundle).toContain('require("react")')
    expect(bundle).toContain('require("react/jsx-runtime")')
    expect(bundle).not.toMatch(/\bprocess(?:\.env)?\b/u)
  })

  it('saves one atomic, revision-fenced network update only for validated and trusted destinations', async () => {
    const ctx = new Context()
    const current: NetworkOptions = { apiDomain: 'zenmux.ai', proxyMode: 'inherit', manualProxyUrl: '', useSystemCa: false }
    const mutate = vi.fn<NetworkSettingsFace['hooks']['network']['mutate']>()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('offline'))
    const form = { mutate, getSnapshot: () => ({ value: current, revision: 7, status: 'ready', writable: true }) }
    const get = vi.fn(() => form)
    const locale = vi.fn(() => () => {})
    const register = vi.fn<(entry: { name: string; inject(): NetworkSettingsFace }) => () => void>(() => () => {})
    ctx.provide('locale', { register: locale })
    ctx.provide('configForms', { get })
    ctx.provide('slots', {
      inject: (slot: string, mount: () => void) => { if (slot === 'settings.section') mount() },
      register,
    })
    try {
      await ctx.plugin({ name, inject, apply })
      expect(locale).toHaveBeenCalledWith('zenmux.network', expect.objectContaining({
        en: expect.objectContaining({ warning: expect.stringContaining('refresh tokens') }),
        zh: expect.objectContaining({ warning: expect.stringContaining('刷新令牌') }),
      }))
      expect(get).toHaveBeenCalledWith('zenmux')
      const section = register.mock.calls.find(([entry]) => entry.name === 'settings.section')?.[0]
      expect(section).toMatchObject({ id: 'zenmux', label: 'ZenMux', locale: 'zenmux.network' })
      if (!section) throw new Error('Missing ZenMux settings')
      const settings = section.inject()
      expect(settings.hooks.network).toBe(form)
      const custom: NetworkOptions = {
        apiDomain: 'https://New.Example:8443/', proxyMode: 'manual',
        manualProxyUrl: 'socks5h://127.0.0.1:7890/', useSystemCa: true,
      }
      await expect(settings.save(custom, 7)).resolves.toBe(false)
      await expect(settings.save(custom, 7, 'other.example')).resolves.toBe(false)
      await expect(settings.save({ ...current, apiDomain: 'http://insecure.example' }, 7)).resolves.toBe(false)
      await expect(settings.save({ ...custom, manualProxyUrl: 'http://user:pass@localhost:5000' }, 7, 'new.example:8443')).resolves.toBe(false)
      expect(mutate).not.toHaveBeenCalled()
      await expect(settings.save(custom, 7, 'new.example:8443')).resolves.toBe(true)
      expect(mutate).toHaveBeenNthCalledWith(1, [
        { op: 'set', path: ['apiDomain'], value: 'new.example:8443' },
        { op: 'set', path: ['proxyMode'], value: 'manual' },
        { op: 'set', path: ['manualProxyUrl'], value: 'socks5h://127.0.0.1:7890' },
        { op: 'set', path: ['useSystemCa'], value: true },
      ], 7)
      await expect(settings.save({ ...custom, apiDomain: 'zenmux.dev', proxyMode: 'direct' }, 8)).resolves.toBe(true)
      expect(mutate).toHaveBeenNthCalledWith(2, [
        { op: 'set', path: ['apiDomain'], value: 'zenmux.dev' },
        { op: 'set', path: ['proxyMode'], value: 'direct' },
        { op: 'set', path: ['manualProxyUrl'], value: '' },
        { op: 'set', path: ['useSystemCa'], value: true },
      ], 8)
      await expect(settings.save(current, 9)).resolves.toBe(false)
      await expect(settings.save(current, 9)).resolves.toBe(false)
      expect(mutate).toHaveBeenCalledTimes(4)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('extracts HTTPS and loopback-development authorization endpoints only', () => {
    const expected = 'https://zenmux.ai/oauth/authorize?state=test&code_challenge=challenge'
    expect(authorizationUrlFromText(`Open this URL:\n${ZENMUX_AI_ORIGIN}\n${expected}\nThen return.`)).toBe(expected)
    expect(authorizationUrlFromText(`${ZENMUX_AI_ORIGIN}\nhttps://evil.example/oauth/authorize?state=test`)).toBeUndefined()
    expect(authorizationUrlFromText(`${ZENMUX_AI_ORIGIN}\nhttps://zenmux.ai/not-oauth?state=test`)).toBeUndefined()
    expect(authorizationUrlFromText('ZenMux OAuth origin: https://zenmux.dev\nhttps://zenmux.dev/oauth/authorize?state=test')).toBe(
      'https://zenmux.dev/oauth/authorize?state=test',
    )
    expect(authorizationUrlFromText('ZenMux OAuth origin: http://127.0.0.1:4000\nhttp://127.0.0.1:4000/oauth/authorize?state=test')).toBe(
      'http://127.0.0.1:4000/oauth/authorize?state=test',
    )
    expect(authorizationUrlFromText('ZenMux OAuth origin: http://example.test\nhttp://example.test/oauth/authorize?state=test')).toBeUndefined()
  })

  it('does not auto-open when the host marks the login as manual', () => {
    expect(authorizationUrlFromResult({
      kind: 'success',
      text: `${ZENMUX_AI_ORIGIN}\nhttps://zenmux.ai/oauth/authorize?state=test\n${BROWSER_AUTO_OPEN_DISABLED_LINE}`,
    })).toBeUndefined()
  })

  it('ignores authorization-looking text from failed commands', () => {
    expect(authorizationUrlFromResult({
      kind: 'error',
      text: `${ZENMUX_AI_ORIGIN}\nhttps://zenmux.ai/oauth/authorize?state=test`,
    })).toBeUndefined()
  })

  it('opens the authorization URL without exposing the opener', () => {
    const open = vi.fn()
    vi.stubGlobal('window', { open })
    openAuthorizationWindow('https://zenmux.ai/oauth/authorize?state=test')
    expect(open).toHaveBeenCalledWith(
      'https://zenmux.ai/oauth/authorize?state=test',
      '_blank',
      'noopener,noreferrer',
    )
    vi.unstubAllGlobals()
  })

  it('reads only a valid credential-free browser status response', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      connected: true,
      detail: 'ZenMux OAuth is connected.',
    }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ connected: 'yes' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchZenMuxBrowserStatus()).resolves.toEqual({
      connected: true,
      detail: 'ZenMux OAuth is connected.',
    })
    await expect(fetchZenMuxBrowserStatus()).resolves.toBeUndefined()
    expect(fetchMock).toHaveBeenCalledWith('/zenmux/oauth/status', {
      headers: { Accept: 'application/json' },
    })
    vi.unstubAllGlobals()
  })
})
