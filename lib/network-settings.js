import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useId, useState } from 'react';
import { DEFAULT_API_DOMAIN, normalizeApiDomain, normalizeProxyUrl } from './network-options.js';
const locale = 'zenmux.network';
const defaults = {
    apiDomain: DEFAULT_API_DOMAIN,
    proxyMode: 'inherit',
    manualProxyUrl: '',
    useSystemCa: false,
};
const messages = {
    en: {
        title: 'ZenMux network',
        domain: 'API domain',
        domainHelp: 'DSH uses this domain for OAuth, model lists and inference. Browser sign-in and the completion page stay on zenmux.ai.',
        invalidDomain: 'Enter a domain such as zenmux.dev or an HTTPS address without a path.',
        warning: '{domain} will receive your OAuth authorization codes, refresh tokens and inference content.',
        trust: 'I trust this domain and agree to send it this data.',
        proxy: 'Proxy',
        inherit: 'Use DSH settings',
        direct: 'Direct',
        manual: 'Manual',
        proxyUrl: 'Proxy URL',
        proxyHelp: 'Use HTTP, HTTPS, SOCKS5 or SOCKS5H without a username or password.',
        invalidProxy: 'Enter a valid proxy URL without credentials.',
        systemCa: 'Trust system CA certificates',
        caHelp: 'Applies only to ZenMux requests. TLS certificate verification stays enabled.',
        reset: 'Restore defaults',
        save: 'Save',
        unsaved: 'Unsaved changes',
        loading: 'Loading settings…',
        unavailable: 'Network settings are unavailable.',
        readOnly: 'These settings are read-only.',
        saving: 'Saving…',
        saved: 'Saved. Applies to new requests.',
        failed: 'Could not save changes. Try again.',
        conflict: 'Settings changed elsewhere. Reload the latest settings before editing.',
        reload: 'Reload',
    },
    zh: {
        title: 'ZenMux 网络设置',
        domain: 'API 域名',
        domainHelp: 'DSH 通过此域名进行 OAuth 通信、获取模型列表和调用模型。浏览器授权和登录完成页始终使用 zenmux.ai。',
        invalidDomain: '请输入域名（如 zenmux.dev）或不含路径的 HTTPS 地址。',
        warning: '{domain} 将收到你的 OAuth 授权码、刷新令牌和推理内容。',
        trust: '我信任此域名，并同意向其发送上述数据。',
        proxy: '代理',
        inherit: '跟随 DSH',
        direct: '直连',
        manual: '手动',
        proxyUrl: '代理地址',
        proxyHelp: '支持 HTTP、HTTPS、SOCKS5 和 SOCKS5H，请勿填写用户名或密码。',
        invalidProxy: '请输入有效的代理地址，地址中不能包含用户名或密码。',
        systemCa: '信任系统 CA 证书',
        caHelp: '仅对 ZenMux 请求生效，仍会校验 TLS 证书。',
        reset: '恢复默认',
        save: '保存',
        unsaved: '更改尚未保存',
        loading: '正在加载设置…',
        unavailable: '网络设置暂不可用。',
        readOnly: '当前设置为只读。',
        saving: '正在保存…',
        saved: '已保存，对新请求立即生效。',
        failed: '保存失败，请重试。',
        conflict: '设置已在其他位置更改，请重新加载后再编辑。',
        reload: '重新加载',
    },
};
function validate(options, current, trustedDomain) {
    const apiDomain = normalizeApiDomain(options.apiDomain);
    const manualProxyUrl = options.proxyMode === 'manual' ? normalizeProxyUrl(options.manualProxyUrl) : '';
    const confirm = apiDomain !== undefined && apiDomain !== DEFAULT_API_DOMAIN && apiDomain !== 'zenmux.dev'
        && apiDomain !== normalizeApiDomain(current.apiDomain);
    const allowed = !confirm || trustedDomain === apiDomain;
    const changed = apiDomain !== current.apiDomain || options.proxyMode !== current.proxyMode
        || manualProxyUrl !== current.manualProxyUrl || options.useSystemCa !== current.useSystemCa;
    return { apiDomain, manualProxyUrl, confirm, allowed, changed };
}
const hint = { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, lineHeight: '18px', margin: 0 };
const field = { display: 'grid', gap: 6, minWidth: 0 };
const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' };
const input = {
    width: '100%', minWidth: 0, boxSizing: 'border-box', font: 'inherit', padding: '7px 10px', borderRadius: 8,
    border: '1px solid var(--dsw-alias-border-l4)', color: 'inherit', background: 'var(--dsw-alias-bg-layer-1)',
};
const button = {
    border: 0, borderRadius: 8, fontSize: 13, fontWeight: 500, padding: '7px 12px', cursor: 'pointer',
    background: 'transparent', color: 'inherit',
};
const errorColor = 'var(--dsw-alias-state-error-primary)';
/** Keep unsaved edits local and bind each write to the revision the user edited. */
function NetworkSettings({ useNetwork, save, t }) {
    const { status, writable, value = defaults, revision } = useNetwork(snapshot => snapshot);
    const [draft, setDraft] = useState();
    const [trustedDomain, setTrustedDomain] = useState();
    const [notice, setNotice] = useState();
    const id = useId();
    const options = draft?.options ?? value;
    const { apiDomain, manualProxyUrl, confirm, allowed, changed } = validate(options, value, trustedDomain);
    const conflict = draft !== undefined && draft.revision !== revision && notice !== 'saving';
    const disabled = status !== 'ready' || !writable || notice === 'saving';
    const canSave = !disabled && !conflict && changed && allowed && apiDomain !== undefined && manualProxyUrl !== undefined;
    const edit = (patch) => {
        if (patch.apiDomain !== undefined)
            setTrustedDomain(undefined);
        setDraft({ options: { ...options, ...patch }, revision });
        setNotice(undefined);
    };
    const submit = async () => {
        if (!canSave)
            return;
        setNotice('saving');
        const accepted = await save(options, revision, trustedDomain);
        if (accepted) {
            setDraft(undefined);
            setTrustedDomain(undefined);
        }
        setNotice(accepted ? 'saved' : 'failed');
    };
    let message = notice;
    if (status !== 'ready')
        message = status;
    else if (!writable)
        message = 'readOnly';
    else if (conflict)
        message = 'conflict';
    else if (message === undefined && changed)
        message = 'unsaved';
    const error = message === 'failed' || message === 'conflict';
    return _jsxs("form", { onSubmit: event => { event.preventDefault(); void submit(); }, style: {
            ...field, gap: 16, maxWidth: 720, color: 'var(--dsw-alias-label-primary)', fontSize: 14, lineHeight: '20px',
        }, children: [_jsx("h2", { style: { fontSize: 16, lineHeight: '24px', fontWeight: 500, margin: 0 }, children: t('title') }), _jsxs("fieldset", { disabled: disabled || conflict, style: {
                    ...field, gap: 18, padding: 16, margin: 0, background: 'var(--dsw-alias-settings-card-fill)',
                    border: '1px solid var(--dsw-alias-settings-card-stroke)', borderRadius: 'var(--dsw-radius-xl, 12px)',
                }, children: [_jsxs("div", { style: field, children: [_jsx("label", { htmlFor: id + '-domain', children: t('domain') }), _jsx("input", { id: id + '-domain', style: input, placeholder: DEFAULT_API_DOMAIN, spellCheck: false, autoComplete: "off", value: options.apiDomain, onChange: event => edit({ apiDomain: event.target.value }), "aria-invalid": apiDomain === undefined, "aria-describedby": id + '-domain-help' }), _jsx("p", { id: id + '-domain-help', style: hint, children: t('domainHelp') }), apiDomain === undefined && _jsx("p", { role: "alert", style: { ...hint, color: errorColor }, children: t('invalidDomain') }), confirm && _jsxs("div", { style: {
                                    ...field, padding: 12, borderRadius: 8, fontSize: 13, overflowWrap: 'anywhere',
                                    background: 'color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent)',
                                }, children: [_jsx("strong", { role: "alert", style: { fontWeight: 500 }, children: t('warning', { domain: apiDomain }) }), _jsxs("label", { style: { display: 'flex', gap: 8, alignItems: 'center' }, children: [_jsx("input", { type: "checkbox", checked: trustedDomain === apiDomain, onChange: event => setTrustedDomain(event.target.checked ? apiDomain : undefined) }), t('trust')] })] })] }), _jsxs("div", { style: field, children: [_jsxs("div", { style: row, children: [_jsx("span", { id: id + '-proxy', children: t('proxy') }), _jsx("div", { role: "group", "aria-labelledby": id + '-proxy', style: {
                                            display: 'flex', gap: 2, padding: 3, borderRadius: 10, background: 'var(--dsw-alias-interactive-bg-hover)',
                                        }, children: ['inherit', 'direct', 'manual'].map(mode => {
                                            const selected = options.proxyMode === mode;
                                            return _jsx("button", { type: "button", "aria-pressed": selected, onClick: () => edit({ proxyMode: mode }), style: { ...button, padding: '4px 10px', background: selected ? 'var(--dsw-alias-button-elevated-fill)' : 'transparent',
                                                    boxShadow: selected ? '0 1px 3px var(--dsw-alias-border-l3)' : 'none' }, children: t(mode) }, mode);
                                        }) })] }), options.proxyMode === 'manual' && _jsxs(_Fragment, { children: [_jsx("label", { htmlFor: id + '-url', children: t('proxyUrl') }), _jsx("input", { id: id + '-url', style: input, placeholder: "http://127.0.0.1:7890", spellCheck: false, autoComplete: "off", value: options.manualProxyUrl, onChange: event => edit({ manualProxyUrl: event.target.value }), "aria-invalid": manualProxyUrl === undefined, "aria-describedby": id + '-url-help' }), _jsx("p", { id: id + '-url-help', style: hint, children: t('proxyHelp') }), manualProxyUrl === undefined && options.manualProxyUrl !== '' &&
                                        _jsx("p", { role: "alert", style: { ...hint, color: errorColor }, children: t('invalidProxy') })] })] }), _jsxs("div", { style: { ...row, flexWrap: 'nowrap', borderTop: '1px solid var(--dsw-alias-border-l2)', paddingTop: 16 }, children: [_jsxs("div", { style: field, children: [_jsx("label", { htmlFor: id + '-ca', children: t('systemCa') }), _jsx("p", { id: id + '-ca-help', style: hint, children: t('caHelp') })] }), _jsx("button", { id: id + '-ca', type: "button", role: "switch", "aria-checked": options.useSystemCa, "aria-describedby": id + '-ca-help', onClick: () => edit({ useSystemCa: !options.useSystemCa }), style: {
                                    ...button, flex: '0 0 auto', width: 36, height: 20, borderRadius: 999, padding: 2,
                                    background: options.useSystemCa ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l3)',
                                }, children: _jsx("span", { style: {
                                        display: 'block', width: 16, height: 16, borderRadius: '50%', transition: 'transform 120ms ease',
                                        background: options.useSystemCa ? 'var(--dsw-alias-label-primary-foreground)' : 'var(--dsw-alias-switch-thumb)',
                                        transform: options.useSystemCa ? 'translateX(16px)' : 'none',
                                    } }) })] })] }), _jsxs("div", { style: row, children: [_jsx("div", { role: error ? 'alert' : 'status', style: { ...hint, color: error ? errorColor : hint.color }, children: message && t(message) }), _jsxs("div", { style: { ...row, gap: 8, marginLeft: 'auto' }, children: [conflict && _jsx("button", { type: "button", style: button, onClick: () => {
                                    setDraft(undefined);
                                    setTrustedDomain(undefined);
                                    setNotice(undefined);
                                }, children: t('reload') }), _jsx("button", { type: "button", disabled: disabled, onClick: () => edit(defaults), style: { ...button, border: '1px solid var(--dsw-alias-border-l3)' }, children: t('reset') }), _jsx("button", { type: "submit", disabled: !canSave, style: {
                                    ...button, background: 'var(--dsw-alias-button-primary-fill)', color: 'var(--dsw-alias-label-primary-foreground)',
                                    cursor: canSave ? 'pointer' : 'default', opacity: canSave ? 1 : 0.45,
                                }, children: t('save') })] })] })] });
}
/** DSH also projects this section onto the plugin's own configuration page. */
export function registerNetworkSettings(ctx) {
    ctx.effect(() => ctx.locale.register(locale, messages));
    const form = ctx.configForms.get('zenmux');
    ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'zenmux',
        label: 'ZenMux',
        order: 90,
        locale,
        inject: () => ({
            hooks: { network: form },
            save: async (options, revision, trustedDomain) => {
                const { apiDomain, manualProxyUrl, allowed } = validate(options, form.getSnapshot().value ?? defaults, trustedDomain);
                if (!allowed || apiDomain === undefined || manualProxyUrl === undefined)
                    return false;
                return form.mutate([
                    { op: 'set', path: ['apiDomain'], value: apiDomain },
                    { op: 'set', path: ['proxyMode'], value: options.proxyMode },
                    { op: 'set', path: ['manualProxyUrl'], value: manualProxyUrl },
                    { op: 'set', path: ['useSystemCa'], value: options.useSystemCa },
                ], revision).catch(() => false);
            },
        }),
    }, NetworkSettings));
}
//# sourceMappingURL=network-settings.js.map