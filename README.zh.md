# ZenMux for DeepSeek Harness

[English](https://github.com/ZenMux/dsh-plugins/blob/main/README.md) · [GitHub](https://github.com/ZenMux/dsh-plugins) · [ZenMux](https://zenmux.ai)

在 DeepSeek Harness（DSH）中直接使用 ZenMux 模型，无需复制 API Key。通过浏览器完成 OAuth 登录，在模型选择器中搜索模型并选择调用协议。

## 功能

- 浏览器 OAuth 登录与自动 Token 刷新。
- 支持按名称或 ID 搜索 Responses、Anthropic Messages 和 OpenAI Chat Completions 三组模型。
- 同一模型可在多个分组中出现，选择分组即可指定会话使用的协议。
- DSH 提供会话 ID 时，ZenMux 推理请求通过 `x-zenmux-session-id` 携带该 ID。
- 提供 `/zenmux login`、`/zenmux status`、`/zenmux logout`、`/zenmux models refresh` 命令。

## 安装

安装前请运行 `dsh --version` 或查看桌面应用的版本。

| DeepSeek Harness | ZenMux 插件 |
| --- | --- |
| 0.3.0-rc.4 及后续 0.3.x 版本 | `@zenmux/dsh-plugins@0.3.3` |
| 0.2.0-rc.2 起的 0.2.x 版本 | `@zenmux/dsh-plugins@0.2.2` |

0.3.3 版本在模型选择器中新增了 `zenmux-responses` 分组。升级后原有供应商 ID 和 OAuth 凭据引用保持不变。

下方示例适用于 DSH 0.3。命令行版需要 Node.js 24.22.3 及以上的 24.x 版本，或 26.13.1 及以上版本。

示例指定了已验证的版本。新版本刚发布时，pnpm 的最短发布时长设置可能让 `@latest` 选中不兼容的旧版插件。

在 Desktop 中打开**插件 → 添加插件 → 安装第三方插件**，填写：

```text
@zenmux/dsh-plugins@0.3.3
```

使用 Web profile 时，先完全退出正在运行的 DSH，再通过命令行安装：

```sh
dsh plugin --profile web add @zenmux/dsh-plugins@0.3.3
dsh web
```

## 登录

在 DSH 对话中运行：

```text
/zenmux login
```

在浏览器中批准 ZenMux 授权，然后返回 DSH。使用 `/zenmux status` 查看连接状态；使用 `/zenmux logout` 退出当前安装实例。

## 网络设置

打开「设置 → ZenMux」。API 域名默认是 `zenmux.ai`。填入 `zenmux.dev` 后，DSH 的 OAuth、模型列表和推理请求走该域名，浏览器授权和登录完成页仍使用 `zenmux.ai`。也可以输入带可选端口的 HTTPS 域名。它需要支持 ZenMux 接口并返回原有的 OAuth 签发方。请只填写可信网关，因为它会收到授权码、令牌和推理内容。已单独配置的其他网关地址保持不变。

代理可选「跟随 DSH」「直连」或「手动」。手动代理支持 HTTP、HTTPS、SOCKS5 和 SOCKS5H，地址中不能包含用户名或密码。若企业代理使用操作系统已信任的证书，可打开「信任系统 CA 证书」。TLS 校验始终开启。点击「保存」后，新请求立即生效。「恢复默认」后也需点击「保存」。

## 选择模型

登录后打开 DSH 模型选择器，可按模型名称或 ID 搜索。

- **ZenMux · Responses** 使用原生 OpenAI Responses，推荐 GPT-6.3 Astra 选这一组。
- **ZenMux · Anthropic** 使用 Anthropic Messages，支持提示词缓存控制。
- **ZenMux · OpenAI Chat** 使用 Chat Completions。

例如，搜索 `astra` 后选择 **ZenMux · Responses** 下的对应条目。已有会话会保留原协议，直到你主动切换。若旧配置仍只显示部分模型，可运行 `/zenmux models refresh`。

## 更新

退出正在运行的 DSH，更新插件后重新启动：

```sh
dsh plugin --profile web add @zenmux/dsh-plugins@0.3.3
dsh web
```

检查版本：

```sh
dsh plugin --profile web list --depth 0
```

OAuth 登录成功后，插件会在后台刷新模型目录。已登录的 DSH 配置每 24 小时自动刷新一次。启动时若已到期，或升级后还没有刷新记录，会立即补刷一次。拉取失败会保留上次可用的列表，不影响登录。

也可以随时手动刷新

```text
/zenmux models refresh
```

该命令会刷新三个分组。插件通过 `zenmux.ai` 的公开目录查询 Responses 支持情况，该请求不携带 OAuth 凭据。两个需要鉴权的模型列表和推理请求仍使用配置的 API 域名。

## 常见问题

### 已是最新版，但仍只有几个模型

先用 `/zenmux status` 确认登录状态。没有可用凭据时，DSH 可能隐藏模型。若 `$DSH_HOME/profiles/<profile>/cordis.patch.yml` 中的旧列表覆盖了随包目录，可执行 `/zenmux models refresh` 刷新。

### 出现 `API key is invalid` 或 `AUTH`

重新运行 `/zenmux login`。

### 网络或 TLS 错误

OAuth 请求默认直连，也支持显式 HTTP(S)/SOCKS 代理。使用自定义 TLS 中间代理时，可能还需要在 DSH 启动前设置 `NODE_EXTRA_CA_CERTS`。高级部署细节见 [实现与发布说明](https://github.com/ZenMux/dsh-plugins/tree/main/docs/sdd)。

## 开发

```sh
pnpm install
pnpm test
```

打包前，`prepack` 会执行 `pnpm sync:models`，同步 ZenMux 的 OpenAI、Anthropic 模型列表和 Responses 公开目录。任一请求失败、条目格式无效或分组为空时，打包会中止。执行 `pnpm check:models` 可对比随包快照与实时目录，不改动文件。

源码与问题追踪位于 [ZenMux/dsh-plugins](https://github.com/ZenMux/dsh-plugins)。

MIT License
