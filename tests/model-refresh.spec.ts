import { describe, expect, it } from 'vitest'
import { partitionRefreshModels } from '../src/model-refresh.js'

describe('partitionRefreshModels', () => {
  it('rejects malformed catalog entries instead of publishing an incomplete list', () => {
    const valid = { id: 'shared', output_modalities: ['text'] }
    for (const row of [null, {}, { id: 'bad' }, { ...valid, output_modalities: [] },
      { ...valid, output_modalities: ['text', null] }, { ...valid, id: 'bad\nentry' }]) {
      expect(() => partitionRefreshModels({ data: [valid, row] }, { data: [valid] }, { data: [] })).toThrow()
    }
  })

  it('rejects invalid Responses metadata before publishing a partial list', () => {
    const empty = { data: [] }
    for (const metadata of [null, {}, { data: [null] }, { data: [{ slug: 'bad' }] },
      { data: [{ slug: ' ', suitable_api: 'responses' }] }]) {
      expect(() => partitionRefreshModels(empty, empty, metadata)).toThrow('Responses')
    }
  })

  it('retains shared IDs per provider, with Responses restricted to visible supported text models', () => {
    const result = partitionRefreshModels(
      { data: [
        { id: 'shared', name: 'Shared', output_modalities: ['text'] },
        { id: 'openai-only', display_name: 'OpenAI only', output_modalities: ['text'], context_length: 1000 },
        { id: 'image', output_modalities: ['image'] },
        { id: 'audio', input_modalities: ['audio'], output_modalities: ['text'] },
        { id: 'shared', name: 'Duplicate', output_modalities: ['text'] },
      ] },
      { data: [
        { id: 'shared', display_name: 'Shared Anthropic', output_modalities: ['text'], capabilities: { reasoning: true } },
      ] },
      { data: [
        { slug: 'shared', suitable_api: 'messages, responses,chat.completions' },
        { slug: 'shared', suitable_api: 'responses' },
        { slug: 'hidden', suitable_api: 'responses' },
        { slug: 'image', suitable_api: 'responses' },
        { slug: 'openai-only', suitable_api: 'chat.completions' },
      ] },
    )
    expect(result.responsesModels).toEqual([{ id: 'shared', name: 'Shared', input: ['text'] }])
    expect(result.anthropicModels).toHaveLength(1)
    expect(result.anthropicModels[0]?.reasoningEfforts?.medium).toBe('medium')
    expect(result.openaiModels.map(model => model.id)).toEqual(['shared', 'openai-only'])
  })
})
