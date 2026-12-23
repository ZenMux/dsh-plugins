# ZenMux for DeepSeek Harness

[中文说明](https://github.com/ZenMux/dsh-plugins/blob/main/README.zh.md) · [GitHub](https://github.com/ZenMux/dsh-plugins) · [ZenMux](https://zenmux.ai)

Use ZenMux models in DeepSeek Harness (DSH) without copying an API key. Sign in through your browser, search the full model catalog, and let the plugin choose the cache-capable protocol for each model.

## Features

- Browser OAuth login with automatic token refresh.
- 185 searchable text models in the 0.3.2 release snapshot.
- 171 models routed through Anthropic Messages with prompt-cache controls.
- 14 OpenAI-only models routed through Chat Completions.
- ZenMux inference requests carry `x-zenmux-session-id` when DSH supplies a session ID.
- `/zenmux login`, `/zenmux status`, `/zenmux logout`, and `/zenmux models refresh` commands.

## Install

Check `dsh --version` or the Desktop app version before installing.

| DeepSeek Harness | ZenMux plugin |
| --- | --- |
| 0.3.0-rc.4 and later 0.3.x releases | `@zenmux/dsh-plugins@0.3.2` |
| 0.2.x from 0.2.0-rc.2 | `@zenmux/dsh-plugins@0.2.2` |

DSH 0.3 registers two provider rows, `zenmux-anthropic` and `zenmux-openai`. If you previously customized the ZenMux entries under `llm-pi-ai.providers`, review the corresponding cards in **Settings → Models** after upgrading. The new rows take precedence over those older entries. The provider IDs and OAuth credential references stay the same.

The examples below target DSH 0.3. The CLI requires Node.js 24.22.3 or newer in the 24.x line, or 26.13.1 and above.

The examples pin the verified release. Immediately after publication, pnpm’s minimum release age can cause `@latest` to select an older, incompatible plugin.

In Desktop, open **Plugins → Add plugin → Install third-party plugin** and enter:

```text
@zenmux/dsh-plugins@0.3.2
```

For the Web profile, fully stop the running DSH process and install from the command line:

```sh
dsh plugin --profile web add @zenmux/dsh-plugins@0.3.2
dsh web
```

## Sign in

In a DSH conversation, run:

```text
/zenmux login
```

Approve the ZenMux authorization page and return to DSH. Check the connection with `/zenmux status`; disconnect this installation with `/zenmux logout`.

## Network settings

Open **Settings → ZenMux**. The API domain defaults to `zenmux.ai`. Enter `zenmux.dev` to route DSH requests there while keeping the browser authorization and completion pages on `zenmux.ai`. You can also enter a trusted HTTPS domain with an optional port. It must serve the ZenMux routes and advertise the original OAuth issuer. Only trust a gateway that may receive OAuth codes, tokens and model content. Explicit custom gateway URLs keep their configured origin.

Choose **Use DSH settings**, **Direct**, or **Manual**. Manual mode accepts an HTTP, HTTPS, SOCKS5 or SOCKS5H proxy URL without embedded credentials. For TLS inspection, enable **Trust system CA certificates** only if the required CA is already trusted by your operating system. TLS verification stays enabled. Click **Save** to apply the changes to new requests. **Restore defaults** resets the form, then **Save** applies it.

## Choose a model

After signing in, open the DSH model selector and search by model name or ID.

- **ZenMux · Anthropic**: cache-capable models using Anthropic Messages. Claude Fable 5 belongs here.
- **ZenMux · OpenAI**: the remaining OpenAI-only models.

The first eligible Anthropic request can create a prompt cache. Later requests with the same prefix can report cache reads.

## Update

Quit the running DSH process, update the plugin, then restart DSH:

```sh
dsh plugin --profile web add @zenmux/dsh-plugins@0.3.2
dsh web
```

Confirm the installed version with:

```sh
dsh plugin --profile web list --depth 0
```

After a successful OAuth login, the plugin refreshes the catalog in the background. Each signed-in profile checks again every 24 hours. On startup, an overdue profile or one without a previous sync time refreshes once. A failed download keeps the last working lists and does not interrupt login.

To refresh immediately, run

```text
/zenmux models refresh
```

The command fetches both ZenMux OpenAI and Anthropic listings and preserves OAuth credentials and other provider settings.

## Troubleshooting

### The latest plugin still shows only a few models

Check `/zenmux status` first. DSH can hide models until a credential is available. An older model list in `$DSH_HOME/profiles/<profile>/cordis.patch.yml` can override the bundled catalog. Try `/zenmux models refresh` before editing any provider settings.

### `API key is invalid` or `AUTH`

Run `/zenmux login` again.

### Network or TLS errors

Review **Settings → ZenMux** and verify that your proxy is running. See the [implementation and rollout notes](https://github.com/ZenMux/dsh-plugins/tree/main/docs/sdd) for advanced deployment details.

## Development

```sh
pnpm install
pnpm test
```

Before packaging, `prepack` runs `pnpm sync:models` against the public OpenAI and Anthropic listings. Packaging stops if either fetch fails, an entry is invalid or a model group would be empty. Run `pnpm check:models` to compare the bundled snapshot with the live catalog without modifying it.

Source and issue tracking live at [ZenMux/dsh-plugins](https://github.com/ZenMux/dsh-plugins).

MIT License
