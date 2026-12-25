# DSH Web OAuth flow

## Background

The host command returns a ZenMux authorization URL, but DSH Web may not surface the corresponding command row. Users therefore see no response even though OAuth discovery succeeded.

## Goals

- Load a browser half from the same DSH plugin package.
- Open a successful `/zenmux login` authorization URL in a separate browser tab.
- Render a ZenMux-specific command card with a manual link when automatic popup handling is blocked.
- Refresh a waiting login card to the connected state without writing status probes into the conversation log.
- Support protocol selection through the [DSH model catalog](2026-08-17-dsh-model-catalog-search-sdd.md).
- Support deployment OAuth/API environment overrides without embedding a proxy or test endpoint.

## Non-goals

- Change token persistence or proxy selection.
- Add a separate Web application or modify DSH's built-in packages.

## Affected files and contracts

- `src/client.ts`: DSH Web client plugin, safe URL extraction, popup, and command-row contribution.
- `tsdown.config.ts`: emits the DSH client-module wrapper at `lib/client.js`.
- `package.json`: declares the `./client` export and `dsh.client` dependency graph.
- `tests/client.spec.ts`: validates URL boundaries and popup arguments.
- `cordis.patch.yml`: names the plugin `zenmux` and supplies DeepSeek V4 Pro and V4 Flash through DSH's existing Anthropic Messages pi-ai adapter.
- `src/shared.ts`: browser auto-open and trusted-origin result markers shared by host/client halves.
- `src/index.ts`: optional DSH Web status route backed by the controller's in-memory OAuth state.

The host command includes its validated OAuth origin beside the authorization URL. The client observes the local `command/executed` acknowledgment and accepts only a successful HTTPS URL (or loopback HTTP development URL) whose origin exactly matches that marker. `ZENMUX_OAUTH_NO_BROWSER=1` adds an exact marker that suppresses auto-open while retaining the manual link.

## Control flow

1. DSH Web loads `@zenmux/dsh-plugins/client` through its client-module graph.
2. The user submits `/zenmux login`; the existing host plugin performs discovery and creates the loopback listener.
3. The Web client receives the successful command result and opens its validated authorization URL with `noopener,noreferrer`.
4. The durable command node uses the ZenMux card. Its link remains available when an automatic popup is blocked.
5. While a login card is waiting, it polls the same-origin `GET /zenmux/oauth/status` route once per second. The route is registered only when DSH's optional Web server service exists and returns no credentials.
6. After storing the tokens, the loopback callback embeds `/platform/oauth-completed` at the validated `oauthOrigin` (default `https://zenmux.ai`). The iframe URL carries only `clientId`. Its origin is the sole CSP `frame-src` and the callback suppresses the referrer.
7. Once the route reports a stored OAuth session, the card changes to `已连接`, shows the expiry detail, hides the login link, and stops polling. Replayed historical login cards follow the same path after a page reload.

## Edge cases

- Failed commands, non-ZenMux URLs, and other `/zenmux` subcommands never open a window.
- A URL whose origin differs from the host-emitted OAuth origin never opens.
- Replayed session logs render the link but do not trigger a new popup because `command/executed` is local-only.
- Status refreshes use the read-only Web route instead of `/zenmux status`, so they create no command lifecycle records. A missing Web route or transient request failure leaves the manual login state intact and retries for at most five minutes.
- Headless profiles do not provide `webServer`; optional Cordis injection therefore leaves their existing command-only behavior unchanged.
- Client-plugin unload removes both the listener and slot registration through Cordis lifecycle ownership.

## Terminal and browser domains

`src/network-settings.tsx` registers the ZenMux entry in Settings and the plugin manager. A single revision-checked form mutation saves the four network fields described in [network configuration](2026-08-14-optional-proxy-configuration-sdd.md). Existing profiles default to production. The confirmation for a third-party destination is bound to its normalized authority.

`src/index.ts` still validates discovery metadata against the canonical issuer and stores the original endpoints. Only outbound host calls use the selected API domain. In the default deployment the authorization URL, trusted browser marker, completion iframe and its CSP remain on `zenmux.ai`. The loopback redirect URI, existing credential references and token format stay unchanged.

## Validation and rollout

`tests/zenmux-oauth.spec.ts` checks the callback iframe and CSP for the default origin and a custom origin with a non-default port. Deployments overriding `oauthOrigin` must serve the completion page there. The callback URI and token exchange stay unchanged.

Test alternate discovery with production metadata, foreign issuer and endpoint rejection, exchange, refresh, revocation, all three model groups and inference protocols, and requests outside ZenMux. Check that the global and plugin settings pages share the same value after reloading and that switching off restores the production transport. Existing profiles without this field default to disabled.

Run unit, loader-composition, package, and browser tests locally. Install the packed artifact into a local DSH Web profile, restart DSH, confirm the client bundle appears in `window.__DSH_BOOT__`, execute `/zenmux login`, and verify a ZenMux authorization tab plus the manual-link fallback before committing or publishing.

## Compatibility and open questions

Plugin 0.3.0 targets DSH `^0.3.0-rc.4`. Earlier 0.2.x installations should pin plugin 0.2.2. The host checks `engines.dsh` before loading. The old invariant service and companion export were retired upstream. Web uses the host's React 19, session controller, chat, renderer and commands modules, and registers only the ZenMux command card. Headless installations retain the command without a browser component.

The status route uses DSH's default peer authentication. Tests cover both a server without an authorizer and an authorized request. `tests/command-agent.ts` mounts in-memory session data with the split session store and projection services so Loader and OAuth tests dispatch commands with the 0.3 attachments argument.

The three provider rows use the same OAuth mirror. Custom `accessTokenRef` values must also be configured as each row's `apiKeyEnv`. No credential migration is required.
