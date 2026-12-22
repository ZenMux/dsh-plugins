import type { Volatile } from '@deepseek-ai/cordis';
import { type NetworkOptions } from './network-options.js';
export type NetworkConfig = {
    readonly [K in keyof NetworkOptions]: Volatile<NetworkOptions[K]>;
};
/** Network choices belong to one ZenMux instance. The DSH global dispatcher and trust store stay untouched. */
export declare class TerminalNetwork {
    private readonly config;
    private pool;
    private poolKey;
    private certificates;
    constructor(config: NetworkConfig);
    get inherit(): boolean;
    get ca(): string[] | undefined;
    /** Change only the authority of standard host requests. Never rewrite a browser URL or custom gateway. */
    destination(input: string): URL | undefined;
    /** Use the current transport for each new request and let older streams finish on their own pool. */
    private dispatcher;
    fetch(send: typeof fetch, input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
    close(): void;
}
//# sourceMappingURL=terminal-url.d.ts.map