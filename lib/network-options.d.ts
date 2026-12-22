/** The only network fields exposed to the profile settings UI. */
export interface NetworkOptions {
    apiDomain: string;
    proxyMode: 'inherit' | 'direct' | 'manual';
    manualProxyUrl: string;
    useSystemCa: boolean;
}
export declare const DEFAULT_API_DOMAIN = "zenmux.ai";
/** Accept an HTTPS host and optional port. Paths, credentials and URL control characters are never valid. */
export declare function normalizeApiDomain(value: string): string | undefined;
/** Manual settings are visible in the local profile, so don't accept embedded proxy credentials. */
export declare function normalizeProxyUrl(value: string): string | undefined;
//# sourceMappingURL=network-options.d.ts.map