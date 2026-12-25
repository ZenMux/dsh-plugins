import { getCACertificates } from 'node:tls';
import { Agent, Dispatcher1Wrapper, EnvHttpProxyAgent, ProxyAgent } from 'undici';
import { DEFAULT_API_DOMAIN, normalizeApiDomain, normalizeProxyUrl } from './network-options.js';
const TERMINAL_PATHS = new Set([
    '/.well-known/oauth-authorization-server',
    '/oauth/token',
    '/oauth/revoke',
    '/api/v1/models',
    '/api/anthropic/v1/models',
    '/api/v1/responses',
    '/api/v1/chat/completions',
    '/api/anthropic/v1/messages',
]);
/** Network choices belong to one ZenMux instance. The DSH global dispatcher and trust store stay untouched. */
export class TerminalNetwork {
    config;
    pool;
    poolKey = '';
    certificates;
    constructor(config) {
        this.config = config;
    }
    get inherit() {
        return this.config.proxyMode.get() === 'inherit';
    }
    get ca() {
        if (!this.config.useSystemCa.get())
            return undefined;
        this.certificates ??= [...new Set([...getCACertificates('default'), ...getCACertificates('system')])];
        return this.certificates;
    }
    /** Change only the authority of standard host requests. Never rewrite a browser URL or custom gateway. */
    destination(input) {
        const value = this.config.apiDomain.get();
        if (value === DEFAULT_API_DOMAIN)
            return undefined;
        const url = URL.parse(input);
        if (url?.origin !== 'https://zenmux.ai' || url.username || url.password || !TERMINAL_PATHS.has(url.pathname))
            return undefined;
        const domain = normalizeApiDomain(value);
        if (!domain)
            throw new Error('ZenMux API domain must be a valid HTTPS host.');
        url.host = domain;
        return url;
    }
    /** Use the current transport for each new request and let older streams finish on their own pool. */
    dispatcher() {
        const mode = this.config.proxyMode.get();
        const proxy = mode === 'manual' ? normalizeProxyUrl(this.config.manualProxyUrl.get()) : undefined;
        if (mode === 'manual' && !proxy)
            throw new Error('Invalid ZenMux proxy address.');
        const ca = this.ca;
        const key = JSON.stringify([mode, proxy, !!ca]);
        if (key === this.poolKey)
            return this.pool;
        this.close();
        const tls = ca ? { ca } : {};
        // Node 24's native fetch expects the older dispatcher handler interface.
        if (proxy) {
            const uri = proxy.replace(/^socks5h:/, 'socks5:');
            this.pool = new Dispatcher1Wrapper(new ProxyAgent({
                uri,
                requestTls: tls,
                ...uri.startsWith('https:') && { proxyTls: tls },
            }));
        }
        else if (mode === 'direct') {
            this.pool = new Dispatcher1Wrapper(new Agent({ connect: tls }));
        }
        else if (ca) {
            this.pool = new Dispatcher1Wrapper(new EnvHttpProxyAgent({ connect: tls, requestTls: tls, proxyTls: tls }));
        }
        this.poolKey = key;
        return this.pool;
    }
    fetch(send, input, init) {
        const target = this.destination(input instanceof Request ? input.url : String(input));
        const dispatcher = this.dispatcher();
        if (!target && !dispatcher)
            return send(input, init);
        let request = input;
        if (target)
            request = input instanceof Request ? new Request(target, input) : target.href;
        const options = { ...init, ...dispatcher && { dispatcher }, ...target && { redirect: 'error' } };
        return send(request, options);
    }
    close() {
        void this.pool?.close().catch(() => { });
        this.pool = undefined;
        this.poolKey = '';
    }
}
//# sourceMappingURL=terminal-url.js.map