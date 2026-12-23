import type { partitionRefreshModels } from './model-refresh.js';
type Catalog = ReturnType<typeof partitionRefreshModels>;
interface ProviderSettings {
    readonly ns: string;
    readonly revision: number;
    readonly user?: unknown;
    readonly value: unknown;
}
export interface ModelSettings {
    describe(options: {
        redactSecrets: true;
    }): readonly ProviderSettings[];
    update(ns: string, patch: {
        models: readonly unknown[];
    } | {
        lastModelRefreshAt: number;
    }, revision?: number): Promise<void>;
    mutate(ns: string, ops: readonly {
        op: 'unset';
        path: readonly ['models'];
    }[], revision: number): Promise<void>;
}
/** One refresh per profile at a time. The model queue never holds the OAuth token writer. */
export declare class CatalogSync {
    private readonly load;
    private readonly warn;
    private settings;
    private timer;
    private dueAt;
    private generation;
    private running;
    constructor(load: () => Promise<Catalog>, warn: (message: string) => void);
    attach(settings: ModelSettings): () => void;
    /** New authorization always refreshes. Restored sessions resume the last successful 24-hour interval. */
    signedIn(lastModelRefreshAt?: number): void;
    signedOut(): void;
    private schedule;
    refresh(): Promise<string>;
    dispose(): Promise<void>;
}
export {};
//# sourceMappingURL=catalog-sync.d.ts.map