import { isDeepStrictEqual } from 'node:util'
import type { partitionRefreshModels } from './model-refresh.js'

const DAY_MS = 24 * 60 * 60 * 1000
const ANTHROPIC = 'zenmux-anthropic'
const OPENAI = 'zenmux-openai'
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

/** DSH applies one provider row per write. Undo the first edit if the second cannot commit. */
async function publishModels(settings: ModelSettings, catalog: Catalog, checkCurrent: () => void): Promise<void> {
  const rows = settings.describe({ redactSecrets: true })
  const anthropic = snapshot(rows, ANTHROPIC)
  const openai = snapshot(rows, OPENAI)
  const changeAnthropic = !isDeepStrictEqual(anthropic.effective, catalog.anthropicModels)
  const changeOpenAI = !isDeepStrictEqual(openai.effective, catalog.openaiOnlyModels)
  checkCurrent()
  if (changeAnthropic) await settings.update(ANTHROPIC, { models: catalog.anthropicModels }, anthropic.revision)
  try {
    checkCurrent()
    if (changeOpenAI) await settings.update(OPENAI, { models: catalog.openaiOnlyModels }, openai.revision)
  } catch (error) {
    if (!changeAnthropic) throw error
    try {
      const current = snapshot(settings.describe({ redactSecrets: true }), ANTHROPIC)
      if (!isDeepStrictEqual(current.previous, anthropic.previous)) {
        // Do not overwrite a later edit. Restoring an inherited list must remove the override.
        if (current.revision !== anthropic.revision + 1) throw new Error('Provider settings changed concurrently.')
        if (anthropic.previous) {
          await settings.update(ANTHROPIC, { models: anthropic.previous }, current.revision)
        } else {
          await settings.mutate(ANTHROPIC, [{ op: 'unset', path: ['models'] }], current.revision)
        }
      }
    } catch {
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
      if (!catalog.anthropicModels.length || !catalog.openaiOnlyModels.length) {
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
      return `ZenMux models refreshed: ${catalog.anthropicModels.length} Anthropic + ${catalog.openaiOnlyModels.length} OpenAI-only.`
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
