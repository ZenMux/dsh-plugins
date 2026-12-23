import { afterEach, describe, expect, it, vi } from 'vitest'
import { CatalogSync, type ModelSettings } from '../src/catalog-sync.js'

const DAY = 86_400_000
const previous = [{ id: 'old-a', name: 'Original', input: ['text'], compat: { custom: true } }]
const catalog = {
  anthropicModels: [{ id: 'a', name: 'A', input: ['text'] }],
  openaiOnlyModels: [{ id: 'b', name: 'B', input: ['text'] }],
}

function profile(inherited = false) {
  let revision = 7
  let models: readonly unknown[] | undefined = inherited ? undefined : previous
  const failSecond = vi.fn<() => void>()
  const describe = () => [
    { ns: 'zenmux-anthropic', revision, value: { models: models ?? previous }, user: models ? { models } : {} },
    { ns: 'zenmux-openai', revision: 4, value: { models: [{ id: 'old-b' }] }, user: {} },
  ]
  const update = vi.fn<ModelSettings['update']>(async (ns, patch, expected) => {
    if (ns === 'zenmux-openai') {
      expect(expected).toBe(4)
      failSecond()
    } else if (ns === 'zenmux-anthropic' && 'models' in patch) {
      expect(expected).toBe(revision)
      models = patch.models
      revision++
    }
  })
  const mutate = vi.fn<ModelSettings['mutate']>(async (ns, ops, expected) => {
    expect(ns).toBe('zenmux-anthropic')
    expect(expected).toBe(revision)
    expect(ops).toEqual([{ op: 'unset', path: ['models'] }])
    models = undefined
    revision++
  })
  return { describe, update, mutate, failSecond, edit: () => { revision++; models = [{ id: 'edited' }] } }
}

afterEach(() => vi.useRealTimers())

describe('catalog publication and scheduling', () => {
  it.each([true, false])('restores the first provider on second-write failure (inherited=%s)', async inherited => {
    const settings = profile(inherited)
    const sync = new CatalogSync(async () => catalog, vi.fn())
    sync.attach(settings)
    settings.failSecond.mockImplementationOnce(() => { throw new Error('rejected') })
    await expect(sync.refresh()).rejects.toThrow('rejected')
    expect(settings.describe()[0]?.value.models).toEqual(previous)
    expect(settings.mutate).toHaveBeenCalledTimes(inherited ? 1 : 0)
    expect(settings.update.mock.calls.some(([name]) => name === 'zenmux')).toBe(false)
  })

  it('leaves a later user edit untouched when a rollback would conflict', async () => {
    const settings = profile()
    const sync = new CatalogSync(async () => catalog, vi.fn())
    sync.attach(settings)
    settings.failSecond.mockImplementationOnce(() => { settings.edit(); throw new Error('conflict') })
    await expect(sync.refresh()).rejects.toThrow('could not restore')
    expect(settings.describe()[0]?.value.models).toEqual([{ id: 'edited' }])
    expect(settings.update).toHaveBeenCalledTimes(2)
  })

  it('requires both rows and both model groups before writing anything', async () => {
    const settings = profile()
    const load = vi.fn(async () => catalog)
    const sync = new CatalogSync(load, vi.fn())
    sync.attach({ ...settings, describe: () => settings.describe().slice(0, 1) })
    await expect(sync.refresh()).rejects.toThrow('settings unavailable')
    sync.attach(settings)
    load.mockResolvedValueOnce({ ...catalog, openaiOnlyModels: [] })
    await expect(sync.refresh()).rejects.toThrow('no usable models')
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
    expect(settings.update).toHaveBeenCalledTimes(3)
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
