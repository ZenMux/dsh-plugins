import { afterEach, describe, expect, it, vi } from 'vitest'
import { CatalogSync, type ModelSettings } from '../src/catalog-sync.js'

const DAY = 86_400_000
const previous: readonly unknown[] = [{ id: 'old-a', name: 'Original', input: ['text'], compat: { custom: true } }]
const catalog = {
  responsesModels: [{ id: 'r', name: 'R', input: ['text'] }],
  anthropicModels: [{ id: 'a', name: 'A', input: ['text'] }],
  openaiModels: [{ id: 'b', name: 'B', input: ['text'] }],
}
const providers = ['zenmux-responses', 'zenmux-anthropic', 'zenmux-openai']

function profile(inherited = false) {
  const rows = providers.map((ns, index) => ({
    ns,
    revision: 7 + index,
    models: inherited ? undefined : previous,
  }))
  const rowFor = (ns: string) => {
    const row = rows.find(item => item.ns === ns)
    if (!row) throw new Error('Unknown provider')
    return row
  }
  const beforeUpdate = vi.fn<(ns: string) => void>()
  const writes: string[] = []
  const describe = () => rows.map(({ ns, revision, models }) => ({
    ns, revision, value: { models: models ?? previous }, user: models ? { models } : {},
  }))
  const edit = (ns: string, models: readonly unknown[] | undefined) => {
    const row = rowFor(ns)
    row.models = models
    row.revision++
  }
  const update = vi.fn<ModelSettings['update']>(async (ns, patch, expected) => {
    if ('lastModelRefreshAt' in patch) return
    beforeUpdate(ns)
    expect(expected).toBe(rowFor(ns).revision)
    writes.push(ns)
    edit(ns, patch.models)
  })
  const mutate = vi.fn<ModelSettings['mutate']>(async (ns, ops, expected) => {
    expect(expected).toBe(rowFor(ns).revision)
    expect(ops).toEqual([{ op: 'unset', path: ['models'] }])
    writes.push(ns)
    edit(ns, undefined)
  })
  return { describe, update, mutate, beforeUpdate, writes, edit }
}

afterEach(() => vi.useRealTimers())

describe('catalog publication and scheduling', () => {
  it.each([true, false])('restores both providers on third-write failure (inherited=%s)', async inherited => {
    const settings = profile(inherited)
    const original = settings.describe().map(row => row.user)
    const sync = new CatalogSync(async () => catalog, vi.fn())
    sync.attach(settings)
    settings.beforeUpdate.mockImplementation(ns => {
      if (ns === 'zenmux-openai') throw new Error('rejected')
    })
    await expect(sync.refresh()).rejects.toThrow('rejected')
    expect(settings.writes).toEqual(['zenmux-responses', 'zenmux-anthropic', 'zenmux-anthropic', 'zenmux-responses'])
    expect(settings.describe().map(row => row.user)).toEqual(original)
    expect(settings.mutate).toHaveBeenCalledTimes(inherited ? 2 : 0)
    expect(settings.update.mock.calls.some(([name]) => name === 'zenmux')).toBe(false)
  })

  it.each(providers)('undoes completed writes if signed out while updating %s', async target => {
    const settings = profile()
    const sync = new CatalogSync(async () => catalog, vi.fn())
    sync.attach(settings)
    settings.beforeUpdate.mockImplementation(ns => {
      if (ns === target) sync.signedOut()
    })
    await expect(sync.refresh()).rejects.toThrow('canceled')
    const written = providers.slice(0, providers.indexOf(target) + 1)
    expect(settings.writes).toEqual([...written, ...written.toReversed()])
    expect(settings.describe().every(row => row.user.models === previous)).toBe(true)
    expect(settings.update.mock.calls.some(([name]) => name === 'zenmux')).toBe(false)
  })

  it('preserves a later edit and continues rolling back other providers', async () => {
    const settings = profile()
    const sync = new CatalogSync(async () => catalog, vi.fn())
    sync.attach(settings)
    settings.beforeUpdate.mockImplementation(ns => {
      if (ns !== 'zenmux-openai') return
      settings.edit('zenmux-anthropic', [{ id: 'edited' }])
      throw new Error('conflict')
    })
    await expect(sync.refresh()).rejects.toThrow('could not restore')
    expect(settings.describe().map(row => row.value.models)).toEqual([previous, [{ id: 'edited' }], previous])
    expect(settings.writes).toEqual(['zenmux-responses', 'zenmux-anthropic', 'zenmux-responses'])
  })

  it('skips unchanged rows and reports counts by protocol', async () => {
    const settings = profile()
    settings.edit('zenmux-anthropic', catalog.anthropicModels)
    const sync = new CatalogSync(async () => catalog, vi.fn())
    sync.attach(settings)
    await expect(sync.refresh()).resolves.toBe('ZenMux models refreshed: 1 Responses + 1 Anthropic + 1 OpenAI Chat.')
    expect(settings.writes).toEqual(['zenmux-responses', 'zenmux-openai'])
    await sync.refresh()
    expect(settings.writes).toEqual(['zenmux-responses', 'zenmux-openai'])
  })

  it('requires all rows and model groups before writing anything', async () => {
    const settings = profile()
    const load = vi.fn(async () => catalog)
    const sync = new CatalogSync(load, vi.fn())
    sync.attach({ ...settings, describe: () => settings.describe().slice(0, 2) })
    await expect(sync.refresh()).rejects.toThrow('settings unavailable')
    sync.attach(settings)
    for (const group of Object.keys(catalog)) {
      load.mockResolvedValueOnce({ ...catalog, [group]: [] })
      await expect(sync.refresh()).rejects.toThrow('no usable models')
    }
    expect(settings.update).not.toHaveBeenCalled()
  })

  it('coalesces concurrent requests and discards a response from a logged-out session', async () => {
    const pending = Promise.withResolvers<typeof catalog>()
    const load = vi.fn(() => pending.promise)
    const settings = profile()
    const sync = new CatalogSync(load, vi.fn())
    sync.attach(settings)
    sync.signedIn()
    const first = sync.refresh()
    expect(sync.refresh()).toBe(first)
    expect(load).toHaveBeenCalledOnce()
    sync.signedOut()
    pending.resolve(catalog)
    await expect(first).rejects.toThrow('canceled')
    expect(settings.update).not.toHaveBeenCalled()
  })

  it('refreshes an old disjoint Chat override on upgrade, then resumes the daily schedule', async () => {
    vi.useFakeTimers()
    const settings = profile(true)
    settings.edit('zenmux-openai', [{ id: 'chat-only' }])
    const merged = { ...catalog, openaiModels: [...catalog.anthropicModels, ...catalog.openaiModels] }
    const load = vi.fn(async () => merged)
    for (const startup of [1, 2]) {
      const sync = new CatalogSync(load, vi.fn())
      sync.signedIn(Date.now() - 1000)
      sync.attach(settings)
      await vi.advanceTimersByTimeAsync(0)
      expect(load).toHaveBeenCalledOnce()
      expect(settings.describe().find(row => row.ns === 'zenmux-openai')?.value.models).toEqual(merged.openaiModels)
      await sync.dispose()
      if (startup === 1) settings.edit('zenmux-responses', undefined)
    }
  })

  it('does not postpone the next daily check after an early manual failure', async () => {
    vi.useFakeTimers()
    const load = vi.fn(async () => catalog).mockRejectedValueOnce(new Error('offline'))
    const sync = new CatalogSync(load, vi.fn())
    sync.attach(profile())
    sync.signedIn(Date.now() - DAY + 100)
    await expect(sync.refresh()).rejects.toThrow('offline')
    await vi.advanceTimersByTimeAsync(100)
    expect(load).toHaveBeenCalledTimes(2)
    await sync.dispose()
  })

  it('does not lose the new login refresh when the previous one is still downloading', async () => {
    vi.useFakeTimers()
    const previousLogin = Promise.withResolvers<typeof catalog>()
    const load = vi.fn(async () => catalog).mockImplementationOnce(() => previousLogin.promise)
    const sync = new CatalogSync(load, vi.fn())
    const settings = profile()
    sync.attach(settings)
    sync.signedIn()
    await vi.advanceTimersByTimeAsync(0)
    sync.signedIn()
    await vi.advanceTimersByTimeAsync(0)
    previousLogin.resolve(catalog)
    await vi.advanceTimersByTimeAsync(1)
    expect(load).toHaveBeenCalledTimes(2)
    expect(settings.update).toHaveBeenCalledTimes(4)
    await sync.dispose()
  })

  it('retries on the next day after a failed sync and stops when settings detach or the plugin unloads', async () => {
    vi.useFakeTimers()
    const settings = profile()
    const load = vi.fn(async () => catalog).mockRejectedValueOnce(new Error('private upstream payload'))
    const warn = vi.fn()
    const sync = new CatalogSync(load, warn)
    sync.signedIn()
    const detach = sync.attach(settings)
    await vi.advanceTimersByTimeAsync(0)
    expect(warn).toHaveBeenCalledWith('zenmux: automatic model refresh failed')
    expect(settings.update).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(DAY - 1)
    expect(load).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(1)
    expect(load).toHaveBeenCalledTimes(2)
    expect(settings.update).toHaveBeenLastCalledWith('zenmux', { lastModelRefreshAt: Date.now() })
    detach()
    await vi.advanceTimersByTimeAsync(DAY)
    expect(load).toHaveBeenCalledTimes(2)
    sync.attach(settings)
    await sync.dispose()
    await vi.advanceTimersByTimeAsync(DAY * 2)
    expect(load).toHaveBeenCalledTimes(2)
  })
})
