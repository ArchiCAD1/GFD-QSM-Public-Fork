// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.OCERP_MCP_NO_MAIN = '1';
const { parseArgs, endpointFor, forward } = await import('../bin/openconstructionerp-mcp.js');
const BIN = fileURLToPath(new URL('../bin/openconstructionerp-mcp.js', import.meta.url));

function fakeServer() {
  const seen = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const msg = JSON.parse(body);
      seen.push({ url: req.url, auth: req.headers.authorization, msg });
      if (req.headers.authorization !== 'Bearer good') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32002, message: 'Invalid token.' } }));
        return;
      }
      if (msg.id === undefined) { res.writeHead(202); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const result = msg.method === 'tools/list' ? { tools: req.url?.endsWith('stages=all') ? [{ name: 'list_projects' }, { name: 'get_boq' }] : [{ name: 'list_projects' }] } : { serverInfo: { name: 'gfd-qsm' } };
      res.end(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }));
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, seen, url: `http://127.0.0.1:${server.address().port}` })));
}

test('token is refused on the command line and read from the environment', () => {
  assert.throws(() => parseArgs(['--token', 'x'], {}), /environment variable/);
  assert.equal(parseArgs([], { OCERP_MCP_TOKEN: ' t ' }).token, 't');
  assert.equal(parseArgs(['--token-env', 'MY'], { MY: 'k' }).token, 'k');
});

test('endpoint is normalised', () => {
  assert.equal(endpointFor('https://erp.example.com/', ''), 'https://erp.example.com/api/v1/mcp/');
  assert.equal(endpointFor('https://erp.example.com/api/v1/mcp', 'setup,revise'), 'https://erp.example.com/api/v1/mcp/?stages=setup%2Crevise');
  assert.equal(endpointFor('erp.example.com/sub', ''), 'https://erp.example.com/sub/api/v1/mcp/');
});

test('forward relays answers, drops notifications and maps auth errors to the request id', async () => {
  const { server, seen, url } = await fakeServer();
  try {
    const ep = endpointFor(url, '');
    const ok = await forward(ep, 'good', { jsonrpc: '2.0', id: 7, method: 'tools/list' });
    assert.deepEqual(ok.result.tools, [{ name: 'list_projects' }]);
    assert.equal(await forward(ep, 'good', { jsonrpc: '2.0', method: 'notifications/initialized' }), null);
    const bad = await forward(ep, 'bad', { jsonrpc: '2.0', id: 8, method: 'tools/list' });
    assert.equal(bad.id, 8);
    assert.equal(bad.error.code, -32002);
    assert.equal(seen[0].url, '/api/v1/mcp/');
    const down = await forward('http://127.0.0.1:1/api/v1/mcp/', 'good', { jsonrpc: '2.0', id: 9, method: 'ping' });
    assert.equal(down.id, 9);
    assert.match(down.error.message, /Cannot reach/);
  } finally {
    server.close();
  }
});

test('stdio round trip keeps stdout protocol-only and in request order', async () => {
  const { server, url } = await fakeServer();
  try {
    const child = spawn(process.execPath, [BIN], { env: { ...process.env, OCERP_MCP_NO_MAIN: '', OCERP_URL: url, OCERP_MCP_TOKEN: 'good' } });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stdin.write('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n');
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    child.stdin.write('not json\n');
    child.stdin.end('{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n');
    const code = await new Promise((r) => child.on('close', r));
    assert.equal(code, 0);
    const lines = out.trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(lines.map((l) => l.id), [1, null, 2]);
    assert.equal(lines[1].error.code, -32700);
  } finally {
    server.close();
  }
});

test('first-party environment aliases take precedence, without breaking older desktop configs', () => {
  const settings = parseArgs([], {
    GFD_QSM_URL: 'http://127.0.0.1:8080',
    GFD_QSM_MCP_TOKEN: 'test-token',
    GFD_QSM_MCP_STAGES: 'all',
    OCERP_URL: 'https://legacy.example',
    OCERP_MCP_TOKEN: 'legacy',
  });
  assert.equal(settings.url, 'http://127.0.0.1:8080');
  assert.equal(settings.token, 'test-token');
  assert.equal(settings.stages, 'all');
});

test('no cleartext non-loopback bearer transport, URL credentials, or unknown stages', () => {
  assert.throws(() => endpointFor('http://remote.example', 'all'), /loopback HTTP/);
  assert.throws(() => endpointFor('https://token@remote.example', 'all'), /include credentials/);
  assert.throws(() => endpointFor('https://remote.example', 'estimate'), /comma-separated/);
  assert.equal(endpointFor('http://[::1]:8080', 'all'), 'http://[::1]:8080/api/v1/mcp/?stages=all');
});

test('desktop diagnostic lists authorized tools with the full stages and no token in output', async () => {
  const { server, seen, url } = await fakeServer();
  try {
    const child = spawn(process.execPath, [BIN, '--list-tools', '--stages', 'all'], {
      env: { ...process.env, OCERP_MCP_NO_MAIN: '', GFD_QSM_URL: url, GFD_QSM_MCP_TOKEN: 'good' },
    });
    let out = '';
    let diagnostics = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (diagnostics += d));
    assert.equal(await new Promise((done) => child.on('close', done)), 0);
    assert.deepEqual(JSON.parse(out), { tools: ['list_projects', 'get_boq'] });
    assert.deepEqual(seen.map((request) => request.msg.method), ['initialize', 'notifications/initialized', 'tools/list']);
    assert(seen.every((request) => request.url === '/api/v1/mcp/?stages=all'));
    assert(!out.includes('good') && !diagnostics.includes('good'));
  } finally {
    server.close();
  }
});

test('a modern stdio client receives a stateless response with routing headers carried to HTTP', async () => {
  const { protocolHeaders } = await import('../bin/openconstructionerp-mcp.js');
  const version = '2026-07-28';
  const frame = { jsonrpc: '2.0', id: 7, method: 'tools/call',
    params: { name: 'get_boq', _meta: {
      'io.modelcontextprotocol/protocolVersion': version,
      'io.modelcontextprotocol/clientCapabilities': {},
    } } };
  assert.deepEqual(protocolHeaders(frame), {
    'MCP-Protocol-Version': version, 'Mcp-Method': 'tools/call', 'Mcp-Name': 'get_boq',
  });
  assert.deepEqual(protocolHeaders({ method: 'ping' }, '2025-11-25'), { 'MCP-Protocol-Version': '2025-11-25' });
  assert.match(protocolHeaders({ ...frame, params: { ...frame.params, name: 'café' } })['Mcp-Name'], /^=\?base64\?.*\?=$/);
  const result = await forward('http://127.0.0.1:9000/api/v1/mcp', 'test-token', frame,
    async (_url, init) => {
      assert.equal(init.headers['Mcp-Method'], 'tools/call');
      assert.equal(init.headers['Mcp-Name'], 'get_boq');
      assert.equal(init.headers['MCP-Protocol-Version'], version);
      assert.deepEqual(JSON.parse(init.body), frame);
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: 7, result: { resultType: 'complete' } }), {
        headers: { 'Content-Type': 'application/json' },
      });
    });
  assert.deepEqual(result, { jsonrpc: '2.0', id: 7, result: { resultType: 'complete' } });
});
