# DSH ZenMux model catalog and search

## Problem and scope

The previous catalog assigned every shared ID to Messages. A search for GPT-6.3 Astra could only find the Messages route, even when the user wanted native Responses. Long tool sessions have shown substantially different cache usage on the two paths. Let users select the protocol explicitly while preserving saved provider and model IDs. No change to OAuth scopes, server conversion, billing or stored conversations is required.

## Registration and selection

DSH keys each choice by provider and model ID. The bundle registers these pi-ai rows in order, all using `ZENMUX_OAUTH_ACCESS_TOKEN`.

| Settings row | Provider ID | Selector label | API |
| --- | --- | --- | --- |
| zenmux-responses | zenmux-responses | ZenMux · Responses | openai-responses |
| zenmux-anthropic | zenmux | ZenMux · Anthropic | anthropic-messages |
| zenmux-openai | zenmux-models | ZenMux · OpenAI Chat | openai-completions |

The Responses and Chat rows share `ZENMUX_API_BASE_URL` (default `https://zenmux.ai/api/v1`). Messages retains its Anthropic base URL and thinking budgets. Responses uses short cache retention. DSH/pi-ai supplies the per-session cache key. `src/session-header.ts` includes all three provider IDs and `src/terminal-url.ts` routes `/api/v1/responses` through the same profile domain and proxy as Chat.

## Generation and runtime

1. `scripts/sync-zenmux-models.mjs` and the [runtime refresh](2026-08-27-dsh-zenmux-runtime-model-refresh-sdd.md) share the parser in `src/model-refresh.ts`. The generator uses Node's native TypeScript support.
2. Preserve listing order, deduplicate within each group and select text outputs with compatible inputs. Skip audio-only transcription. Keep shared IDs in both the OpenAI and Anthropic lists.
3. The OpenAI listing omits supported protocols. Intersect its IDs with the public `/api/frontend/model/listByFilter?supported_protocol=responses` directory by slug and exact `responses` membership in `suitable_api`. Use OpenAI metadata for matched models. A directory entry alone never grants visibility.
4. Prepack validates all groups before replacing the three marked blocks in `cordis.patch.yml` via one rename. Per-protocol counts overlap. The unique count uses distinct model IDs.
5. DSH's native selector owns search. Existing sessions retain their current protocol until the user selects a different row. The plugin does not replace the selector or force migration of saved sessions.

## Edge cases and validation

Malformed payloads, empty groups or missing markers stop packaging. A failed runtime refresh retains the previous lists. Use `--input`, `--anthropic-input` and `--responses-input` together for an offline generator check. Run `pnpm check:models` against live catalogs and `pnpm test` for mapping, search, registration, network and refresh coverage. In an isolated profile, resolve each bundled model, search a shared ID, and inspect the three outgoing requests with a mock transport. Verify the Responses cache key, request path, OAuth header and session ID.

## Rollout and open questions

Install the updated bundle on DSH 0.3. Older releases lack the Responses row. Users can explicitly select Responses for Astra. Cache hit rates still depend on upstream behavior. This change does not establish the cause of low cache reads on the Messages conversion path.
