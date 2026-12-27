---
description: "Optional bundle for adding and managing MCP servers through profile patches."
kind: "package-bundle"
---

<p align="center"><img src="assets/icon.webp" width="88" height="88" alt="@tinyforge/dsh-mcp-settings icon"></p>

# `@tinyforge/dsh-mcp-settings`

[![License: MIT](https://img.shields.io/badge/license-MIT-3B82F6?style=flat-square)](LICENSE)
[![npm](https://img.shields.io/npm/v/@tinyforge%2Fdsh-mcp-settings?style=flat-square)](https://www.npmjs.com/package/@tinyforge/dsh-mcp-settings)
[![npm downloads](https://img.shields.io/npm/dm/@tinyforge%2Fdsh-mcp-settings?style=flat-square)](https://www.npmjs.com/package/@tinyforge/dsh-mcp-settings)
[![DSH Web Plugin](https://img.shields.io/badge/DSH-Web%20Plugin-4B5563?style=flat-square)](https://www.npmjs.com/package/@tinyforge/dsh-mcp-settings)
[![DSH mount verified on 0.3.0-rc.2](https://img.shields.io/badge/DSH%20mount%20verified%20on-0.3.0--rc.2-4B5563?style=flat-square)](https://www.npmjs.com/package/@deepseek-ai/dsh)

English | [中文](README.zh.md)

## Listing statement

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information.

An optional DSH bundle for configuring Streamable HTTP and stdio MCP servers from DSH Settings.

![MCP server settings overview](assets/mcp-settings-overview.webp)
![MCP server settings resources panel](assets/mcp-settings-resources.webp)
![MCP server settings tools list](assets/mcp-settings-tools.webp)

## Quick start

Install the published package into a DSH profile:

```sh
dsh plugin --profile web add @tinyforge/dsh-mcp-settings@2.0.1
```

Or install a local checkout from the directory containing it, adjusting the path if your checkout folder has a different name:

```sh
pnpm dsh plugin --profile <profile> add file:./dsh-mcp-settings
```

Then open **Settings → MCP Servers** to add a server or import a configuration.

## Features

- Configure Streamable HTTP and stdio MCP servers.
- Import Streamable HTTP entries from an `mcpServers` JSON object.
- Search and filter servers by name, connection state, and transport; inspect tool names and descriptions while connected.
- See each connected server's standing context cost on its card — definition bytes and a rough token estimate for the reported names and descriptions — before opening its tool list.
- Browse resource and resource-template metadata for connected `model-tools` servers, then explicitly read selected resources. Text is shown transiently; binary contents are omitted.
- See what each connection negotiated: the protocol revision on the card, plus the extensions a server declared — skills over MCP (`io.modelcontextprotocol/skills`) and tasks are reported as declared, never assumed.
- List a connected server's skills on demand: names and descriptions only, paged through the server's own cursor. A server that never declared the extension is not asked at all, and skill bodies are never read.
- Reconnect one enabled server from its settings card and see its resulting connection state.
- Preview JSON imports before saving, and reveal individual secret fields only when needed.
- Export managed settings as JSON. Credential values stay in the local credential store and must be configured separately in another profile.
- Store sensitive headers, including `Authorization`, in DSH's credential store.
- Check a server connection before saving its settings.
- Get fixed next-step guidance for authorization failures, connection failures, and timeouts.
- Keep `project-memory` servers separate from model-facing tools.

## Runtime behavior

The default server list is empty. Installing the bundle does not preconfigure or start an MCP service. Configured servers start when the profile loads. Only successfully connected servers with purpose `model-tools` publish tools to the model; `project-memory` servers remain with their registered consumer.

## Compatibility and implementation

This release requires DSH `>=0.3.0-rc.2 <0.5.0-0`. Version 2.0.1 widens only the upper bound from `<0.4.0-0` to `<0.5.0-0` and adds cordis `~4.3.0` / cordis-plugin-loader `~1.3.0` to the peers: on 0.4.0-rc.1 the vendored MCP runtime is unchanged, the host packages this bundle imports (attachment, credentials, llm, mcp-resources, scope, system-prompt, timeout, tools, util-values, typert-protocol) keep their exports and declaration signatures, and the client modules named in `dsh.client.inject` still exist. That is a static check only; the package is not yet exercised on a running 0.4.0-rc.1 host, so the "DSH mount verified on" badge stays at `0.3.0-rc.2`. DSH `0.3.0-rc.2` no longer ships the legacy `ui-settings-mcp` entry, so version 2.0.0 removed the obsolete disable override that made profile composition warn `patch: entry "ui-settings-mcp" not found`. Users on DSH `0.2.x` should stay on `@tinyforge/dsh-mcp-settings@1.3.9`.

The MCP client runtime is included under `vendor/`. The bundle adds the managed server manager and exports Host Typert metadata for connection checks, resource browsing, skill listings, negotiation facts, and per-server reconnects. Resource reads and skill pages are user initiated, limited to 512 KiB of serialized response data, and never persisted or passed into model context.

**Known limitation on DSH 0.3.0-rc.2:** the Settings page now mounts without a composition warning, but its live connection-status readout is degraded. The vendored runtime still expects the legacy `mcpClientStatus` service, while DSH 0.3.0-rc.2 ships the newer `mcpManager` API instead. The page reports that live status is unavailable; this release fixes profile composition and page mounting only, not the new host's MCP data-plane integration.

## Auditing a server profile

Every MCP server publishes its tool definitions into model context before the first question is asked. `scripts/mcp-audit.mjs` measures that cost and the negotiation behind it, without calling a single tool:

```sh
node scripts/mcp-audit.mjs                                  # profile: ~/.dsh/profiles/web
node scripts/mcp-audit.mjs C:/Users/me/.dsh/profiles/web --json .audit/mcp-audit.json
```

The audit connects with the same SDK and automatic version negotiation the runtime uses, then reports per server:

- the negotiated protocol revision, the server identity it announced, its declared capabilities and extensions, and the size of its attributed instructions;
- every skill name the server lists when it declared the skills extension (names and descriptions only; bodies are never read);
- the standing cost of every tool definition (`name`, `description`, `inputSchema`, `outputSchema`) as UTF-8 bytes plus a `bytes / 4` token estimate, and the largest definitions by name;
- the model-facing names that the `mcp__<server>__<tool>` contract had to rewrite (character replacement, or truncation with a hash suffix);
- fixed check results for transport (`tls`, `loopback`, `private`, `plaintext-remote`), credential binding, naming, and context budget, plus resource and prompt counts when the server declares those capabilities.

Connection failures are classified as `failed`, `timed-out`, or `authorization-required`. Checks that depend on Host runtime policy, such as result truncation, are reported as `unverifiable` instead of being passed. No tool is called, no secret value is printed, and stdio rows are skipped unless you pass `--allow-stdio`. Use `--strict` to fail the run on warnings as well.

## Import limitation

JSON import accepts Streamable HTTP entries in an `mcpServers` object or managed server entries in a `servers` array. Add stdio servers from the settings form or import them in the managed format. Entries with duplicate names are skipped.
