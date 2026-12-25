import { isDeepStrictEqual } from 'node:util'
import type { partitionRefreshModels } from './model-refresh.js'

const DAY_MS = 24 * 60 * 60 * 1000
type Catalog = ReturnType<typeof partitionRefreshModels>

interface ProviderSettings {
  readonly ns: string
  readonly revision: number
  readonly user?: unknown
  readonly value: unknown
}

export interface ModelSettings {
  describe(options: { redactSecrets: true }): readonly ProviderSettings[]
  update(ns: string, patch: { models: readonly unknown[] } | { lastModelRefreshAt: number }, revision?: number): Promise<void>
  mutate(ns: string, ops: readonly { op: 'unset'; path: readonly ['models'] }[], revision: number): Promise<void>
}

function modelsOf(section: unknown): readonly unknown[] | undefined {
  if (!section || typeof section !== 'object' || !('models' in section)) return undefined
  if (!Array.isArray(section.models)) throw new Error('ZenMux model settings cannot be safely replaced.')
  return section.models
}

function snapshot(rows: readonly ProviderSettings[], ns: string) {
  const row = rows.find(item => item.ns === ns)
  if (!row) throw new Error(`ZenMux provider settings unavailable: ${ns}`)
  const previous = modelsOf(row.user)
  const effective = previous ?? modelsOf(row.value)
  if (!effective) throw new Error(`ZenMux models unavailable: ${ns}`)
  return { revision: row.revision, previous, effective }
}

// Older profiles can still override the bundled Chat list with only the
// non-Anthropic models, even if their daily refresh succeeded minutes ago.
function hasLegacySplit(settings: ModelSettings): boolean {
  const rows = settings.describe({ redactSecrets: true })
  const chat = snapshot(rows, 'zenmux-openai').previous
  if (!chat?.length || snapshot(rows, 'zenmux-responses').previous) return false
  const ids = (models: readonly unknown[]) => models.flatMap(model =>
    model && typeof model === 'object' && 'id' in model && typeof model.id === 'string' ? [model.id] : [])
  const messages = new Set(ids(snapshot(rows, 'zenmux-anthropic').effective))
  const chatIds = ids(chat)
  return messages.size > 0 && chatIds.length > 0 && chatIds.every(id => !messages.has(id))
}

/** DSH applies one row per write. Validate all rows first, then unwind completed writes in reverse order. */
async function publishModels(settings: ModelSettings, catalog: Catalog, checkCurrent: () => void): Promise<void> {
  const rows = settings.describe({ redactSecrets: true })
  const providers = [
    { ns: 'zenmux-responses', models: catalog.responsesModels },
    { ns: 'zenmux-anthropic', models: catalog.anthropicModels },
    { ns: 'zenmux-openai', models: catalog.openaiModels },
  ].map(provider => ({ ...provider, ...snapshot(rows, provider.ns) }))
  const written: typeof providers = []
  checkCurrent()
  try {
    for (const provider of providers) {
      if (isDeepStrictEqual(provider.effective, provider.models)) continue
      await settings.update(provider.ns, { models: provider.models }, provider.revision)
      written.push(provider)
      checkCurrent()
    }
  } catch (error) {
    let restoreFailed = false
    for (const provider of written.reverse()) {
      try {
        const current = snapshot(settings.describe({ redactSecrets: true }), provider.ns)
        if (isDeepStrictEqual(current.previous, provider.previous)) continue
        // A later edit belongs to the user. Still restore the other providers.
        if (current.revision !== provider.revision + 1 || !isDeepStrictEqual(current.previous, provider.models)) {
          restoreFailed = true
          continue
        }
        if (provider.previous) {
          await settings.update(provider.ns, { models: provider.previous }, current.revision)
        } else {
          await settings.mutate(provider.ns, [{ op: 'unset', path: ['models'] }], current.revision)
        }
      } catch {
        restoreFailed = true
      }
    }
    if (restoreFailed) {
      throw new Error('ZenMux could not restore the previous catalog. Check the provider settings and retry.')
    }
    throw error
  }
}

/** One refresh per profile at a time. The model queue never holds the OAuth token writer. */
export class CatalogSync {
  private settings: ModelSettings | undefined
  private timer: NodeJS.Timeout | undefined
  private dueAt: number | undefined
  private generation = 0
  private running: { generation: number; promise: Promise<string> } | undefined

  constructor(
    private readonly load: () => Promise<Catalog>,
    private readonly warn: (message: string) => void,
  ) {}

  attach(settings: ModelSettings): () => void {
    this.settings = settings
    if (this.dueAt !== undefined && this.dueAt > Date.now()) {
      try {
        if (hasLegacySplit(settings)) this.dueAt = Date.now()
      } catch {
        // Incomplete provider registration must not block login or the scheduled refresh.
        this.warn('zenmux: could not check the saved model groups on startup')
      }
    }
    this.schedule()
    return () => {
      if (this.settings !== settings) return
      this.generation++
      clearTimeout(this.timer)
      this.settings = undefined
    }
  }

  /** New authorization always refreshes. Restored sessions resume the last successful 24-hour interval. */
  signedIn(lastModelRefreshAt = 0): void {
    this.generation++
    const now = Date.now()
    this.dueAt = lastModelRefreshAt > 0 && lastModelRefreshAt <= now ? lastModelRefreshAt + DAY_MS : now
    this.schedule()
  }

  signedOut(): void {
    this.generation++
    clearTimeout(this.timer)
    this.dueAt = undefined
  }

  private schedule(): void {
    clearTimeout(this.timer)
    if (!this.settings || this.dueAt === undefined) return
    this.timer = setTimeout(() => {
      const generation = this.generation
      void this.refresh().catch(() => {
        if (generation === this.generation) this.warn('zenmux: automatic model refresh failed')
      })
    }, Math.max(0, this.dueAt - Date.now()))
    this.timer.unref()
  }

  refresh(): Promise<string> {
    const { settings, generation, running } = this
    if (!settings) return Promise.reject(new Error('DSH settings service is unavailable; restart DSH and try again.'))
    if (running?.generation === generation) return running.promise
    clearTimeout(this.timer)
    const checkCurrent = () => {
      if (generation !== this.generation) throw new Error('ZenMux model refresh canceled.')
    }
    let completedAt: number | undefined
    const run = async () => {
      checkCurrent()
      const catalog = await this.load()
      checkCurrent()
      if (!catalog.responsesModels.length || !catalog.anthropicModels.length || !catalog.openaiModels.length) {
        throw new Error('ZenMux model listing returned no usable models; keeping the existing configuration.')
      }
      await publishModels(settings, catalog, checkCurrent)
      checkCurrent()
      completedAt = Date.now()
      try {
        await settings.update('zenmux', { lastModelRefreshAt: completedAt })
      } catch {
        this.warn('zenmux: could not persist the model refresh timestamp')
      }
      return `ZenMux models refreshed: ${catalog.responsesModels.length} Responses + ${catalog.anthropicModels.length} Anthropic + ${catalog.openaiModels.length} OpenAI Chat.`
    }
    // On re-login, allow the previous generation to finish any compensating write first.
    const promise = (running ? running.promise.then(run, run) : run()).finally(() => {
      if (this.running?.promise === promise) this.running = undefined
      if (generation !== this.generation || this.dueAt === undefined) return
      // A failed manual refresh must not delay a daily check that was already scheduled.
      if (completedAt !== undefined) this.dueAt = completedAt + DAY_MS
      else if (this.dueAt <= Date.now()) this.dueAt = Date.now() + DAY_MS
      this.schedule()
    })
    this.running = { generation, promise }
    return promise
  }

  async dispose(): Promise<void> {
    this.signedOut()
    this.settings = undefined
    await this.running?.promise.catch(() => {})
  }
}
