window.__ModuleLoader__.load({ id: "@zenmux/dsh-plugins", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
//#region rolldown:runtime
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
	if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
		key = keys[i];
		if (!__hasOwnProp.call(to, key) && key !== except) __defProp(to, key, {
			get: ((k) => from[k]).bind(null, key),
			enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
		});
	}
	return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", {
	value: mod,
	enumerable: true
}) : target, mod));

//#endregion
let react = require("react");
react = __toESM(react);
let react_jsx_runtime = require("react/jsx-runtime");
react_jsx_runtime = __toESM(react_jsx_runtime);

//#region src/network-options.ts
const DEFAULT_API_DOMAIN = "zenmux.ai";
/** Accept an HTTPS host and optional port. Paths, credentials and URL control characters are never valid. */
function normalizeApiDomain(value) {
	const authority = value.trim().replace(/^https:\/\//i, "").replace(/\/$/, "");
	if (!/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(authority)) return void 0;
	const url = URL.parse(`https://${authority}`);
	if (!url || url.port === "0" || url.hostname.length > 253) return void 0;
	const labels = url.hostname.split(".");
	if (labels.length < 2 || labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return;
	return url.host;
}
/** Manual settings are visible in the local profile, so don't accept embedded proxy credentials. */
function normalizeProxyUrl(value) {
	const text = value.trim();
	if (!/^(?:https?|socks5h?):\/\/(?:[\w.-]+|\[[\da-f:]+\])(?::\d{1,5})?\/?$/i.test(text)) return void 0;
	const url = URL.parse(text);
	if (!url || !url.hostname || url.port === "0") return void 0;
	if (url.protocol.startsWith("socks") && !url.port) return void 0;
	return `${url.protocol}//${url.host}`;
}

//#endregion
//#region src/network-settings.tsx
const locale = "zenmux.network";
const defaults = {
	apiDomain: DEFAULT_API_DOMAIN,
	proxyMode: "inherit",
	manualProxyUrl: "",
	useSystemCa: false
};
const messages = {
	en: {
		title: "ZenMux network",
		domain: "API domain",
		domainHelp: "DSH uses this domain for OAuth, model lists and inference. Browser sign-in and the completion page stay on zenmux.ai.",
		invalidDomain: "Enter a domain such as zenmux.dev or an HTTPS address without a path.",
		warning: "{domain} will receive your OAuth authorization codes, refresh tokens and inference content.",
		trust: "I trust this domain and agree to send it this data.",
		proxy: "Proxy",
		inherit: "Use DSH settings",
		direct: "Direct",
		manual: "Manual",
		proxyUrl: "Proxy URL",
		proxyHelp: "Use HTTP, HTTPS, SOCKS5 or SOCKS5H without a username or password.",
		invalidProxy: "Enter a valid proxy URL without credentials.",
		systemCa: "Trust system CA certificates",
		caHelp: "Applies only to ZenMux requests. TLS certificate verification stays enabled.",
		reset: "Restore defaults",
		save: "Save",
		unsaved: "Unsaved changes",
		loading: "Loading settings…",
		unavailable: "Network settings are unavailable.",
		readOnly: "These settings are read-only.",
		saving: "Saving…",
		saved: "Saved. Applies to new requests.",
		failed: "Could not save changes. Try again.",
		conflict: "Settings changed elsewhere. Reload the latest settings before editing.",
		reload: "Reload"
	},
	zh: {
		title: "ZenMux 网络设置",
		domain: "API 域名",
		domainHelp: "DSH 通过此域名进行 OAuth 通信、获取模型列表和调用模型。浏览器授权和登录完成页始终使用 zenmux.ai。",
		invalidDomain: "请输入域名（如 zenmux.dev）或不含路径的 HTTPS 地址。",
		warning: "{domain} 将收到你的 OAuth 授权码、刷新令牌和推理内容。",
		trust: "我信任此域名，并同意向其发送上述数据。",
		proxy: "代理",
		inherit: "跟随 DSH",
		direct: "直连",
		manual: "手动",
		proxyUrl: "代理地址",
		proxyHelp: "支持 HTTP、HTTPS、SOCKS5 和 SOCKS5H，请勿填写用户名或密码。",
		invalidProxy: "请输入有效的代理地址，地址中不能包含用户名或密码。",
		systemCa: "信任系统 CA 证书",
		caHelp: "仅对 ZenMux 请求生效，仍会校验 TLS 证书。",
		reset: "恢复默认",
		save: "保存",
		unsaved: "更改尚未保存",
		loading: "正在加载设置…",
		unavailable: "网络设置暂不可用。",
		readOnly: "当前设置为只读。",
		saving: "正在保存…",
		saved: "已保存，对新请求立即生效。",
		failed: "保存失败，请重试。",
		conflict: "设置已在其他位置更改，请重新加载后再编辑。",
		reload: "重新加载"
	}
};
function validate(options, current, trustedDomain) {
	const apiDomain = normalizeApiDomain(options.apiDomain);
	const manualProxyUrl = options.proxyMode === "manual" ? normalizeProxyUrl(options.manualProxyUrl) : "";
	const confirm = apiDomain !== void 0 && apiDomain !== DEFAULT_API_DOMAIN && apiDomain !== "zenmux.dev" && apiDomain !== normalizeApiDomain(current.apiDomain);
	return {
		apiDomain,
		manualProxyUrl,
		confirm,
		allowed: !confirm || trustedDomain === apiDomain,
		changed: apiDomain !== current.apiDomain || options.proxyMode !== current.proxyMode || manualProxyUrl !== current.manualProxyUrl || options.useSystemCa !== current.useSystemCa
	};
}
const hint = {
	color: "var(--dsw-alias-label-secondary)",
	fontSize: 12,
	lineHeight: "18px",
	margin: 0
};
const field = {
	display: "grid",
	gap: 6,
	minWidth: 0
};
const row = {
	display: "flex",
	alignItems: "center",
	justifyContent: "space-between",
	gap: 12,
	flexWrap: "wrap"
};
const input = {
	width: "100%",
	minWidth: 0,
	boxSizing: "border-box",
	font: "inherit",
	padding: "7px 10px",
	borderRadius: 8,
	border: "1px solid var(--dsw-alias-border-l4)",
	color: "inherit",
	background: "var(--dsw-alias-bg-layer-1)"
};
const button = {
	border: 0,
	borderRadius: 8,
	fontSize: 13,
	fontWeight: 500,
	padding: "7px 12px",
	cursor: "pointer",
	background: "transparent",
	color: "inherit"
};
const errorColor = "var(--dsw-alias-state-error-primary)";
/** Keep unsaved edits local and bind each write to the revision the user edited. */
function NetworkSettings({ useNetwork, save, t }) {
	const { status, writable, value = defaults, revision } = useNetwork((snapshot) => snapshot);
	const [draft, setDraft] = (0, react.useState)();
	const [trustedDomain, setTrustedDomain] = (0, react.useState)();
	const [notice, setNotice] = (0, react.useState)();
	const id = (0, react.useId)();
	const options = draft?.options ?? value;
	const { apiDomain, manualProxyUrl, confirm, allowed, changed } = validate(options, value, trustedDomain);
	const conflict = draft !== void 0 && draft.revision !== revision && notice !== "saving";
	const disabled = status !== "ready" || !writable || notice === "saving";
	const canSave = !disabled && !conflict && changed && allowed && apiDomain !== void 0 && manualProxyUrl !== void 0;
	const edit = (patch) => {
		if (patch.apiDomain !== void 0) setTrustedDomain(void 0);
		setDraft({
			options: {
				...options,
				...patch
			},
			revision
		});
		setNotice(void 0);
	};
	const submit = async () => {
		if (!canSave) return;
		setNotice("saving");
		const accepted = await save(options, revision, trustedDomain);
		if (accepted) {
			setDraft(void 0);
			setTrustedDomain(void 0);
		}
		setNotice(accepted ? "saved" : "failed");
	};
	let message = notice;
	if (status !== "ready") message = status;
	else if (!writable) message = "readOnly";
	else if (conflict) message = "conflict";
	else if (message === void 0 && changed) message = "unsaved";
	const error = message === "failed" || message === "conflict";
	return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
		onSubmit: (event) => {
			event.preventDefault();
			submit();
		},
		style: {
			...field,
			gap: 16,
			maxWidth: 720,
			color: "var(--dsw-alias-label-primary)",
			fontSize: 14,
			lineHeight: "20px"
		},
		children: [
			/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", {
				style: {
					fontSize: 16,
					lineHeight: "24px",
					fontWeight: 500,
					margin: 0
				},
				children: t("title")
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("fieldset", {
				disabled: disabled || conflict,
				style: {
					...field,
					gap: 18,
					padding: 16,
					margin: 0,
					background: "var(--dsw-alias-settings-card-fill)",
					border: "1px solid var(--dsw-alias-settings-card-stroke)",
					borderRadius: "var(--dsw-radius-xl, 12px)"
				},
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: field,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
								htmlFor: id + "-domain",
								children: t("domain")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: id + "-domain",
								style: input,
								placeholder: DEFAULT_API_DOMAIN,
								spellCheck: false,
								autoComplete: "off",
								value: options.apiDomain,
								onChange: (event) => edit({ apiDomain: event.target.value }),
								"aria-invalid": apiDomain === void 0,
								"aria-describedby": id + "-domain-help"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								id: id + "-domain-help",
								style: hint,
								children: t("domainHelp")
							}),
							apiDomain === void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								role: "alert",
								style: {
									...hint,
									color: errorColor
								},
								children: t("invalidDomain")
							}),
							confirm && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								style: {
									...field,
									padding: 12,
									borderRadius: 8,
									fontSize: 13,
									overflowWrap: "anywhere",
									background: "color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent)"
								},
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", {
									role: "alert",
									style: { fontWeight: 500 },
									children: t("warning", { domain: apiDomain })
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
									style: {
										display: "flex",
										gap: 8,
										alignItems: "center"
									},
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										type: "checkbox",
										checked: trustedDomain === apiDomain,
										onChange: (event) => setTrustedDomain(event.target.checked ? apiDomain : void 0)
									}), t("trust")]
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: field,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: row,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								id: id + "-proxy",
								children: t("proxy")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								role: "group",
								"aria-labelledby": id + "-proxy",
								style: {
									display: "flex",
									gap: 2,
									padding: 3,
									borderRadius: 10,
									background: "var(--dsw-alias-interactive-bg-hover)"
								},
								children: [
									"inherit",
									"direct",
									"manual"
								].map((mode) => {
									const selected = options.proxyMode === mode;
									return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										"aria-pressed": selected,
										onClick: () => edit({ proxyMode: mode }),
										style: {
											...button,
											padding: "4px 10px",
											background: selected ? "var(--dsw-alias-button-elevated-fill)" : "transparent",
											boxShadow: selected ? "0 1px 3px var(--dsw-alias-border-l3)" : "none"
										},
										children: t(mode)
									}, mode);
								})
							})]
						}), options.proxyMode === "manual" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
								htmlFor: id + "-url",
								children: t("proxyUrl")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								id: id + "-url",
								style: input,
								placeholder: "http://127.0.0.1:7890",
								spellCheck: false,
								autoComplete: "off",
								value: options.manualProxyUrl,
								onChange: (event) => edit({ manualProxyUrl: event.target.value }),
								"aria-invalid": manualProxyUrl === void 0,
								"aria-describedby": id + "-url-help"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								id: id + "-url-help",
								style: hint,
								children: t("proxyHelp")
							}),
							manualProxyUrl === void 0 && options.manualProxyUrl !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								role: "alert",
								style: {
									...hint,
									color: errorColor
								},
								children: t("invalidProxy")
							})
						] })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						style: {
							...row,
							flexWrap: "nowrap",
							borderTop: "1px solid var(--dsw-alias-border-l2)",
							paddingTop: 16
						},
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							style: field,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
								htmlFor: id + "-ca",
								children: t("systemCa")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								id: id + "-ca-help",
								style: hint,
								children: t("caHelp")
							})]
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							id: id + "-ca",
							type: "button",
							role: "switch",
							"aria-checked": options.useSystemCa,
							"aria-describedby": id + "-ca-help",
							onClick: () => edit({ useSystemCa: !options.useSystemCa }),
							style: {
								...button,
								flex: "0 0 auto",
								width: 36,
								height: 20,
								borderRadius: 999,
								padding: 2,
								background: options.useSystemCa ? "var(--dsw-alias-brand-primary)" : "var(--dsw-alias-border-l3)"
							},
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { style: {
								display: "block",
								width: 16,
								height: 16,
								borderRadius: "50%",
								transition: "transform 120ms ease",
								background: options.useSystemCa ? "var(--dsw-alias-label-primary-foreground)" : "var(--dsw-alias-switch-thumb)",
								transform: options.useSystemCa ? "translateX(16px)" : "none"
							} })
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				style: row,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					role: error ? "alert" : "status",
					style: {
						...hint,
						color: error ? errorColor : hint.color
					},
					children: message && t(message)
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					style: {
						...row,
						gap: 8,
						marginLeft: "auto"
					},
					children: [
						conflict && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							style: button,
							onClick: () => {
								setDraft(void 0);
								setTrustedDomain(void 0);
								setNotice(void 0);
							},
							children: t("reload")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							disabled,
							onClick: () => edit(defaults),
							style: {
								...button,
								border: "1px solid var(--dsw-alias-border-l3)"
							},
							children: t("reset")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "submit",
							disabled: !canSave,
							style: {
								...button,
								background: "var(--dsw-alias-button-primary-fill)",
								color: "var(--dsw-alias-label-primary-foreground)",
								cursor: canSave ? "pointer" : "default",
								opacity: canSave ? 1 : .45
							},
							children: t("save")
						})
					]
				})]
			})
		]
	});
}
/** DSH also projects this section onto the plugin's own configuration page. */
function registerNetworkSettings(ctx) {
	ctx.effect(() => ctx.locale.register(locale, messages));
	const form = ctx.configForms.get("zenmux");
	ctx.slots.inject("settings.section", () => ctx.slots.register({
		name: "settings.section",
		id: "zenmux",
		label: "ZenMux",
		order: 90,
		locale,
		inject: () => ({
			hooks: { network: form },
			save: async (options, revision, trustedDomain) => {
				const { apiDomain, manualProxyUrl, allowed } = validate(options, form.getSnapshot().value ?? defaults, trustedDomain);
				if (!allowed || apiDomain === void 0 || manualProxyUrl === void 0) return false;
				return form.mutate([
					{
						op: "set",
						path: ["apiDomain"],
						value: apiDomain
					},
					{
						op: "set",
						path: ["proxyMode"],
						value: options.proxyMode
					},
					{
						op: "set",
						path: ["manualProxyUrl"],
						value: manualProxyUrl
					},
					{
						op: "set",
						path: ["useSystemCa"],
						value: options.useSystemCa
					}
				], revision).catch(() => false);
			}
		})
	}, NetworkSettings));
}

//#endregion
//#region src/shared.ts
/** Exact command-result marker used to disable DSH Web's automatic popup. */
const BROWSER_AUTO_OPEN_DISABLED_LINE = "ZenMux browser auto-open is disabled.";
/** Prefix for the trusted OAuth origin emitted alongside an authorization URL. */
const OAUTH_ORIGIN_LINE_PREFIX = "ZenMux OAuth origin: ";
/** Same-origin, read-only browser endpoint used to refresh OAuth command cards. */
const ZENMUX_BROWSER_STATUS_PATH = "/zenmux/oauth/status";

//#endregion
//#region src/client.ts
/** Client plugin name. */
const name = "zenmux-client";
/** Browser services for the command card and plugin settings. */
const inject = [
	"slots",
	"locale",
	"configForms"
];
const AUTHORIZE_PATH = "/oauth/authorize";
const STATUS_POLL_INTERVAL_MS = 1e3;
const STATUS_POLL_LIMIT = 300;
/** Accept production/custom HTTPS authorization servers and loopback HTTP development servers. */
function isAllowedAuthorizationUrl(url, expectedOrigin) {
	const isLoopbackHttp = url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === "[::1]");
	return (url.protocol === "https:" || isLoopbackHttp) && url.origin === expectedOrigin && url.pathname === AUTHORIZE_PATH;
}
const cardStyle = {
	border: "1px solid var(--dsw-alias-border-secondary, rgba(127, 127, 127, 0.28))",
	borderRadius: 10,
	display: "flex",
	flexDirection: "column",
	gap: 10,
	padding: "12px 14px"
};
const headerStyle = {
	alignItems: "center",
	display: "flex",
	fontSize: 13,
	fontWeight: 600,
	justifyContent: "space-between"
};
const detailStyle = {
	color: "var(--dsw-alias-text-secondary, #888)",
	fontSize: 12,
	lineHeight: 1.5,
	margin: 0,
	whiteSpace: "pre-wrap"
};
const buttonStyle = {
	alignSelf: "flex-start",
	background: "var(--dsw-alias-accent-primary, #4f6ef7)",
	borderRadius: 8,
	color: "#fff",
	fontSize: 13,
	fontWeight: 600,
	padding: "7px 12px",
	textDecoration: "none"
};
/** Return a validated ZenMux authorization URL embedded in a command result. */
function authorizationUrlFromText(text) {
	if (text === void 0) return void 0;
	const lines = text.split(/\r?\n/u);
	const expectedOrigin = lines.find((line) => line.startsWith(OAUTH_ORIGIN_LINE_PREFIX))?.slice(OAUTH_ORIGIN_LINE_PREFIX.length);
	if (expectedOrigin === void 0) return void 0;
	for (const line of lines) {
		if (!line.startsWith("https://") && !line.startsWith("http://")) continue;
		try {
			const url = new URL(line);
			if (isAllowedAuthorizationUrl(url, expectedOrigin)) return url.href;
		} catch {}
	}
}
/** Extract a safe authorization URL only from a successful command result. */
function authorizationUrlFromResult(result) {
	return result.kind === "success" && !result.text?.split(/\r?\n/u).includes(BROWSER_AUTO_OPEN_DISABLED_LINE) ? authorizationUrlFromText(result.text) : void 0;
}
/** Open authorization in a separate, opener-isolated browser tab. */
function openAuthorizationWindow(url) {
	window.open(url, "_blank", "noopener,noreferrer");
}
/** Read and validate the host's credential-free OAuth state response. */
async function fetchZenMuxBrowserStatus(signal) {
	const response = await fetch(ZENMUX_BROWSER_STATUS_PATH, {
		headers: { Accept: "application/json" },
		...signal === void 0 ? {} : { signal }
	});
	if (!response.ok) return void 0;
	const value = await response.json();
	if (typeof value !== "object" || value === null || Array.isArray(value)) return void 0;
	const connected = Reflect.get(value, "connected");
	const detail = Reflect.get(value, "detail");
	if (typeof connected !== "boolean" || typeof detail !== "string") return void 0;
	return {
		connected,
		detail
	};
}
/** Poll only while a login card is waiting, and stop as soon as it becomes connected. */
function useZenMuxBrowserStatus(authorizationUrl) {
	const [status, setStatus] = (0, react.useState)();
	(0, react.useEffect)(() => {
		setStatus(void 0);
		if (authorizationUrl === void 0) return;
		const controller = new AbortController();
		let timer;
		let attempts = 0;
		const poll = async () => {
			attempts += 1;
			try {
				const next = await fetchZenMuxBrowserStatus(controller.signal);
				if (controller.signal.aborted) return;
				if (next !== void 0) {
					setStatus(next);
					if (next.connected) return;
				}
			} catch {
				if (controller.signal.aborted) return;
			}
			if (attempts < STATUS_POLL_LIMIT) timer = setTimeout(() => void poll(), STATUS_POLL_INTERVAL_MS);
		};
		poll();
		return () => {
			controller.abort();
			if (timer !== void 0) clearTimeout(timer);
		};
	}, [authorizationUrl]);
	return status;
}
/** ZenMux-specific durable command row with a popup-blocker-safe link fallback. */
function ZenMuxCommandCard({ node }) {
	const outcome = node.outcome;
	const url = authorizationUrlFromText(outcome?.text);
	const browserStatus = useZenMuxBrowserStatus(url);
	const connected = browserStatus?.connected === true;
	const state = outcome === null ? "正在准备登录…" : outcome.kind === "error" ? "执行失败" : connected ? "已连接" : url === void 0 ? "已完成" : "等待浏览器授权";
	const detail = outcome?.kind === "error" ? outcome.text ?? "ZenMux 命令执行失败。" : connected ? browserStatus.detail : url === void 0 ? outcome?.text : "如果授权窗口没有自动打开，请点击下面的按钮。";
	return (0, react.createElement)("section", {
		style: cardStyle,
		"data-zenmux-command": true
	}, (0, react.createElement)("div", { style: headerStyle }, (0, react.createElement)("span", null, "ZenMux"), (0, react.createElement)("span", null, state)), detail === void 0 ? null : (0, react.createElement)("p", { style: detailStyle }, detail), url === void 0 || connected ? null : (0, react.createElement)("a", {
		href: url,
		rel: "noopener noreferrer",
		style: buttonStyle,
		target: "_blank"
	}, "打开 ZenMux 登录"));
}
/** Mount popup behavior and the ZenMux command card into DSH Web. */
function apply(ctx) {
	registerNetworkSettings(ctx);
	ctx.on("command/executed", (_sessionId, commandName, result) => {
		if (commandName !== "zenmux") return;
		const url = authorizationUrlFromResult(result);
		if (url !== void 0) openAuthorizationWindow(url);
	});
	ctx.slots.inject("conversation.chat.commandview", () => ctx.slots.register({
		key: "zenmux",
		name: "conversation.chat.commandview"
	}, ZenMuxCommandCard));
}

//#endregion
exports.BROWSER_AUTO_OPEN_DISABLED_LINE = BROWSER_AUTO_OPEN_DISABLED_LINE;
exports.apply = apply;
exports.authorizationUrlFromResult = authorizationUrlFromResult;
exports.authorizationUrlFromText = authorizationUrlFromText;
exports.fetchZenMuxBrowserStatus = fetchZenMuxBrowserStatus;
exports.inject = inject;
exports.name = name;
exports.openAuthorizationWindow = openAuthorizationWindow;
return module.exports; } });
//# sourceMappingURL=client.js.map