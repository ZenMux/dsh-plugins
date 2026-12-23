# DSH ZenMux runtime model refresh

## Problem and scope

The plugin ships a text-model snapshot. Newly published models should become available to signed-in users without a plugin update or a manual command. Refresh must not delay OAuth completion, clear a working catalog after a failed request, or change unrelated providers, credentials or network settings.

## Flow and storage

- In `src/index.ts`, a successful interactive callback persists credentials, completes the browser response and schedules a background sync outside the token writer. An ordinary access-token renewal does not trigger another sync. The two listing requests use the existing authenticated ZenMux network configuration, timeout and 4 MiB response limit.
- `src/catalog-sync.ts` starts when both an OAuth session and DSH settings are present. A restored session waits until 24 hours after the last successful refresh. Missing, overdue or future timestamps cause one immediate check. An interactive login always refreshes. Only a successful pair advances `zenmux.lastModelRefreshAt`, a live profile field in epoch milliseconds. If that bookkeeping write fails, the new models remain active and the current process still keeps its schedule.
- Manual `/zenmux models refresh` shares the in-flight operation, including support for a separately configured access key. Concurrent calls share one result. A failed scheduled check retries the next day while running. A failed manual request leaves an earlier pending deadline intact. Logout, settings detachment and disposal invalidate outstanding work before it can publish to a different login. Timers are unreferenced and canceled on teardown.
- `src/model-refresh.ts` validates both payloads and selects text outputs. Anthropic takes shared IDs. Both groups must be nonempty. The dedicated DSH rows preserve the `zenmux` and `zenmux-models` provider IDs and their environment-based URLs. Only changed model arrays are written.

## Failure handling

A bad HTTP status, invalid JSON, malformed entry, timeout, missing provider or empty group prevents both writes. Settings supports one row per edit. Before changing anything, snapshot both rows with their revisions. Write `zenmux-anthropic` then `zenmux-openai` with revision checks. If the second edit fails, restore the old Anthropic models or remove its override if the old list was inherited. A conflicting newer edit or failed restoration is reported and never counted as success. This cannot provide a cross-file transaction in case of a process crash or a second storage failure.

## Validation and rollout

Run the clock, rollback, OAuth, loader and catalog tests. Install the packed artifact in a temporary Web profile, log in via a mock server, and verify hot updates, manual refresh, restart catch-up, logout and preservation of unrelated settings. Simulate a refused second edit using a DSH overlay. Test the [prepack synchronization](2026-08-17-dsh-model-catalog-search-sdd.md) with both valid and invalid listings. Existing profiles require no manual migration. Profiles without an OAuth login still use the packaged or previously saved lists. No open migration questions.
