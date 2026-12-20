# GFD QSM local MCP bridge

The private source bridge lets a **local** MCP client speak stdio to a running GFD QSM application over loopback. It does not start GFD QSM, expose a hosted endpoint, call a model, or need a GFD model key. Bring your own Claude, Codex, Google Antigravity, or Gemini CLI configuration. No shared model API key is required. See [client setup and read/proposal acceptance](../../docs/api/mcp.md).

Run the checked-out entry point with Node.js 18 or later. Do not use a registry package. The legacy filename is retained for local compatibility:

```bash
node /absolute/path/to/GFD-QSM/packages/mcp-client/bin/openconstructionerp-mcp.js --help
```

## macOS Keychain launcher

1. In GFD QSM create a short-lived MCP token, first with **May propose changes unchecked**. In the local macOS login Keychain, create a generic password item named `GFD QSM MCP` with account `gfd-qsm`. Save the token as its password; do not write it into this file, client config, terminal history or chat.
2. Save the following launcher **outside the checkout** in a directory only you can edit. Replace the Node and source paths with actual absolute paths and change **only the port** in the loopback URL to match the local GFD QSM backend. Set the launcher executable for yourself (`chmod 700 /absolute/user-private/path/gfd-qsm-mcp-launcher.sh`).

```bash
#!/bin/sh
set -eu

GFD_QSM_URL='http://127.0.0.1:8080'
GFD_QSM_MCP_STAGES='setup,measure,revise,handoff'
if [ -z "${GFD_QSM_MCP_TOKEN:-}" ]; then
  GFD_QSM_MCP_TOKEN="$(/usr/bin/security find-generic-password -s 'GFD QSM MCP' -a 'gfd-qsm' -w)" || {
    printf '%s\n' 'GFD QSM MCP token is not available in the login Keychain.' >&2
    exit 2
  }
fi
if [ -z "$GFD_QSM_MCP_TOKEN" ]; then
  printf '%s\n' 'GFD QSM MCP token is empty.' >&2
  exit 2
fi
export GFD_QSM_URL GFD_QSM_MCP_STAGES GFD_QSM_MCP_TOKEN
exec '/absolute/path/to/node' '/absolute/path/to/GFD-QSM/packages/mcp-client/bin/openconstructionerp-mcp.js' "$@"
```

3. In a local terminal run the launcher with `--check` and `--list-tools`. Use the launcher path as the stdio command in the local client examples, including [Google Antigravity](../../docs/api/mcp.md#google-antigravity-appide). It places the secret into the child environment without printing it or supplying it as an argument. Do not run the launcher with shell tracing enabled. For separate client tokens, use distinct local Keychain item names in private launchers.
4. On other platforms, use an approved local secret store or a client environment that inherits the token. Do not assume a GUI app inherits shell variables. If it cannot, use a private launcher for that OS or use a supported CLI client launched from the local environment instead. Never work around missing inheritance by publishing an endpoint.

## Same-machine scope

The Node.js 18+ stdio bridge is a configuration path for macOS, Windows and Linux hosts running GFD QSM locally; it does not certify individual desktop clients or installers. On a client with supported direct Streamable HTTP and a locally injected bearer token, use the [direct local transport](../../docs/api/mcp.md#codex-desktop-stdio-or-direct-http) instead of the bridge. For a remote/cloud client, loopback names its own host, not your GFD QSM Mac or PC. Do not expose, tunnel, or forward the loopback server to make a remote connection.

Use the four-stage listing for authorized measurement work and test each intended workflow independently. `--check` and `--list-tools` prove discovery, not application or compatibility with unrelated MCP extensions.

## Tool-server revisions

The [local GFD QSM tool-server profiles](../../docs/api/mcp.md#tool-server-protocol-profiles) cover stateless `2026-07-28` (`server/discover` plus per-request `params._meta` version and capabilities) and the legacy `initialize` profiles `2025-11-25`, `2025-06-18`, `2025-03-26`, and `2024-11-05`. For modern requests, the bridge carries the matching version, method, and tool name (on a tool call) in the HTTP headers to the local server. This is for discovering and invoking authorized tools and does not add resources, prompts, sampling, tasks, server push, or a hosted endpoint.

## Options and behavior

| Setting or flag | Purpose |
| --- | --- |
| `GFD_QSM_URL` / `OCERP_URL` / `--url` | Local backend origin; the bridge appends `/api/v1/mcp/`. Verify the actual port. |
| `GFD_QSM_MCP_TOKEN` / `OCERP_MCP_TOKEN` | Token supplied through environment only; `--token-env NAME` selects another variable by name, not value. |
| `GFD_QSM_MCP_STAGES` / `OCERP_MCP_STAGES` / `--stages` | List `setup,measure,revise,handoff` or use `all`. If omitted, the server applies its default listing. Listing is not authorization. |
| `OCERP_MCP_TIMEOUT_MS` | Legacy per-request timeout setting; default 60000 ms. |
| `--check` | Discover the local tool server (or initialize a legacy server), list tools, and print server/count diagnostics. |
| `--list-tools` | Discover or initialize the local tool server and print allowed tool names as JSON. |

In stdio mode stdout is reserved for JSON-RPC and diagnostics go to stderr. A desktop client's inability to connect proves neither that the GFD service is down nor that it is exposed elsewhere: first confirm its local process, port, token, and client support. Use synthetic data and revoke temporary tokens after evaluation.

License: see [LICENSE](../../LICENSE) and [upstream attribution](../../README.md#upstream-attribution).
