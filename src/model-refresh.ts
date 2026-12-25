export interface RefreshModel {
  readonly id: string
  readonly name: string
  readonly contextWindow?: number
  readonly maxTokens?: number
  readonly input: readonly string[]
  readonly reasoningEfforts?: Readonly<Record<string, string | null>>
}

interface CatalogEntry {
  readonly id?: unknown
  readonly display_name?: unknown
  readonly name?: unknown
  readonly context_length?: unknown
  readonly max_output_tokens?: unknown
  readonly input_modalities?: unknown
  readonly output_modalities?: unknown
  readonly capabilities?: unknown
}

function positiveInteger(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined
}

export function modelsFromPayload(payload: unknown): RefreshModel[] {
  if (typeof payload !== 'object' || payload === null || !Array.isArray(Reflect.get(payload, 'data'))) {
    throw new Error('ZenMux model response does not contain a data array')
  }
  const models: RefreshModel[] = []
  const seen = new Set<string>()
  for (const raw of Reflect.get(payload, 'data') as unknown[]) {
    if (typeof raw !== 'object' || raw === null) throw new Error('Invalid ZenMux model entry.')
    const entry = raw as CatalogEntry
    const id = typeof entry.id === 'string' ? entry.id.trim() : ''
    const outputs = Array.isArray(entry.output_modalities) ? entry.output_modalities : []
    if (!id || !outputs.length || !outputs.every((value: unknown) => typeof value === 'string' && value.trim().length > 0)) {
      throw new Error('Invalid ZenMux model entry.')
    }
    if (seen.has(id) || !outputs.includes('text')) continue
    // The OpenAI listing also contains audio-only transcription models.
    if (Array.isArray(entry.input_modalities) && entry.input_modalities.length > 0
      && !entry.input_modalities.includes('text') && !entry.input_modalities.includes('image')) continue
    seen.add(id)
    const inputs = Array.isArray(entry.input_modalities) && entry.input_modalities.includes('image')
      ? ['text', 'image']
      : ['text']
    const capabilities = typeof entry.capabilities === 'object' && entry.capabilities !== null
      ? entry.capabilities as { reasoning?: unknown }
      : undefined
    const contextWindow = positiveInteger(entry.context_length)
    const maxTokens = positiveInteger(entry.max_output_tokens)
    let name = id
    if (typeof entry.display_name === 'string' && entry.display_name.trim() !== '') name = entry.display_name.trim()
    else if (typeof entry.name === 'string' && entry.name.trim() !== '') name = entry.name.trim()
    if (/[\r\n\u0085\u2028\u2029]/u.test(id + name)) throw new Error('Invalid multiline ZenMux model entry.')
    models.push({
      id,
      name,
      ...contextWindow === undefined ? {} : { contextWindow },
      ...maxTokens === undefined ? {} : { maxTokens },
      input: inputs,
      ...capabilities?.reasoning === true ? {
        reasoningEfforts: { off: null, minimal: 'minimal', low: 'low', medium: 'medium', high: 'high' },
      } : {},
    })
  }
  return models
}

// The OpenAI listing lacks wire protocol information. Use the endpoint-filtered
// public directory only as an allowlist, never as a source of additional models.
export const RESPONSES_CATALOG_URL = 'https://zenmux.ai/api/frontend/model/listByFilter?supported_protocol=responses'

function responsesIds(payload: unknown): Set<string> {
  if (!payload || typeof payload !== 'object' || !('data' in payload) || !Array.isArray(payload.data)) {
    throw new Error('Invalid ZenMux Responses catalog.')
  }
  const ids = new Set<string>()
  for (const entry of payload.data as unknown[]) {
    if (!entry || typeof entry !== 'object' || !('slug' in entry) || typeof entry.slug !== 'string'
      || !entry.slug.trim() || !('suitable_api' in entry) || typeof entry.suitable_api !== 'string') {
      throw new Error('Invalid ZenMux Responses catalog entry.')
    }
    if (entry.suitable_api.split(',').some(api => api.trim() === 'responses')) ids.add(entry.slug.trim())
  }
  return ids
}

export function partitionRefreshModels(openaiPayload: unknown, anthropicPayload: unknown, responsesPayload: unknown) {
  const openaiModels = modelsFromPayload(openaiPayload)
  const anthropicModels = modelsFromPayload(anthropicPayload)
  const supported = responsesIds(responsesPayload)
  return {
    responsesModels: openaiModels.filter(model => supported.has(model.id)),
    anthropicModels,
    openaiModels,
  }
}
