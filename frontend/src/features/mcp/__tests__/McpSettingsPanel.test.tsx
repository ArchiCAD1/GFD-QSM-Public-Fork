// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
/**
 * The MCP settings card: what it asks the server for, that a new token's secret
 * and client configuration are shown once, that revoking asks first, and that
 * the review button opens the assistant's Changes tab.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';

vi.mock('@/shared/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/api')>('@/shared/lib/api');
  return { ...actual, apiGet: vi.fn(), apiPut: vi.fn(), apiPost: vi.fn(), apiDelete: vi.fn() };
});

vi.mock('@/shared/lib/browser', async () => {
  const actual = await vi.importActual<typeof import('@/shared/lib/browser')>('@/shared/lib/browser');
  return { ...actual, copyToClipboard: vi.fn(async () => true) };
});

import * as api from '@/shared/lib/api';
import { copyToClipboard } from '@/shared/lib/browser';
import { useFloatingChatStore } from '@/features/erp-chat/useFloatingChat';
import { McpSettingsPanel } from '../McpSettingsPanel';

const apiGet = vi.mocked(api.apiGet);
const apiPut = vi.mocked(api.apiPut);
const apiPost = vi.mocked(api.apiPost);
const apiDelete = vi.mocked(api.apiDelete);

const TOKEN = {
  id: 't-1',
  name: 'Laptop',
  key_prefix: 'oe_abcdefghi',
  is_active: true,
  can_propose: true,
  expires_at: '2027-01-01T00:00:00Z',
  last_used_at: null,
  created_at: '2026-10-01T00:00:00Z',
};

function serve(overrides: Record<string, unknown> = {}) {
  const routes: Record<string, unknown> = {
    '/v1/mcp/settings/': { enabled: true, rate_limit_per_minute: 60, endpoint_path: '/api/v1/mcp', protocol_versions: ['2025-06-18'] },
    '/v1/mcp/tokens/': { items: [TOKEN], total: 1, offset: 0, limit: 1 },
    '/v1/mcp/calls/?limit=25': {
      items: [
        {
          id: 'c-1', tool: 'get_boq', kind: 'read', outcome: 'denied', duration_ms: 12, project_id: null,
          token_prefix: 'oe_abcdefghi', action_id: null, error: 'project_not_found', created_at: '2026-10-25T10:00:00Z',
        },
      ],
      total: 1,
      offset: 0,
      limit: 25,
    },
    '/v1/mcp/validation/': {
      status: 'warnings',
      score: 0.8,
      findings: [
        { rule_id: 'mcp.token_unused', severity: 'warning', key: 'mcp.validation.token_unused', message: "Token 'Laptop' has not been used for 40 days.", params: { name: 'Laptop', days: 40 }, element_ref: 't-1' },
      ],
    },
    '/v1/mcp/tools/': [
      { name: 'list_rfis', kind: 'read', description: 'RFIs', permission: 'rfi.read', available: true, stage: 'handoff' },
      { name: 'propose_create_rfi', kind: 'propose', description: 'RFI', permission: null, available: false, stage: 'handoff' },
    ],
    ...overrides,
  };
  apiGet.mockImplementation(async (path: string) => {
    if (path.startsWith('/v1/erp_chat/actions/')) {
      return { items: [], total: 0, counts: { proposed: 3, applied: 0, rejected: 0, failed: 0, reverted: 0 } };
    }
    if (path in routes) return routes[path];
    throw new Error(`unexpected GET ${path}`);
  });
}

function renderPanel(origin = 'http://127.0.0.1:49157') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <McpSettingsPanel origin={origin} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useFloatingChatStore.setState({ isOpen: false, changesRequested: false });
});

describe('McpSettingsPanel', () => {
  it('keeps the Mac source pilot optional and links the unpublished mobile roadmap', async () => {
    serve();
    renderPanel();
    const pilot = await screen.findByTestId('mcp-apple-local-pilot');
    expect(pilot).not.toHaveAttribute('open');
    expect(screen.getByTestId('mcp-external-platform-note')).toHaveTextContent('macOS, Windows, Linux');
    expect(screen.getByTestId('mcp-provider-notice')).toHaveTextContent(/AI provider may receive project data/);
    expect(screen.getByRole('combobox', { name: 'AI clients (MCP)' })).toBeEnabled();
    expect(pilot).toHaveTextContent('Apple Intelligence · macOS 27.3');
    fireEvent.click(screen.getByText('Apple Intelligence · macOS 27.3'));
    expect(pilot).toHaveAttribute('open');
    expect(screen.getByRole('link', { name: 'Source code · macOS' })).toHaveAttribute(
      'href', 'https://github.com/ArchiCAD1/GFD-QSM/blob/main/packages/apple-intelligence/README.md',
    );
    expect(screen.getByRole('link', { name: 'Documentation · iPad, iPhone' })).toHaveAttribute(
      'href', 'https://github.com/ArchiCAD1/GFD-QSM/blob/main/docs/apple-platform-support.md',
    );
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('formats visible workflow and platform lists in the reader language without changing client data', async () => {
    serve();
    if (!i18next.isInitialized) await i18next.init({ lng: 'en', resources: {}, initAsync: false });
    const previousLanguage = i18next.language;
    try {
      await i18next.changeLanguage('ja');
      renderPanel();
      const stageText = screen.getByTestId('mcp-workflow-stages');
      const platforms = screen.getByTestId('mcp-external-platform-note');
      fireEvent.click(screen.getByText('Apple Intelligence · macOS 27.3'));
      const mobileLink = screen.getByRole('link', { name: 'Documentation · iPad、iPhone' });
      expect(stageText).toHaveTextContent('setup、measure、revise、handoff');
      expect(platforms).toHaveTextContent('macOS、Windows、Linux');
      expect(mobileLink).toBeInTheDocument();
      expect(JSON.parse(screen.getByTestId('mcp-config').textContent ?? '')).toHaveProperty('mcpServers');

      apiPost.mockResolvedValue({ ...TOKEN, id: 't-2', name: 'IDE', token: 'oe_the_secret' });
      await screen.findByText('Laptop');
      fireEvent.change(screen.getByTestId('mcp-token-name'), { target: { value: 'IDE' } });
      fireEvent.click(screen.getByTestId('mcp-create-token'));
      await waitFor(() => expect(apiPost).toHaveBeenCalledWith(
        '/v1/mcp/tokens/',
        expect.objectContaining({ stages: ['setup', 'measure', 'revise', 'handoff'] }),
      ));
    } finally {
      await i18next.changeLanguage(previousLanguage);
    }
  });

  it('lists the tools with their kind and marks a tool whose module is off', async () => {
    serve();
    renderPanel();
    const list = await screen.findByTestId('mcp-tools');
    await waitFor(() => expect(list).toHaveTextContent('list_rfis'));
    expect(list).toHaveTextContent('propose_create_rfi');
    expect(list).toHaveTextContent('Proposal');
    expect(list).toHaveTextContent('Module off');
  });

  it('shows tokens, findings, recent calls and the waiting proposals of external clients', async () => {
    serve();
    renderPanel();
    expect(await screen.findByText('Laptop')).toBeInTheDocument();
    expect(await screen.findByText("Token 'Laptop' has not been used for 40 days.")).toBeInTheDocument();
    expect(await screen.findByText('get_boq')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('mcp-pending')).toHaveTextContent('3'));
    expect(apiGet).toHaveBeenCalledWith(expect.stringMatching(/source=mcp/));
    expect(apiGet).toHaveBeenCalledWith(expect.stringMatching(/status=proposed/));
  });

  it('creates a read-only token with all workflow stages and keeps its secret out of templates', async () => {
    serve();
    apiPost.mockResolvedValue({ ...TOKEN, id: 't-2', name: 'IDE', token: 'oe_the_secret' });
    renderPanel();
    await screen.findByText('Laptop');
    fireEvent.change(screen.getByTestId('mcp-token-name'), { target: { value: 'IDE' } });
    fireEvent.click(screen.getByTestId('mcp-create-token'));
    await waitFor(() =>
      expect(apiPost).toHaveBeenCalledWith('/v1/mcp/tokens/', {
        name: 'IDE', expires_in_days: 90, can_propose: false, agent_role: 'reader',
        stages: ['setup', 'measure', 'revise', 'handoff'],
      }),
    );
    const secret = await screen.findByTestId('mcp-revealed');
    expect(secret).toHaveTextContent('oe_the_secret');
    const config = screen.getByTestId('mcp-config');
    expect(config).toHaveTextContent('<your-token>');
    expect(config).toHaveTextContent('http://127.0.0.1:49157');
    expect(config).not.toHaveTextContent('oe_the_secret');
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(screen.queryByText('oe_the_secret')).toBeNull();
    expect(screen.getByTestId('mcp-config')).toBeInTheDocument();
  });

  it('offers four local client choices and uses the running desktop port', async () => {
    serve();
    renderPanel();
    expect(await screen.findByTestId('mcp-local-endpoint')).toHaveTextContent('http://127.0.0.1:49157/api/v1/mcp');
    expect(screen.getByTestId('mcp-workflow-stages')).toHaveTextContent('setup, measure, revise, handoff');
    const client = screen.getByRole('combobox', { name: 'AI clients (MCP)' });
    expect(screen.getByTestId('mcp-config')).toHaveTextContent('"mcpServers"');
    fireEvent.change(client, { target: { value: 'codex' } });
    expect(screen.getByTestId('mcp-config')).toHaveTextContent('[mcp_servers.gfd-qsm]');
    fireEvent.change(client, { target: { value: 'gemini' } });
    expect(screen.getByTestId('mcp-config')).toHaveTextContent('"mcpServers"');
    fireEvent.change(client, { target: { value: 'antigravity' } });
    expect(screen.getByTestId('mcp-config-location')).toHaveTextContent('~/.gemini/config/mcp_config.json');
    expect(screen.getByRole('link', { name: 'Documentation · Google Antigravity' })).toHaveAttribute(
      'href', 'https://antigravity.google/docs/mcp/',
    );
    expect(screen.getByRole('combobox', { name: 'AI clients (MCP)' })).toHaveValue('antigravity');
    expect(screen.getByRole('link', { name: 'Documentation · MCP' })).toHaveAttribute(
      'href', 'https://github.com/ArchiCAD1/GFD-QSM/blob/main/docs/api/mcp.md',
    );
  });

  it('never copies the displayed credential or a remote endpoint into Antigravity config', async () => {
    serve();
    apiPost.mockResolvedValue({ ...TOKEN, token: 'oe_example_test_fixture' });
    renderPanel();
    fireEvent.change(screen.getByRole('combobox', { name: 'AI clients (MCP)' }), { target: { value: 'antigravity' } });
    const starter = screen.getByRole('button', { name: 'Create token · Read only' });
    await waitFor(() => expect(starter).toBeEnabled());
    fireEvent.click(starter);
    expect(await screen.findByTestId('mcp-revealed')).toHaveTextContent('oe_example_test_fixture');

    fireEvent.click(screen.getByRole('button', { name: 'Copy configuration' }));
    const copied = vi.mocked(copyToClipboard).mock.calls[0]?.[0];
    expect(copied).toBeDefined();
    const entry = JSON.parse(copied ?? '').mcpServers['gfd-qsm'];
    expect(entry.env).toEqual({
      GFD_QSM_URL: 'http://127.0.0.1:49157',
      GFD_QSM_MCP_STAGES: 'setup,measure,revise,handoff',
    });
    expect(entry).not.toHaveProperty('serverUrl');
    expect(entry).not.toHaveProperty('headers');
    expect(copied).not.toMatch(/oe_example_test_fixture|<your-token>|MCP_TOKEN/);
  });

  it('creates a short-lived starter with no proposal privileges', async () => {
    serve();
    apiPost.mockResolvedValue({ ...TOKEN, token: 'oe_test_fixture' });
    renderPanel();
    const starter = screen.getByRole('button', { name: 'Create token · Read only' });
    await waitFor(() => expect(starter).toBeEnabled());
    fireEvent.click(starter);
    await waitFor(() => expect(apiPost).toHaveBeenCalledWith('/v1/mcp/tokens/', {
      name: 'Desktop MCP (read only)', expires_in_days: 30, can_propose: false, agent_role: 'reader',
      stages: ['setup', 'measure', 'revise', 'handoff'],
    }));
  });

  it('grants estimator proposals only after opt-in and never directly applies a change', async () => {
    serve();
    apiPost.mockResolvedValue({ ...TOKEN, token: 'oe_test_fixture' });
    renderPanel();
    await screen.findByText('Laptop');
    const allow = screen.getByRole('checkbox', { name: 'May propose changes' });
    expect(allow).not.toBeChecked();
    fireEvent.click(allow);
    expect(screen.getByRole('combobox', { name: 'Role' })).toHaveValue('estimator');
    fireEvent.change(screen.getByTestId('mcp-token-name'), { target: { value: 'BOQ assistant' } });
    fireEvent.click(screen.getByTestId('mcp-create-token'));
    await waitFor(() => expect(apiPost).toHaveBeenCalledWith('/v1/mcp/tokens/', {
      name: 'BOQ assistant', expires_in_days: 90, can_propose: true, agent_role: 'estimator',
      stages: ['setup', 'measure', 'revise', 'handoff'],
    }));
    expect(apiPost).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Review agent proposals' })).toHaveAttribute('href', '/ai-agents/proposals');
  });

  it('does not create a remote template or a new token from a hosted address', async () => {
    serve();
    renderPanel('https://hosted.example.com');
    await screen.findByText('Laptop');
    expect(screen.getByTestId('mcp-loopback-required')).toHaveTextContent('localhost');
    expect(screen.queryByTestId('mcp-config')).toBeNull();
    fireEvent.change(screen.getByTestId('mcp-token-name'), { target: { value: 'IDE' } });
    expect(screen.getByTestId('mcp-create-token')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Create token · Read only' })).toBeDisabled();
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('cannot create a token while MCP is switched off', async () => {
    serve({ '/v1/mcp/settings/': { enabled: false, rate_limit_per_minute: 60, endpoint_path: '/api/v1/mcp', protocol_versions: [] } });
    renderPanel();
    await screen.findByText('Laptop');
    fireEvent.change(screen.getByTestId('mcp-token-name'), { target: { value: 'IDE' } });
    expect(screen.getByTestId('mcp-create-token')).toBeDisabled();
  });

  it('switches MCP through the settings endpoint', async () => {
    serve();
    apiPut.mockResolvedValue({ enabled: false, rate_limit_per_minute: 60, endpoint_path: '/api/v1/mcp', protocol_versions: [] });
    renderPanel();
    const toggle = await screen.findByTestId('mcp-enabled');
    await waitFor(() => expect(toggle).toBeChecked());
    fireEvent.click(toggle);
    await waitFor(() => expect(apiPut).toHaveBeenCalledWith('/v1/mcp/settings/', { enabled: false }));
  });

  it('asks before revoking and then calls the revoke endpoint', async () => {
    serve();
    apiDelete.mockResolvedValue(undefined);
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Revoke Laptop' }));
    expect(apiDelete).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    const confirmButtons = Array.from(dialog.querySelectorAll('button')).filter((b) => b.textContent === 'Revoke');
    fireEvent.click(confirmButtons[confirmButtons.length - 1]!);
    await waitFor(() => expect(apiDelete).toHaveBeenCalledWith('/v1/mcp/tokens/t-1/'));
  });

  it('opens the assistant on its Changes tab to review proposals', async () => {
    serve();
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Review changes' }));
    expect(useFloatingChatStore.getState().isOpen).toBe(true);
    expect(useFloatingChatStore.getState().changesRequested).toBe(true);
  });
});
