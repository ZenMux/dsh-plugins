import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { partitionRefreshModels, RESPONSES_CATALOG_URL } from '../src/model-refresh.ts'

const RESPONSES_START_MARKER = '          # zenmux-responses-model-catalog:start'
const RESPONSES_END_MARKER = '          # zenmux-responses-model-catalog:end'
const ANTHROPIC_START_MARKER = '          # zenmux-anthropic-model-catalog:start'
const ANTHROPIC_END_MARKER = '          # zenmux-anthropic-model-catalog:end'
const OPENAI_START_MARKER = '          # zenmux-openai-model-catalog:start'
const OPENAI_END_MARKER = '          # zenmux-openai-model-catalog:end'
const DEFAULT_CATALOG_URL = 'https://zenmux.ai/api/v1/models'
const DEFAULT_ANTHROPIC_CATALOG_URL = 'https://zenmux.ai/api/anthropic/v1/models'
const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const patchPath = resolve(repositoryRoot, 'cordis.patch.yml')
const execFileAsync = promisify(execFile)

function quoted(value) {
  if (/[\r\n\u0085\u2028\u2029]/u.test(value)) throw new Error('ZenMux model IDs and names must be single-line values')
  return `'${value.replaceAll("'", "''")}'`
}

export function partitionLanguageModels(openaiPayload, anthropicPayload, responsesPayload) {
  const catalog = partitionRefreshModels(openaiPayload, anthropicPayload, responsesPayload)
  const uniqueIds = new Set([...catalog.anthropicModels, ...catalog.openaiModels].map(model => model.id))
  return { ...catalog, totalUnique: uniqueIds.size }
}

export function renderCatalog(models) {
  const lines = []
  for (const model of models) {
    lines.push(`          - id: ${quoted(model.id)}`)
    lines.push(`            name: ${quoted(model.name)}`)
    if (model.contextWindow !== undefined) lines.push(`            contextWindow: ${model.contextWindow}`)
    if (model.maxTokens !== undefined) lines.push(`            maxTokens: ${model.maxTokens}`)
    lines.push('            input:')
    for (const modality of model.input) lines.push(`              - ${modality}`)
    if (model.reasoningEfforts) {
      lines.push('            reasoningEfforts:')
      lines.push("              'off': null")
      lines.push('              minimal: minimal')
      lines.push('              low: low')
      lines.push('              medium: medium')
      lines.push('              high: high')
    }
  }
  return lines.join('\n')
}

export function replaceGeneratedCatalog(patch, catalog, startMarker, endMarker) {
  const start = patch.indexOf(startMarker)
  const end = patch.indexOf(endMarker)
  if (start < 0 || end < 0 || end <= start) {
    throw new Error('cordis.patch.yml is missing the ZenMux model catalog markers')
  }
  const afterStart = start + startMarker.length
  return `${patch.slice(0, afterStart)}\n${catalog}\n${patch.slice(end)}`
}

function parseArgs(argv) {
  const options = {
    check: false,
    input: undefined,
    anthropicInput: undefined,
    responsesInput: undefined,
    responsesUrl: process.env.ZENMUX_RESPONSES_CATALOG_URL ?? RESPONSES_CATALOG_URL,
    url: process.env.ZENMUX_MODELS_CATALOG_URL ?? DEFAULT_CATALOG_URL,
    anthropicUrl: process.env.ZENMUX_ANTHROPIC_MODELS_CATALOG_URL ?? DEFAULT_ANTHROPIC_CATALOG_URL,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--check') options.check = true
    else if (arg === '--input') options.input = argv[++index]
    else if (arg === '--anthropic-input') options.anthropicInput = argv[++index]
    else if (arg === '--responses-input') options.responsesInput = argv[++index]
    else if (arg === '--responses-url') options.responsesUrl = argv[++index]
    else if (arg === '--url') options.url = argv[++index]
    else if (arg === '--anthropic-url') options.anthropicUrl = argv[++index]
    else throw new Error(`Unknown argument: ${arg}`)
  }
  if (options.input === undefined && (typeof options.url !== 'string' || options.url.trim() === '')) {
    throw new Error('A non-empty ZenMux model catalog URL is required')
  }
  if (options.anthropicInput === undefined && (typeof options.anthropicUrl !== 'string' || options.anthropicUrl.trim() === '')) {
    throw new Error('A non-empty ZenMux Anthropic model catalog URL is required')
  }
  if (options.responsesInput === undefined && (typeof options.responsesUrl !== 'string' || options.responsesUrl.trim() === '')) {
    throw new Error('A non-empty ZenMux Responses catalog URL is required')
  }
  return options
}

async function loadPayload(input, url) {
  if (input !== undefined) return JSON.parse(await readFile(resolve(input), 'utf8'))
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) })
    if (!response.ok) throw new Error(`ZenMux /models returned HTTP ${response.status}`)
    return response.json()
  } catch (fetchError) {
    try {
      const { stdout } = await execFileAsync('curl', [
        '--fail',
        '--silent',
        '--show-error',
        '--location',
        '--max-time',
        '30',
        '--header',
        'Accept: application/json',
        url,
      ], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 })
      return JSON.parse(stdout)
    } catch (curlError) {
      throw new Error('Unable to fetch the ZenMux /models catalog with Node or curl', {
        cause: new AggregateError([fetchError, curlError]),
      })
    }
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const [openaiPayload, anthropicPayload, responsesPayload] = await Promise.all([
    loadPayload(options.input, options.url),
    loadPayload(options.anthropicInput, options.anthropicUrl),
    loadPayload(options.responsesInput, options.responsesUrl),
  ])
  const { responsesModels, anthropicModels, openaiModels, totalUnique } = partitionLanguageModels(
    openaiPayload,
    anthropicPayload,
    responsesPayload,
  )
  if (anthropicModels.length === 0) throw new Error('ZenMux Anthropic /models returned no text-output language models')
  if (openaiModels.length === 0) throw new Error('ZenMux /models returned no OpenAI Chat models')
  if (responsesModels.length === 0) throw new Error('ZenMux returned no Responses models')
  const patch = await readFile(patchPath, 'utf8')
  const withResponses = replaceGeneratedCatalog(
    patch,
    renderCatalog(responsesModels),
    RESPONSES_START_MARKER,
    RESPONSES_END_MARKER,
  )
  const withAnthropic = replaceGeneratedCatalog(
    withResponses,
    renderCatalog(anthropicModels),
    ANTHROPIC_START_MARKER,
    ANTHROPIC_END_MARKER,
  )
  const next = replaceGeneratedCatalog(
    withAnthropic,
    renderCatalog(openaiModels),
    OPENAI_START_MARKER,
    OPENAI_END_MARKER,
  )
  if (options.check) {
    if (next !== patch) {
      throw new Error(`Bundled ZenMux model catalogs are stale; run pnpm sync:models (${totalUnique} unique text models found)`)
    }
  } else if (next !== patch) {
    // All catalogs must be fully written before replacing the release snapshot.
    const temporary = `${patchPath}.${process.pid}.tmp`
    try {
      await writeFile(temporary, next)
      await rename(temporary, patchPath)
    } finally {
      await rm(temporary, { force: true })
    }
  }
  console.log(`ZenMux catalogs: ${responsesModels.length} Responses, ${anthropicModels.length} Anthropic, ${openaiModels.length} OpenAI Chat (${totalUnique} unique text models)`)
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main()
}
