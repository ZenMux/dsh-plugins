import { once } from 'node:events'
import { createServer } from 'node:http'
import { getCACertificates } from 'node:tls'
import { describe, expect, it } from 'vitest'
import { normalizeApiDomain, normalizeProxyUrl, type NetworkOptions } from '../src/network-options.js'
import { TerminalNetwork } from '../src/terminal-url.js'

function network(config: NetworkOptions) {
  return new TerminalNetwork({
    apiDomain: { get: () => config.apiDomain },
    proxyMode: { get: () => config.proxyMode },
    manualProxyUrl: { get: () => config.manualProxyUrl },
    useSystemCa: { get: () => config.useSystemCa },
  })
}

describe('ZenMux network settings', () => {
  it('normalizes host names without accepting credentials, paths or insecure protocols', () => {
    expect(normalizeApiDomain(' https://ZenMux.Dev:443/ ')).toBe('zenmux.dev')
    expect(normalizeApiDomain('edge.example.com:8443')).toBe('edge.example.com:8443')
    for (const value of ['', 'http://example.com', 'one@two.com', 'dev.example/path', 'bad..example', 'a.b?x', 'a.b#x', 'a.b:0']) {
      expect(normalizeApiDomain(value)).toBeUndefined()
    }
    for (const value of ['socks5://localhost:7890', 'socks5h://127.0.0.1:7890', 'https://proxy.example', 'http://[::1]:8080']) {
      expect(normalizeProxyUrl(value)).toBe(value)
    }
    for (const value of ['https://a:b@proxy.example', 'http://proxy.example/path', 'ftp://proxy.example', 'socks5://localhost', 'http://localhost:0']) {
      expect(normalizeProxyUrl(value)).toBeUndefined()
    }
  })

  it('does not change foreign origins, custom paths, browser routes or the process trust store', () => {
    const config: NetworkOptions = { apiDomain: 'zenmux.dev', proxyMode: 'inherit', manualProxyUrl: '', useSystemCa: false }
    const transport = network(config)
    for (const input of ['https://zenmux.ai/oauth/authorize', 'https://zenmux.ai/platform/oauth-completed',
      'https://zenmux.ai.example.org/api/v1/models', 'https://zenmux.ai/other', 'https://zenmux.ai:8443/api/v1/models']) {
      expect(transport.destination(input)).toBeUndefined()
    }
    const previous = getCACertificates('default')
    expect(transport.ca).toBeUndefined()
    config.useSystemCa = true
    expect(transport.ca).toEqual(expect.arrayContaining(previous))
    expect(getCACertificates('default')).toEqual(previous)
    config.useSystemCa = false
    expect(transport.ca).toBeUndefined()
  })

  it('tunnels OAuth and inference to the selected domain, fails closed, then switches to direct', async () => {
    const calls: string[] = []
    const proxy = createServer((_req, res) => { res.end('direct response') })
    proxy.on('connect', (req, socket) => {
      calls.push(req.url ?? '')
      socket.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
    })
    proxy.listen(0, '127.0.0.1')
    await once(proxy, 'listening')
    const address = proxy.address()
    if (address === null || typeof address === 'string') throw new Error('Missing test server')
    const manualProxyUrl = `http://127.0.0.1:${address.port}`
    const config: NetworkOptions = { apiDomain: 'relay.invalid:9443', proxyMode: 'manual', manualProxyUrl, useSystemCa: false }
    const transport = network(config)
    try {
      for (const path of ['/oauth/token', '/api/v1/responses', '/api/v1/chat/completions', '/api/anthropic/v1/messages']) {
        await expect(transport.fetch(fetch, 'https://zenmux.ai' + path, {
          method: 'POST', body: 'fixture', signal: AbortSignal.timeout(2000),
        })).rejects.toThrow()
      }
      expect(calls).toEqual(Array(4).fill('relay.invalid:9443'))
      config.proxyMode = 'direct'
      const response = await transport.fetch(fetch, manualProxyUrl)
      expect(await response.text()).toBe('direct response')
      config.proxyMode = 'manual'
      config.manualProxyUrl = 'invalid'
      expect(() => transport.fetch(fetch, manualProxyUrl)).toThrow('Invalid ZenMux proxy address')
    } finally {
      transport.close()
      proxy.closeAllConnections()
      proxy.close()
    }
  })
})
