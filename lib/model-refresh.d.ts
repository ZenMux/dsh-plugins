export interface RefreshModel {
    readonly id: string;
    readonly name: string;
    readonly contextWindow?: number;
    readonly maxTokens?: number;
    readonly input: readonly string[];
    readonly reasoningEfforts?: Readonly<Record<string, string | null>>;
}
export declare function modelsFromPayload(payload: unknown): RefreshModel[];
export declare const RESPONSES_CATALOG_URL = "https://zenmux.ai/api/frontend/model/listByFilter?supported_protocol=responses";
export declare function partitionRefreshModels(openaiPayload: unknown, anthropicPayload: unknown, responsesPayload: unknown): {
    responsesModels: RefreshModel[];
    anthropicModels: RefreshModel[];
    openaiModels: RefreshModel[];
};
//# sourceMappingURL=model-refresh.d.ts.map