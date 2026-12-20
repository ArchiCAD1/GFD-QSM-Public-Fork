#!/usr/bin/env node
// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
//
// stdio <-> streamable HTTP bridge for the GFD QSM MCP endpoint.
// Reads newline-delimited JSON-RPC from stdin, POSTs each message to
// <OCERP_URL>/api/v1/mcp/ with the token, writes the JSON answer to stdout.
// The token is taken from the environment only, so it never shows in a process list.
// Diagnostics go to stderr; stdout carries protocol messages and nothing else.
import { createInterface } from 'node:readline';

const VERSION = '0.1.0';
const TIMEOUT_MS = Number(process.env.OCERP_MCP_TIMEOUT_MS || 60000);

function log(...args) {
  process.stderr.write(`[gfd-qsm-mcp] ${args.join(' ')}\n`);
}

export function parseArgs(argv, env) {
  const opts = {
    url: env.GFD_QSM_URL || env.OCERP_URL || '',
    stages: env.GFD_QSM_MCP_STAGES || env.OCERP_MCP_STAGES || '',
    check: false,
    listTools: false,
    tokenEnv: env.GFD_QSM_MCP_TOKEN ? 'GFD_QSM_MCP_TOKEN' : 'OCERP_MCP_TOKEN',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') opts.url = argv[++i] || '';
    else if (a === '--stages') opts.stages = argv[++i] || '';
    else if (a === '--token-env') opts.tokenEnv = argv[++i] || opts.tokenEnv;
    else if (a === '--check') opts.check = true;
    else if (a === '--list-tools') opts.listTools = true;
    else if (a === '--version') opts.version = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--token' || a.startsWith('--token=')) {
      throw new Error('Pass the token in the GFD_QSM_MCP_TOKEN environment variable (or legacy OCERP_MCP_TOKEN), not on the command line.');
    } else throw new Error('Unknown argument. Run with --help for the supported options.');
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(opts.tokenEnv)) throw new Error('Invalid token environment variable name.');
  opts.token = (env[opts.tokenEnv] || '').trim();
  return opts;
}

export function endpointFor(base, stages) {
  const u = new URL(base.includes('://') ? base : `https://${base}`);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loopback)) {
    throw new Error('Use loopback HTTP for local GFD QSM, or HTTPS for a server you operate.');
  }
  if (u.username || u.password) throw new Error('Do not include credentials in the GFD QSM URL.');
  u.hash = '';
  u.pathname = u.pathname.replace(/\/+$/, '').replace(/\/api\/v1\/mcp$/, '') + '/api/v1/mcp/';
  const requestedStages = stages.trim();
  if (requestedStages) {
    const allowed = ['setup', 'measure', 'revise', 'handoff'];
    if (requestedStages !== 'all' && requestedStages.split(',').some((stage) => !allowed.includes(stage.trim()))) {
      throw new Error('Choose all, or a comma-separated list of setup, measure, revise, and handoff.');
    }
    u.searchParams.set('stages', requestedStages === 'all' ? 'all' : requestedStages.split(',').map((stage) => stage.trim()).join(','));
  }
  return u.toString();
}

function rpcError(id, code, message, data) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data !== undefined ? { data } : {}) } };
}

function idsOf(msg) {
  const list = Array.isArray(msg) ? msg : [msg];
  return list.filter((m) => m && m.id !== undefined && m.id !== null).map((m) => m.id);
}

const META_VERSION = 'io.modelcontextprotocol/protocolVersion';
const NEEDS_NAME = { 'tools/call': 'name', 'prompts/get': 'name', 'resources/read': 'uri' };

export function protocolHeaders(msg, legacyVersion) {
  const version = msg?.params?._meta?.[META_VERSION];
  if (typeof version !== 'string') {
    return legacyVersion ? { 'MCP-Protocol-Version': legacyVersion } : {};
  }
  const method = msg.method;
  if (typeof method !== 'string' || !/^[a-z][a-zA-Z0-9_./-]*$/.test(method)
      || !/^\d{4}-\d{2}-\d{2}$/.test(version)) {
    throw new Error('Invalid MCP request metadata.');
  }
  const headers = { 'MCP-Protocol-Version': version, 'Mcp-Method': method };
  const field = NEEDS_NAME[method];
  if (field) {
    const name = msg.params?.[field];
    if (typeof name !== 'string' || !name) throw new Error('Missing MCP route name.');
    headers['Mcp-Name'] = /^[!-~](?:[ -~]*[!-~])?$/.test(name) && !name.startsWith('=?base64?')
      ? name : `=?base64?${Buffer.from(name, 'utf8').toString('base64')}?=`;
  }
  return headers;
}

export async function forward(endpoint, token, msg, fetchImpl = fetch, legacyVersion = undefined) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const ids = idsOf(msg);
  const fail = (code, message, data) => {
    const errs = ids.map((id) => rpcError(id, code, message, data));
    return Array.isArray(msg) ? (errs.length ? errs : null) : errs[0] || null;
  };
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'User-Agent': `gfd-qsm-mcp/${VERSION}`,
        ...protocolHeaders(msg, legacyVersion),
      },
      body: JSON.stringify(msg),
      signal: ctrl.signal,
    });
    if (res.status === 202) return null;
    const text = await res.text();
    let body;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      return fail(-32603, `Server answered HTTP ${res.status} with a non-JSON body.`);
    }
    if (body && (body.result !== undefined || body.error !== undefined || Array.isArray(body))) {
      // The server's own JSON-RPC errors (401 bad token, 429 rate limit) carry id null; give them the caller's id.
      if (!Array.isArray(body) && body.id == null && ids.length === 1 && !Array.isArray(msg)) body.id = ids[0];
      return body;
    }
    return fail(-32603, `Server answered HTTP ${res.status}.`);
  } catch (err) {
    const message = err.name === 'AbortError' ? `No answer within ${TIMEOUT_MS} ms.` : `Cannot reach the server: ${err.message}`;
    return fail(-32603, message);
  } finally {
    clearTimeout(timer);
  }
}

async function check(endpoint, token, printNames) {
  const init = await forward(endpoint, token, {
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'gfd-qsm-mcp-check', version: VERSION } },
  });
  if (!init?.result || init.error) {
    log('Initialize failed. Verify the local server address, MCP settings, and token.');
    return 1;
  }
  await forward(endpoint, token, { jsonrpc: '2.0', method: 'notifications/initialized' });
  const tools = await forward(endpoint, token, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  if (!Array.isArray(tools?.result?.tools) || tools.error) {
    log('Tool discovery failed. Verify the token role, tool stages, and enabled modules.');
    return 1;
  }
  const names = tools.result.tools.map((tool) => tool.name).filter((name) => typeof name === 'string');
  if (printNames) process.stdout.write(JSON.stringify({ tools: names }, null, 2) + '\n');
  log(`GFD QSM connection OK: ${names.length} tools available to this token.`);
  return 0;
}

const HELP = `gfd-qsm-mcp ${VERSION}
Bridge a desktop MCP client to a GFD QSM instance you run.

Environment:
  GFD_QSM_URL          Running GFD QSM address, e.g. http://127.0.0.1:8080
  GFD_QSM_MCP_TOKEN    Token from Settings > Integrations > AI clients (MCP)
  GFD_QSM_MCP_STAGES   Optional stages: setup,measure,revise,handoff or all
  Legacy OCERP_URL, OCERP_MCP_TOKEN and OCERP_MCP_STAGES still work.
Options:
  --url <url>        Overrides OCERP_URL
  --stages <list>    Overrides OCERP_MCP_STAGES
  --token-env <NAME> Read the token from another variable
  --check            Connect and report tool count to stderr
  --list-tools       Connect and print available tool names as JSON
`;

export async function main(argv = process.argv.slice(2), env = process.env) {
  let opts;
  try {
    opts = parseArgs(argv, env);
  } catch (err) {
    log(err.message);
    return 2;
  }
  if (opts.help) { process.stderr.write(HELP); return 0; }
  if (opts.version) { process.stderr.write(`${VERSION}\n`); return 0; }
  if (!opts.url) { log('Set GFD_QSM_URL (or --url) to your instance address.'); return 2; }
  if (!opts.token) { log(`Set ${opts.tokenEnv} to an MCP token.`); return 2; }
  let endpoint;
  try { endpoint = endpointFor(opts.url, opts.stages); }
  catch { log('Check the server URL and stages. Use local HTTP or an HTTPS instance you operate, no URL credentials, and stages all or setup,measure,revise,handoff.'); return 2; }
  if (opts.check || opts.listTools) return check(endpoint, opts.token, opts.listTools);

  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let pending = Promise.resolve();
  let legacyVersion;
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      pending = pending.then(() => {
        process.stdout.write(JSON.stringify(rpcError(null, -32700, 'Parse error.')) + '\n');
      });
      return;
    }
    // Answers keep the order of requests, which some clients rely on.
    pending = pending.then(async () => {
      const answer = await forward(endpoint, opts.token, msg, fetch, legacyVersion);
      if (msg?.method === 'initialize' && /^(2025-11-25|2025-06-18)$/.test(answer?.result?.protocolVersion || '')) {
        legacyVersion = answer.result.protocolVersion;
      }
      if (answer !== null && answer !== undefined) process.stdout.write(JSON.stringify(answer) + '\n');
    });
  });
  await new Promise((resolve) => rl.on('close', resolve));
  await pending;
  return 0;
}

// Tests import the module with OCERP_MCP_NO_MAIN=1; npx runs it through a bin link whose name varies.
if (!process.env.OCERP_MCP_NO_MAIN) main().then((code) => {
    process.exitCode = code;
  });
