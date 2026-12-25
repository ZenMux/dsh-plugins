import { describe, expect, it } from 'vitest'
import { modelsFromPayload as selectLanguageModels } from '../src/model-refresh.js'
import {
  partitionLanguageModels,
  renderCatalog,
  replaceGeneratedCatalog,
} from '../scripts/sync-zenmux-models.mjs'

describe('ZenMux /models catalog generation', () => {
  const payload = {
    data: [
      {
        id: 'openai/gpt-test',
        display_name: "OpenAI: Tester's Model",
        context_length: 128000,
        input_modalities: ['text', 'image'],
        output_modalities: ['text'],
        capabilities: { reasoning: true },
      },
      {
        id: 'openai/openai-only-test',
        display_name: 'OpenAI Only',
        context_length: 64000,
        input_modalities: ['text'],
        output_modalities: ['text'],
        capabilities: { reasoning: false },
      },
      {
        id: 'openai/text-embedding-test',
        display_name: 'Embedding',
        context_length: 8192,
        input_modalities: ['text'],
        output_modalities: ['embeddings'],
      },
    ],
  }
  const anthropicPayload = { data: [payload.data[0]] }

  it('rejects an incomplete response even when some entries look usable', () => {
    for (const invalid of [null, {}, { id: '  ', output_modalities: ['text'] }, { id: 'missing' },
      { id: 'empty', output_modalities: [] }, { id: 'invalid', output_modalities: ['text', null] }]) {
      expect(() => selectLanguageModels({ data: [payload.data[0], invalid] })).toThrow()
    }
    expect(() => selectLanguageModels({})).toThrow('data array')
  })

  it('preserves the first text entry per id and uses the runtime name fallback', () => {
    const model = { id: 'fresh/model', display_name: ' ', name: ' Fresh ', output_modalities: ['text'] }
    expect(selectLanguageModels({ data: [model, { ...model, name: 'Duplicate' }] })).toMatchObject([
      { id: 'fresh/model', name: 'Fresh' },
    ])
    expect(() => renderCatalog(selectLanguageModels({ data: [{ ...model, name: 'Bad\nname' }] }))).toThrow('multiline')
  })

  it('keeps only text-output models and maps DSH-supported input modalities', () => {
    expect(selectLanguageModels(payload)).toEqual([{
      id: 'openai/gpt-test',
      name: "OpenAI: Tester's Model",
      contextWindow: 128000,
      maxTokens: undefined,
      input: ['text', 'image'],
      reasoningEfforts: { off: null, minimal: 'minimal', low: 'low', medium: 'medium', high: 'high' },
    }, {
      id: 'openai/openai-only-test',
      name: 'OpenAI Only',
      contextWindow: 64000,
      maxTokens: undefined,
      input: ['text'],
    }])
  })

  it('lists a model once per supported protocol and counts distinct IDs', () => {
    const responses = { data: [{ slug: 'openai/gpt-test', suitable_api: 'chat.completions,messages,responses' }] }
    expect(partitionLanguageModels(payload, anthropicPayload, responses)).toEqual({
      responsesModels: [selectLanguageModels(payload)[0]],
      anthropicModels: [selectLanguageModels(payload)[0]],
      openaiModels: selectLanguageModels(payload),
      totalUnique: 2,
    })
  })

  it('renders safe YAML and replaces only the generated marker body', () => {
    const catalog = renderCatalog(selectLanguageModels(payload))
    expect(catalog).toContain("name: 'OpenAI: Tester''s Model'")
    expect(catalog).toContain('reasoningEfforts:')
    expect(replaceGeneratedCatalog([
      'before',
      '          # test-catalog:start',
      '          - id: stale',
      '          # test-catalog:end',
      'after',
      '',
    ].join('\n'), catalog, '          # test-catalog:start', '          # test-catalog:end')).toBe([
      'before',
      '          # test-catalog:start',
      catalog,
      '          # test-catalog:end',
      'after',
      '',
    ].join('\n'))
  })
})
