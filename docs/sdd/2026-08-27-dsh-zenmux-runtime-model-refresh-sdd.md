# DSH ZenMux Runtime Model Refresh

## Background / Problem

The plugin's bundled catalog is a release snapshot, so newly published ZenMux models are absent until a plugin release. DSH's generic discovery reads only OpenAI-compatible routes and cannot refresh the Anthropic route.

## Goals

- Add `/zenmux models refresh` to fetch both ZenMux model listings with the current OAuth token.
- Persist both model arrays through DSH settings with live updates.
- Keep the existing configuration when either listing fails or returns no usable models.

## Non-goals

- Direct mutation of the active pi-ai adapter.
- Changing OAuth scopes or exposing credentials in command output.
- Refreshing arbitrary non-ZenMux providers.

## Affected files

- `src/model-refresh.ts`: validates and partitions OpenAI and Anthropic listing payloads.
- `src/index.ts`: authenticated refresh command, optional Cordis `settings` injection, and persistence.

## Control flow and API

The plugin attaches the settings service through `ctx.inject(['settings'], ...)` and retains only the injected service reference. The command refreshes the OAuth token, requests `/api/v1/models` and `/api/anthropic/v1/models`, filters text-output entries, removes duplicate Anthropic IDs from the OpenAI group, and verifies that both groups are nonempty. OAuth metadata and token responses retain the 64 KiB limit, while model-list responses use an independent 4 MiB limit. The command reports both counts.

In DSH 0.3, writing the shared `llm-pi-ai` dictionary validates raw `!!js` URL expressions as objects and can fail even when the edit only changes models. A user override can also replace the entire dictionary. `cordis.patch.yml` now inserts a dedicated provider row for each route. Settings updates `models` on `zenmux-anthropic` (provider `zenmux`) and then `zenmux-openai` (provider `zenmux-models`). The profile editor preserves the URL expressions and applies both updates live. No shared provider dictionary is written.

## Edge cases and validation

Malformed responses, HTTP failures, missing authentication, empty groups, unavailable settings, and model listings over 4 MiB fail without writing. Tests also verify that an absent optional settings service returns the plugin error rather than triggering Cordis's `cannot get property without inject` guard, and that valid catalogs larger than the OAuth-only 64 KiB limit succeed.

Each row write is independent. If the second write fails, the first remains applied and the command reports the partial update and retry action. Validate with a packed Web profile containing an unrelated provider. After refresh, check both model counts, the existing provider and the dynamic URLs in `cordis.patch.yml`.

## Rollout / compatibility

Existing static catalogs remain the fallback. Rows declared by the new bundle take precedence over older ZenMux dictionary entries. Review customized providers in Settings after upgrading. Existing credential references and provider IDs remain valid. No automatic migration of manual overrides is performed.
