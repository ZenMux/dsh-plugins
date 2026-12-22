/** The only network fields exposed to the profile settings UI. */
export interface NetworkOptions {
  apiDomain: string
  proxyMode: 'inherit' | 'direct' | 'manual'
  manualProxyUrl: string
  useSystemCa: boolean
}

export const DEFAULT_API_DOMAIN = 'zenmux.ai'

/** Accept an HTTPS host and optional port. Paths, credentials and URL control characters are never valid. */
export function normalizeApiDomain(value: string): string | undefined {
  const authority = value.trim().replace(/^https:\/\//i, '').replace(/\/$/, '')
  if (!/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(authority)) return undefined
  const url = URL.parse(`https://${authority}`)
  if (!url || url.port === '0' || url.hostname.length > 253) return undefined
  const labels = url.hostname.split('.')
  if (labels.length < 2 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) {
    return undefined
  }
  return url.host
}

/** Manual settings are visible in the local profile, so don't accept embedded proxy credentials. */
export function normalizeProxyUrl(value: string): string | undefined {
  const text = value.trim()
  if (!/^(?:https?|socks5h?):\/\/(?:[\w.-]+|\[[\da-f:]+\])(?::\d{1,5})?\/?$/i.test(text)) return undefined
  const url = URL.parse(text)
  if (!url || !url.hostname || url.port === '0') return undefined
  if (url.protocol.startsWith('socks') && !url.port) return undefined
  return `${url.protocol}//${url.host}`
}
