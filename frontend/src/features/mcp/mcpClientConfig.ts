// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP​‌‍⁠​‌‍⁠​‌‍⁠​‌‍⁠
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
/**
 * Local stdio examples never contain a live credential. Antigravity does
 * not place even a token field in its JSON; a private launcher supplies it.
 */
import { MCP_ENDPOINT_PATH, MCP_WORKFLOW_STAGES } from './api';

// Official product names are proper nouns, not translated UI copy.
export const DESKTOP_MCP_CLIENTS = [
  { id: 'claude', name: 'Claude Desktop', settings: 'claude_desktop_config.json' },
  { id: 'codex', name: 'Codex', settings: '~/.codex/config.toml' },
  { id: 'gemini', name: 'Gemini CLI', settings: '~/.gemini/settings.json' },
  { id: 'antigravity', name: 'Google Antigravity', settings: '~/.gemini/config/mcp_config.json' },
] as const;
export type DesktopMcpClient = (typeof DESKTOP_MCP_CLIENTS)[number]['id'];
export const MCP_SERVER_KEY = 'gfd-qsm';
export const TOKEN_PLACEHOLDER = '<your-token>';
export const MCP_BRIDGE_PATH = '<absolute-path-to-GFD-QSM>/packages/mcp-client/bin/openconstructionerp-mcp.js';
export const MCP_STAGE_LIST = MCP_WORKFLOW_STAGES.join(',');

/** An on-device origin only; do not provide a remote connection template. */
export function localMcpOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash
    ) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** No token parameter: copying a desktop setup cannot copy a live secret. */
export function buildDesktopClientConfig(client: DesktopMcpClient, origin: string): string {
  const url = localMcpOrigin(origin);
  if (!url) throw new RangeError('GFD QSM desktop setup requires a loopback origin.');
  if (client === 'antigravity') {
    // Antigravity starts a local stdio process from command/args/env. Do not
    // depend on token substitution in its JSON or configure a remote server.
    return JSON.stringify({
      mcpServers: {
        [MCP_SERVER_KEY]: {
          command: 'node',
          args: [MCP_BRIDGE_PATH],
          env: { GFD_QSM_URL: url, GFD_QSM_MCP_STAGES: MCP_STAGE_LIST },
        },
      },
    }, null, 2);
  }
  const env = { OCERP_URL: url, OCERP_MCP_TOKEN: TOKEN_PLACEHOLDER, OCERP_MCP_STAGES: MCP_STAGE_LIST };
  if (client === 'codex') {
    return [
      `[mcp_servers.${MCP_SERVER_KEY}]`,
      'command = "node"',
      `args = [${JSON.stringify(MCP_BRIDGE_PATH)}]`,
      '',
      `[mcp_servers.${MCP_SERVER_KEY}.env]`,
      ...Object.entries(env).map(([key, value]) => `${key} = ${JSON.stringify(value)}`),
    ].join('\n');
  }
  return JSON.stringify({
    mcpServers: { [MCP_SERVER_KEY]: { command: 'node', args: [MCP_BRIDGE_PATH], env } },
  }, null, 2);
}

/** Run after setting OCERP_MCP_TOKEN privately in the terminal's environment. */
export function buildDesktopToolCheck(origin: string): string {
  const url = localMcpOrigin(origin);
  if (!url) throw new RangeError('GFD QSM desktop setup requires a loopback origin.');
  return `node "${MCP_BRIDGE_PATH}" --url "${url}" --stages ${MCP_STAGE_LIST} --list-tools`;
}

export function mcpEndpointUrl(origin: string): string {
  return `${origin.replace(/\/+$/, '')}${MCP_ENDPOINT_PATH}`;
}
