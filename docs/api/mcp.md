# Connect GFD QSM to a local MCP client

GFD QSM runs its own MCP server inside the locally running application. **There is no GFD-hosted MCP service and no GFD model API key.** Use your own Claude, ChatGPT/Codex, Gemini CLI, or Google Antigravity account or model configuration. Never share one model-provider API key across clients. The MCP token issued by GFD QSM authorizes access to the local application; it is not a model credential.

The local path is **client → optional stdio bridge → local GFD QSM backend**. The bridge does not run a model, start the app, or publish a server. A connected client may forward selected tool results to its model provider: local transport does **not** promise that model processing is local. Start with synthetic or sanitized data and check your provider and workspace data rules.

## 1. Start GFD QSM and create a read-only token

1. Open your local GFD QSM build, or start it from [this checkout](../getting-started.md). Keep it bound to loopback. Use the actual local **backend** origin: `http://127.0.0.1:8080` is an example for a local CLI launch, the development backend commonly listens on port 8000, and a desktop launcher may select a different port. Use the loopback MCP URL shown by GFD QSM. For stdio, use its origin (scheme, host and port); for direct HTTP, use its full endpoint. If the port changes after a restart, refresh the template or update the launcher and client settings before reconnecting. Do not use the Vite preview address in place of the backend. Confirm the process belongs to this GFD QSM instance and do not use a router, tunnel, port-forward, or public reverse proxy.
2. In GFD QSM open **Settings → Integrations → AI clients (MCP)** (`/settings?tab=mcp`). Enable **Allow AI clients to connect**.
3. Click **Create token · Read only** for a 30-day token, or set a shorter expiry and leave **May propose changes** unchecked. Use an account that has access only to the intended test projects; optionally narrow the token further where token scope is available. The token is displayed once. Put it only in your local secret store or the authorized client process's environment. Do not copy a displayed token-bearing config into a tracked file, chat, logs, or a shell command line. Use a separate token per client so you can revoke it independently.

GFD QSM uses the existing project's permissions and modules. The read-only token does not expose proposal tools, even when all four stages are listed.

## 2. Choose the transport

| Client | Local configuration |
| --- | --- |
| Claude Desktop | Local stdio, using the checked-out bridge and the client's `mcpServers` JSON. |
| Codex in the ChatGPT desktop app, running locally | Use a local stdio config for the bridge, or direct Streamable HTTP with a bearer token read from the local environment. Choose one route. |
| Google Antigravity App or IDE, with local execution | Local stdio via the checked-out bridge in Antigravity’s `mcp_config.json`. Do not use its cloud Remote Agent for loopback. |
| Gemini CLI, running locally | Local stdio in the CLI's `mcpServers` settings. Use a separately configured Google account/model. This does not enable MCP in ordinary Gemini web chat. |

An app's window being on your own computer does not make its execution local. Choose the same-machine execution environment for the client and GFD QSM. Cloud agents, remote executors and SSH workspaces have a different `127.0.0.1`; do not expose or forward the GFD port to make them connect. A local desktop client must support external MCP and your workspace must permit it. These are source configuration examples, not proof of an installed-client run.

### GFD QSM host and transport matrix

With a running source build on the same machine, the following are **configuration paths**, not blanket client, OS, bundled-build, or release certification:

| GFD QSM host | Local stdio | Direct Streamable HTTP |
| --- | --- | --- |
| **macOS 27.3 on Apple Silicon** (first native acceptance target) | Node.js 18+ source bridge; use the private Keychain launcher below when the GUI does not inherit a token. | For a client that supports local Streamable HTTP with a bearer from its process environment; no Node required. |
| **Windows** | Node.js 18+ source bridge using absolute executable and file paths, plus a private local launcher or inherited token. | Same-machine loopback and supported authenticated Streamable HTTP; no Node required. |
| **Linux** | Node.js 18+ source bridge using absolute paths, plus a private local launcher or inherited token. | Same-machine loopback and supported authenticated Streamable HTTP; no Node required. |

This is about the **GFD QSM host**, not the OS support matrix of Claude, Codex, Gemini CLI, or Antigravity. Use the client's current platform requirements and an actual local build. No iPad/iPhone host or iCloud route is included.

### Local stdio: secret and launcher

The package is private and not published. It needs Node.js 18 or later; run the source file in the checkout, not `npx` or a similarly named registry package. The legacy filename is a compatibility detail.

Use the [bridge's macOS Keychain launcher example](../../packages/mcp-client/README.md#macos-keychain-launcher) for desktop apps. It keeps the token out of config and arguments, including when a GUI launched from the Dock does not inherit a shell environment. On other systems, invoke the Node binary with `/absolute/path/to/GFD-QSM/packages/mcp-client/bin/openconstructionerp-mcp.js` as its argument and use that client's approved secret/launcher mechanism to set:

- `GFD_QSM_URL=http://127.0.0.1:8080` (the actual loopback backend origin);
- `GFD_QSM_MCP_STAGES=setup,measure,revise,handoff` (or `all`);
- `GFD_QSM_MCP_TOKEN` from a private local store or the client process's inherited environment, **never** a literal secret in a configuration example.

The bridge retains the `OCERP_URL`, `OCERP_MCP_STAGES` and `OCERP_MCP_TOKEN` aliases for existing setups.

#### Claude Desktop

In Claude Desktop's settings open the local MCP configuration, or edit your user-level `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`; Windows: `%APPDATA%\Claude\claude_desktop_config.json`). Merge this entry with existing servers; quit and reopen the client after editing.

```json
{
  "mcpServers": {
    "gfd-qsm": {
      "command": "/absolute/user-private/path/gfd-qsm-mcp-launcher.sh",
      "args": []
    }
  }
}
```

Follow [Claude Desktop local MCP guidance](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop) and the [local stdio configuration guide](https://modelcontextprotocol.io/docs/develop/connect-local-servers). This is local stdio, not a remote Claude Connector.

#### Codex desktop: stdio or direct HTTP

Add one entry via Codex's MCP settings or its user-level `~/.codex/config.toml`. For macOS stdio with the Keychain launcher:

```toml
[mcp_servers.gfd-qsm]
command = "/absolute/user-private/path/gfd-qsm-mcp-launcher.sh"
args = []
```

If Codex is **already launched locally with the token in its environment**, supported direct Streamable HTTP needs no Node bridge. Use this *instead of* the stdio example:

```toml
[mcp_servers.gfd-qsm]
url = "http://127.0.0.1:8080/api/v1/mcp/?stages=all"
bearer_token_env_var = "GFD_QSM_MCP_TOKEN"
```

For a direct Node stdio command, Codex can forward a named local variable with `env_vars = ["GFD_QSM_MCP_TOKEN"]`; put only the non-secret URL and stage filter in the server's `env` table. If the GUI cannot see the token, use the launcher rather than storing a token in TOML. See [OpenAI's Codex MCP guide](https://learn.chatgpt.com/docs/extend/mcp).

#### Google Antigravity App/IDE

Follow the [official Antigravity MCP guide](https://antigravity.google/docs/mcp/). For the IDE use **Manage MCP Servers → View raw config**. The global file for custom entries is `~/.gemini/config/mcp_config.json`. Merge this entry; do not replace other servers or confuse it with Gemini CLI's `~/.gemini/settings.json`.

```json
{
  "mcpServers": {
    "gfd-qsm": {
      "command": "/absolute/user-private/path/gfd-qsm-mcp-launcher.sh",
      "args": []
    }
  }
}
```

On macOS use the private Keychain launcher; elsewhere set `command` to a private launcher appropriate to that host, or to the absolute Node executable and set `args` to the checked-out bridge path when the local process already has the token. Keep the GFD QSM token out of Antigravity’s JSON, even if the file is private. Supply only the non-secret loopback URL and stage list in client config if needed. Sign in to Antigravity with your own Google account; no shared API key or GFD model credential is needed. Choose a local session on the machine running GFD QSM, not a Remote Agent. Do not add this loopback service as a cloud connector. Keep client tool approvals enabled.

#### Gemini CLI

Merge the following into your user-level `~/.gemini/settings.json`, then start Gemini CLI in the local environment. The same macOS launcher keeps the secret out of Gemini's config:

```json
{
  "mcpServers": {
    "gfd-qsm": {
      "command": "/absolute/user-private/path/gfd-qsm-mcp-launcher.sh",
      "args": [],
      "trust": false
    }
  }
}
```

With a direct Node command instead, Gemini CLI can pass an inherited secret by variable reference in the server environment mapping: `"GFD_QSM_MCP_TOKEN": "${GFD_QSM_MCP_TOKEN}"`. Do not use a literal credential or enable unconditional tool trust. See [Google's Gemini CLI MCP guide](https://google-gemini.github.io/gemini-cli/docs/tools/mcp-server).

## 3. Verify reads, then test exactly one proposal if authorized

1. From a local terminal run your launcher with `--check`, then `--list-tools`. Discovery or the legacy handshake should succeed and list the allowed names. These commands do not apply changes. Call `list_projects` from the configured client and confirm only intended projects are shown. For one synthetic project, call `get_project_summary`, then `list_takeoff_sheets`; for one returned sheet, `get_takeoff_sheet` checks the page and scale. A useful starter prompt is: **“Read only. List my authorized GFD QSM projects. For this synthetic test project, list its sheets, show the selected sheet page and its stored scale, and stop without proposing or changing anything.”**
2. Verify the client has `setup` (project, project rules, documents), `measure` (sheets, calibration, quantities), `revise` (BOQ, costs, BIM quantities, schedule), and `handoff` (proposal review, exports, site issues), subject to permission and module availability. Use `find_tools` for discovery. Stage selection changes what `tools/list` displays, **not what the token is authorized to do**. The server still checks permissions, modules and scope on actual calls, including calls through `call_tool`.
3. If a proposal test is wanted, use a **different short-lived token with May propose changes checked** on a disposable synthetic project and a page with a verified stored scale. Read the page and source evidence first; e.g. get verified exact source text with `search_sheet_text`. Record current measurements. Ask for **one** `propose_measurement` using known page coordinates, a real evidence reference from that project, honest confidence, and a one-line rationale. Use the tool's schema for evidence fields. Do not invent a scale, coordinates, or a source; if missing, stop. Record the returned action ID and use `get_proposal` to confirm it is pending and contains the expected evidence. Confirm the underlying measurement list is unchanged.
4. Open **Review agent proposals** or **Review changes** in GFD QSM. Only the responsible person applies or rejects the proposed edit in the app. If they choose to apply the synthetic test, use `get_proposal` to confirm the outcome, then re-read the sheet measurements to verify exactly one new confirmed entry and the expected value, units, and provenance. If rejected, the underlying measurements must stay unchanged. Revoke the proposal token after the test.

### Coverage is per workflow, not just per handshake

Enable the full four-stage listing for authorized work. Use `find_tools` and the server-provided schemas to inventory only the tools available for this project, role and module set. For release acceptance, exercise the relevant authorized stages against a pinned synthetic fixture: discover drawings and calibration; measure length, area and count (including deductions where offered); recheck quantities against a revised sheet; review the BOQ and handoff/export evidence where available. Check unsupported or stale references are refused, and confirm totals and project records are unchanged until a person applies a proposal. Record the exact host/OS, client/version, transport, negotiated MCP revision, tool names and pass/fail for each workflow. A successful handshake or availability of a tool is not proof that the workflow ran, and does not certify other MCP extensions.

## Tool-server protocol profiles

GFD QSM's local tool-server endpoint is `POST /api/v1/mcp/` (optional trailing slash). It uses JSON responses, does not issue an `Mcp-Session-Id`, and does not offer a server-push `GET` stream. The source acceptance scope is:

| Protocol revision | Local tool discovery and calls |
| --- | --- |
| [`2026-07-28`](https://modelcontextprotocol.io/specification/2026-07-28/basic) | Stateless. Use `server/discover` to learn supported revisions and capabilities, then `tools/list` and `tools/call`. There is no legacy initialization handshake for this profile. |
| `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05` | Legacy `initialize` negotiation followed by `notifications/initialized`, `tools/list`, and `tools/call`. Match the negotiated revision when using the HTTP protocol header. |

For the modern profile, set `params._meta["io.modelcontextprotocol/protocolVersion"]` to `"2026-07-28"` and include `params._meta["io.modelcontextprotocol/clientCapabilities"]` (an empty object when none are needed). For direct HTTP, the same version appears in `MCP-Protocol-Version`, `Mcp-Method` mirrors the JSON-RPC method, and `Mcp-Name` matches `params.name` on a tool call. The stdio client sends JSON-RPC; the bridge handles the HTTP envelope on its connection to the local backend. Example modern discovery body, without any token:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "server/discover",
  "params": {
    "_meta": {
      "io.modelcontextprotocol/protocolVersion": "2026-07-28",
      "io.modelcontextprotocol/clientCapabilities": {}
    }
  }
}
```

This is tool-server compatibility only. It does not implement or certify MCP resources, prompts, sampling, tasks or server push, and does not establish compatibility with every client or extension. It creates no public endpoint. Record request-level and installed-client test results separately.

## Tokens and audit

- GFD QSM returns `202` for accepted legacy notifications; `GET` returns `405` because there is no push.
- MCP tokens carry `mcp.access` and optionally `mcp.propose`. A general API key is not an MCP token. Revocation, expiry, and disabling the integration stop access. The client normally sends the token as a Bearer header; the server also accepts `X-API-Key` as a compatibility option.
- Rate limits, tool authorization, review and audit are server-side. A rejected token or disabled integration is not a reason to expose another interface. Calls over budget can return HTTP `429`. Review recent calls in the GFD QSM integration settings.
- If only setup tools appear, check the `stages` selector, enabled modules and account access. If the bridge returns connection refused, check that the local app remains open and that the backend address still matches. Keep diagnostics private and redact logs before sharing.
