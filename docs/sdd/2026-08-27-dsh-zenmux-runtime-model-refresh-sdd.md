# DSH ZenMux runtime model refresh

## Problem and scope

Keep all three searchable protocol groups current without delaying login or changing credentials, selected models or unrelated settings. Shared models must remain visible in each supported group after scheduled and manual refreshes.

## Flow and storage

- In `src/index.ts`, successful interactive login stores credentials and completes the browser response before scheduling the refresh outside the token writer. Access-token rotation alone does not trigger it.
- Fetch the two authenticated model lists using the configured API domain. Request the public Responses directory from `zenmux.ai` without authorization. API-only hosts may not serve this website endpoint. All three requests use the profile transport, timeout and 4 MiB per-response limit. The [catalog design](2026-08-17-dsh-model-catalog-search-sdd.md) describes the shared parser in `src/model-refresh.ts`.
- `src/catalog-sync.ts` waits for settings and a signed-in profile. Missing, overdue or future timestamps cause an immediate refresh. A saved Chat override disjoint from the Messages list with an inherited Responses row also triggers an early refresh on attachment. This repairs the older split even if the last sync was recent.
- Otherwise resume 24 hours after the last success. Manual `/zenmux models refresh` shares in-flight work, including profiles using a separately configured access key. A failed early manual check preserves the pending deadline. A failed scheduled check retries the next day. Logout, settings detachment and disposal cancel pending work.
- Only successful publication advances `zenmux.lastModelRefreshAt` in epoch milliseconds. A failed timestamp write leaves new models active and the running process on schedule.

## Failure handling

An invalid listing, missing provider or empty group prevents publication. Snapshot all three settings rows with their revisions and write only changed model arrays in Responses, Anthropic, OpenAI Chat order. On failure or cancellation, restore completed writes in reverse order. Remove an override to restore an inherited list. Check both revision and content before restoring so concurrent edits survive. Report restoration failures and continue restoring independent rows. A process crash or second storage failure can still leave a partial update.

## Validation and rollout

Run the catalog, clock, OAuth, network and loader tests. Verify upgrade from disjoint model lists, refusal of the third write, concurrent edits, logout during publication and retry scheduling. Check that public lookup requests carry no OAuth credential, including with a custom API host. Existing provider IDs, credential references and stored timestamp format are unchanged. Offline profiles retain their bundled or saved lists. No open migration questions.
