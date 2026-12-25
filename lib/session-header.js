import { AsyncLocalStorage } from 'node:async_hooks';
export const ZENMUX_SESSION_HEADER = 'x-zenmux-session-id';
const ZENMUX_PROVIDERS = new Set(['zenmux', 'zenmux-models', 'zenmux-responses']);
async function* streamWithSession(storage, scope, next) {
    const iterator = storage.run(scope, () => next()[Symbol.asyncIterator]());
    let exhausted = false;
    try {
        while (true) {
            const result = await storage.run(scope, () => iterator.next());
            if (result.done) {
                exhausted = true;
                return;
            }
            yield result.value;
        }
    }
    finally {
        if (!exhausted)
            await storage.run(scope, async () => iterator.return?.());
    }
}
function mergedHeaders(input, init, sessionId) {
    const headers = new Headers(input instanceof Request ? input.headers : undefined);
    if (init?.headers !== undefined) {
        new Headers(init.headers).forEach((value, name) => headers.set(name, value));
    }
    headers.set(ZENMUX_SESSION_HEADER, sessionId);
    return headers;
}
/**
 * Add the current DSH session id to ZenMux inference requests.
 *
 * The LLM middleware scopes one session id through AsyncLocalStorage. The fetch
 * wrapper only acts inside that scope, so OAuth, catalog refreshes, other
 * providers, and concurrent sessions retain their own headers.
 */
export function installZenMuxSessionHeader(ctx, network) {
    const storage = new AsyncLocalStorage();
    const originalFetch = globalThis.fetch;
    const wrappedFetch = (input, init) => {
        const scope = storage.getStore();
        if (!scope)
            return originalFetch(input, init);
        const options = scope.sessionId === undefined
            ? init
            : { ...init, headers: mergedHeaders(input, init, scope.sessionId) };
        return network ? network.fetch(originalFetch, input, options) : originalFetch(input, options);
    };
    globalThis.fetch = wrappedFetch;
    const removeListener = ctx.on('llm/stream', (options, next) => {
        if (!ZENMUX_PROVIDERS.has(options.provider))
            return next();
        if (options.sessionId === undefined && !network)
            return next();
        const scope = options.sessionId === undefined ? {} : { sessionId: String(options.sessionId) };
        return streamWithSession(storage, scope, next);
    });
    return () => {
        removeListener();
        storage.disable();
        if (globalThis.fetch === wrappedFetch)
            globalThis.fetch = originalFetch;
    };
}
//# sourceMappingURL=session-header.js.map