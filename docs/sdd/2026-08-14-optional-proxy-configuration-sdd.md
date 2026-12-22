# ZenMux network configuration

## Problem and scope

Some Desktop users can reach the gateway only through a proxy or a different API hostname. DSH can use a host-wide proxy, but applying one to every tool and provider is unnecessary for a ZenMux-only route. Support per-profile changes without restarting, altering the system trust store or rewriting the browser login URL. There are no server API or credential schema changes.

## Settings and routing

- `src/network-options.ts` validates the API domain and proxy. `src/network-settings.tsx` saves `apiDomain` (default `zenmux.ai`), `proxyMode` (default `inherit`), `manualProxyUrl` (default empty) and `useSystemCa` (default false) together through DSH config forms. The UI rejects URLs containing credentials and requires confirmation for a new non-official API domain.
- `src/index.ts` exposes live fields. Browser authorization and metadata validation keep the configured issuer. `src/terminal-url.ts` replaces only the authority for standard production discovery, token, revoke, model list and inference paths. A custom gateway origin stays intact. Redirects are rejected when changing the authority.
- Inherit keeps DSH transport defaults and the legacy host-side `proxyUrl` or HTTPS proxy environment configuration. Direct and manual use private Undici dispatchers. Manual supports HTTP, HTTPS and remote-DNS SOCKS5, with SOCKS5H normalized to SOCKS5. No retry on a different transport is attempted. The optional CA setting combines the process defaults with OS certificates for the plugin only. Node 24's fetch uses the legacy dispatcher handler interface, so the Undici 8 dispatcher is wrapped for compatibility.
- `src/session-header.ts` applies the same transport only inside ZenMux inference streams, including calls without a session ID. Existing session headers and request bodies survive the route change. The dispatcher is replaced on demand after a proxy or CA change, and closed on disposal.

## Validation and rollout

Test direct and manual modes, proxy rejection, domain validation and a failed settings write. Verify that sibling providers keep their transport. Test a fresh profile and a reload of a saved profile, then check OAuth discovery and the browser URL separately. Use synthetic credentials for exchange and inference. Existing installations require no migration. Reset the form and save to restore defaults.

## Open questions

Proxy passwords remain outside the settings UI. The existing host environment remains available for deployments that require authenticated proxies.
