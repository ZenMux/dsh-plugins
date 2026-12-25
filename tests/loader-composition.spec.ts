import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include, { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import type {} from '@deepseek-ai/dsh-commands'
import { CommandSessionData, registerCommandAgent } from './command-agent.js'

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

describe('ZenMux real composition', () => {
  it('registers three provider groups with unique IDs inside each group', async () => {
    const manifestPath = fileURLToPath(new URL('../package.json', import.meta.url))
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
      name?: string
      dsh?: { bundle?: { patch?: string } }
    }
    expect(manifest.name).toBe('@zenmux/dsh-plugins')
    expect(manifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
    const patch = await readFile(fileURLToPath(new URL('../cordis.patch.yml', import.meta.url)), 'utf8')
    expect(patch).toContain("name: '@zenmux/dsh-plugins'")
    expect(patch).not.toContain('id: llm-pi-ai')
    expect(patch.match(/name: '@deepseek-ai\/dsh-llm-pi-ai\/provider'/g)).toHaveLength(3)
    expect(patch).toContain('id: zenmux-responses')
    expect(patch).toContain('provider: zenmux-responses')
    expect(patch).toContain('displayName: ZenMux · Responses')
    expect(patch).toContain('api: openai-responses')
    expect(patch).toContain('id: zenmux-anthropic')
    expect(patch).toContain('id: zenmux-openai')
    expect(patch).toContain("apiKeyEnv: ZENMUX_OAUTH_ACCESS_TOKEN")
    expect(patch).toContain("'https://zenmux.ai/api/v1'")
    expect(patch).toContain('api: anthropic-messages')
    expect(patch).toContain('provider: zenmux-models')
    expect(patch).toContain('displayName: ZenMux · OpenAI Chat')
    expect(patch).toContain('api: openai-completions')
    const catalogIds = (provider: 'responses' | 'anthropic' | 'openai') => {
      const marker = `# zenmux-${provider}-model-catalog`
      const start = patch.indexOf(`${marker}:start`)
      const end = patch.indexOf(`${marker}:end`)
      expect(start).toBeGreaterThanOrEqual(0)
      expect(end).toBeGreaterThan(start)
      const models = parseEntryYaml(patch.slice(start, end))
      if (!Array.isArray(models) || !models.length) throw new Error(`Missing ${provider} catalog`)
      return models.map((model: unknown) => {
        if (!model || typeof model !== 'object' || !('id' in model) || typeof model.id !== 'string' || !model.id.trim()) {
          throw new Error(`Invalid ${provider} model id`)
        }
        return model.id
      })
    }
    const responses = catalogIds('responses')
    const anthropic = catalogIds('anthropic')
    const chat = catalogIds('openai')
    for (const group of [responses, anthropic, chat]) expect(new Set(group).size).toBe(group.length)
    expect(responses.every(id => chat.includes(id))).toBe(true)
    expect(responses.some(id => anthropic.includes(id))).toBe(true)
    expect(patch).toContain('cacheRetention: short')
    expect(patch).toContain('high: 10240')
    expect(patch).not.toContain('zenmux.dev')
    expect(patch).not.toContain('proxyUrl')
  })

  it('boots through Loader + Include and publishes the human command', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-zenmux-oauth-loader-'))
    const configPath = join(root, 'cordis.yml')
    // Resolve from the installed packages since the temporary config has no node_modules.
    const pluginName = (name: string) => `  name: ${JSON.stringify(import.meta.resolve(name))}`
    await writeFile(configPath, [
      '- id: session',
      pluginName('@deepseek-ai/dsh-session-store'),
      '- id: session-projection',
      pluginName('@deepseek-ai/dsh-session-projection'),
      '- id: agent',
      pluginName('@deepseek-ai/dsh-agent'),
      '- id: commands',
      pluginName('@deepseek-ai/dsh-commands'),
      '- id: credentials',
      pluginName('@deepseek-ai/dsh-credentials-local'),
      '  config:',
      `    path: ${JSON.stringify(join(root, '.credentials.yaml'))}`,
      '    watch: false',
      '- id: zenmux',
      pluginName('@zenmux/dsh-plugins'),
      '',
    ].join('\n'))

    const ctx = new Context()
    context = ctx
    ctx.baseUrl = pathToFileURL(root).href + '/'
    await ctx.plugin(CommandSessionData)
    await ctx.plugin(Loader)
    ctx.loader.builtins.include = Include
    await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
    await ctx.loader.await()

    const agent = await registerCommandAgent(ctx, 'zenmux-loader')
    expect(ctx.commands.list(agent)).toContainEqual({
      name: 'zenmux',
      description: 'sign in to ZenMux, refresh its model catalog, or view authentication status',
      input: { hint: '[login|status|logout|models refresh]' },
    })
  })
})
