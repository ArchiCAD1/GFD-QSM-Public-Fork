// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
import { describe, expect, it } from 'vitest';
import {
  MCP_BRIDGE_PATH,
  MCP_SERVER_KEY,
  MCP_STAGE_LIST,
  TOKEN_PLACEHOLDER,
  buildDesktopClientConfig,
  buildDesktopToolCheck,
  localMcpOrigin,
  mcpEndpointUrl,
} from '../mcpClientConfig';

const ORIGIN = 'http://127.0.0.1:49157';

describe('mcpClientConfig', () => {
  it('retains the actual loopback port and builds the endpoint without doubling slashes', () => {
    expect(localMcpOrigin(`${ORIGIN}/`)).toBe(ORIGIN);
    expect(localMcpOrigin('http://[::1]:9200')).toBe('http://[::1]:9200');
    expect(mcpEndpointUrl(`${ORIGIN}/`)).toBe(`${ORIGIN}/api/v1/mcp`);
  });

  it.each([
    'https://hosted.example.com',
    'https://localhost.hosted.example.com:9000',
    'http://credentials@localhost:9000',
    'http://localhost:9000/path',
    'file:///tmp/server',
  ])('rejects a non-local or non-origin address: %s', (origin) => {
    expect(localMcpOrigin(origin)).toBeNull();
    expect(() => buildDesktopClientConfig('claude', origin)).toThrow(RangeError);
    expect(() => buildDesktopToolCheck(origin)).toThrow(RangeError);
  });

  it.each(['claude', 'gemini'] as const)('generates the %s stdio JSON entry without a live credential', (client) => {
    const config = JSON.parse(buildDesktopClientConfig(client, ORIGIN));
    expect(config.mcpServers[MCP_SERVER_KEY]).toEqual({
      command: 'node',
      args: [MCP_BRIDGE_PATH],
      env: { OCERP_URL: ORIGIN, OCERP_MCP_TOKEN: TOKEN_PLACEHOLDER, OCERP_MCP_STAGES: 'setup,measure,revise,handoff' },
    });
  });

  it('generates Antigravity local stdio JSON without even a token field', () => {
    const config = JSON.parse(buildDesktopClientConfig('antigravity', ORIGIN));
    expect(config.mcpServers[MCP_SERVER_KEY]).toEqual({
      command: 'node',
      args: [MCP_BRIDGE_PATH],
      env: { GFD_QSM_URL: ORIGIN, GFD_QSM_MCP_STAGES: 'setup,measure,revise,handoff' },
    });
    expect(() => buildDesktopClientConfig('antigravity', 'https://example.com')).toThrow(RangeError);
  });

  it('generates the local Codex TOML section without a live credential', () => {
    const config = buildDesktopClientConfig('codex', ORIGIN);
    expect(config).toContain('[mcp_servers.gfd-qsm]');
    expect(config).toContain('command = "node"');
    expect(config).toContain(MCP_BRIDGE_PATH);
    expect(config).toContain(`OCERP_URL = "${ORIGIN}"`);
    expect(config).toContain('OCERP_MCP_TOKEN = "<your-token>"');
    expect(config).toContain(`OCERP_MCP_STAGES = "${MCP_STAGE_LIST}"`);
  });

  it('writes a discovery check with no token in its shell arguments', () => {
    const cmd = buildDesktopToolCheck(ORIGIN);
    expect(cmd).toContain(`--url "${ORIGIN}"`);
    expect(cmd).toContain('--stages setup,measure,revise,handoff --list-tools');
    expect(cmd).not.toMatch(/OCERP_MCP_TOKEN|Bearer|<your-token>/);
  });
});
