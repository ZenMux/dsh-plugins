import type { Context } from '@deepseek-ai/cordis';
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client';
import { type NetworkOptions } from './network-options.js';
declare const messages: {
    en: {
        title: string;
        domain: string;
        domainHelp: string;
        invalidDomain: string;
        warning: string;
        trust: string;
        proxy: string;
        inherit: string;
        direct: string;
        manual: string;
        proxyUrl: string;
        proxyHelp: string;
        invalidProxy: string;
        systemCa: string;
        caHelp: string;
        reset: string;
        save: string;
        unsaved: string;
        loading: string;
        unavailable: string;
        readOnly: string;
        saving: string;
        saved: string;
        failed: string;
        conflict: string;
        reload: string;
    };
    zh: {
        title: string;
        domain: string;
        domainHelp: string;
        invalidDomain: string;
        warning: string;
        trust: string;
        proxy: string;
        inherit: string;
        direct: string;
        manual: string;
        proxyUrl: string;
        proxyHelp: string;
        invalidProxy: string;
        systemCa: string;
        caHelp: string;
        reset: string;
        save: string;
        unsaved: string;
        loading: string;
        unavailable: string;
        readOnly: string;
        saving: string;
        saved: string;
        failed: string;
        conflict: string;
        reload: string;
    };
};
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
    interface LocaleNamespaceMap {
        'zenmux.network': keyof typeof messages.en;
    }
}
export interface NetworkSettingsFace {
    hooks: {
        network: ConfigForm<NetworkOptions>;
    };
    save(options: NetworkOptions, revision: number | undefined, trustedDomain?: string): Promise<boolean>;
}
/** DSH also projects this section onto the plugin's own configuration page. */
export declare function registerNetworkSettings(ctx: Context): void;
export {};
//# sourceMappingURL=network-settings.d.ts.map