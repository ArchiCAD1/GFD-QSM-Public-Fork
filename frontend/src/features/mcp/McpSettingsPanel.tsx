// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP​‌‍⁠​‌‍⁠​‌‍⁠​‌‍⁠
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
/**
 * Settings → Integrations: connect an external AI client over MCP.
 *
 * One card, top to bottom in the order a person needs it: switch MCP on, create
 * a token (its secret is shown once, separately from the client templates),
 * see which tokens exist and revoke one, review the changes clients proposed,
 * read the validation findings, and check the latest tool calls.
 *
 * A client never changes data here: every write tool creates a proposal that
 * waits in the assistant's Changes view, so the "waiting" line links there.
 */
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Copy, KeyRound, ListChecks, Plug, ScrollText, Wrench, ShieldCheck, Trash2 } from 'lucide-react';
import { Badge, Button, Card, ConfirmDialog, Input } from '@/shared/ui';
import type { BadgeVariant } from '@/shared/ui';
import { copyToClipboard } from '@/shared/lib/browser';
import { GFD_REPOSITORY_URL } from '@/shared/lib/gfdBrand';
import { fmtDate } from '@/shared/lib/formatters';
import { useConfirm } from '@/shared/hooks/useConfirm';
import { useToastStore } from '@/stores/useToastStore';
import { listChatActions } from '@/features/erp-chat/actions/api';
import { useFloatingChatStore } from '@/features/erp-chat/useFloatingChat';
import {
  createMcpToken,
  getMcpSettings,
  getMcpValidation,
  listMcpCalls,
  listMcpTokens,
  listMcpTools,
  mcpKeys,
  MCP_WORKFLOW_STAGES,
  revokeMcpToken,
  updateMcpSettings,
  type McpCallOutcome,
  type McpTokenCreate,
  type McpTokenCreated,
  type McpValidationFinding,
} from './api';
import { buildDesktopClientConfig, buildDesktopToolCheck, localMcpOrigin, mcpEndpointUrl, type DesktopMcpClient } from './mcpClientConfig';

const EXPIRY_CHOICES = [30, 90, 365] as const;
const RATE_MIN = 1;
const RATE_MAX = 600;

const OUTCOME_VARIANT: Record<McpCallOutcome, BadgeVariant> = {
  ok: 'success',
  error: 'error',
  denied: 'warning',
  rate_limited: 'warning',
};

const SEVERITY_VARIANT: Record<string, BadgeVariant> = {
  error: 'error',
  warning: 'warning',
  info: 'blue',
};

function fmtDateTime(value: string | null): string {
  if (!value) return '';
  return fmtDate(value, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export interface McpSettingsPanelProps {
  /** Origin the client should call; defaults to the page's own origin. */
  origin?: string;
}

export function McpSettingsPanel({ origin }: McpSettingsPanelProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);
  const openChanges = useFloatingChatStore((s) => s.openChanges);
  const { confirm, ...confirmProps } = useConfirm();
  const serverOrigin = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');

  const [tokenName, setTokenName] = useState('');
  const [expiryDays, setExpiryDays] = useState<number>(90);
  const [canPropose, setCanPropose] = useState(false);
  const [proposalRole, setProposalRole] = useState<'estimator' | 'coordinator'>('estimator');
  const [desktopClient, setDesktopClient] = useState<DesktopMcpClient>('claude');
  const [revealed, setRevealed] = useState<McpTokenCreated | null>(null);
  const [rateDraft, setRateDraft] = useState<string | null>(null);

  const settingsQ = useQuery({ queryKey: mcpKeys.settings, queryFn: getMcpSettings });
  const tokensQ = useQuery({ queryKey: mcpKeys.tokens, queryFn: listMcpTokens });
  const callsQ = useQuery({ queryKey: mcpKeys.calls, queryFn: () => listMcpCalls(25) });
  const validationQ = useQuery({ queryKey: mcpKeys.validation, queryFn: getMcpValidation });
  const toolsQ = useQuery({ queryKey: mcpKeys.tools, queryFn: listMcpTools });
  const pendingQ = useQuery({
    queryKey: mcpKeys.pending,
    queryFn: () => listChatActions({ source: 'mcp', status: 'proposed', limit: 1 }),
  });

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: mcpKeys.all });
  };

  const saveSettings = useMutation({
    mutationFn: updateMcpSettings,
    onSuccess: (data) => {
      qc.setQueryData(mcpKeys.settings, data);
      setRateDraft(null);
      void qc.invalidateQueries({ queryKey: mcpKeys.validation });
    },
    onError: () => {
      addToast({ type: 'error', title: t('mcp.save_failed', { defaultValue: 'Could not save the MCP settings' }) });
    },
  });

  const createToken = useMutation({
    mutationFn: async (body: McpTokenCreate) => {
      // Keep the one-time secret out of the React Query mutation result/cache.
      setRevealed(null);
      setRevealed(await createMcpToken(body));
    },
    onSuccess: () => {
      setTokenName('');
      setCanPropose(false);
      setProposalRole('estimator');
      refreshAll();
    },
    onError: () => {
      addToast({ type: 'error', title: t('mcp.token_create_failed', { defaultValue: 'Could not create the token' }) });
    },
  });

  const revokeToken = useMutation({
    mutationFn: (id: string) => revokeMcpToken(id),
    onSuccess: (_data, id) => {
      if (revealed?.id === id) setRevealed(null);
      addToast({ type: 'success', title: t('mcp.token_revoked', { defaultValue: 'Token revoked' }) });
      refreshAll();
    },
    onError: () => {
      addToast({ type: 'error', title: t('mcp.token_revoke_failed', { defaultValue: 'Could not revoke the token' }) });
    },
  });

  const settings = settingsQ.data;
  const enabled = settings?.enabled ?? false;
  const activeTokens = useMemo(() => (tokensQ.data ?? []).filter((tk) => tk.is_active), [tokensQ.data]);
  const pendingCount = pendingQ.data?.counts.proposed ?? 0;
  const localOrigin = localMcpOrigin(serverOrigin);
  const config = localOrigin ? buildDesktopClientConfig(desktopClient, localOrigin) : '';
  const issueToken = (name: string, days: number, proposals: boolean) => {
    if (!enabled || !localOrigin || !name || createToken.isPending) return;
    createToken.mutate({
      name,
      expires_in_days: days,
      can_propose: proposals,
      agent_role: proposals ? proposalRole : 'reader',
      stages: [...MCP_WORKFLOW_STAGES],
    });
  };
  const rateValue = rateDraft ?? String(settings?.rate_limit_per_minute ?? 60);
  const rateNumber = Number(rateValue);
  const rateValid = Number.isInteger(rateNumber) && rateNumber >= RATE_MIN && rateNumber <= RATE_MAX;

  const copy = async (text: string) => {
    const ok = await copyToClipboard(text);
    addToast({
      type: ok ? 'success' : 'error',
      title: ok
        ? t('mcp.copied', { defaultValue: 'Copied to the clipboard' })
        : t('mcp.copy_failed', { defaultValue: 'Could not copy; select the text and copy it by hand' }),
    });
  };

  const askRevoke = async (id: string, name: string) => {
    const ok = await confirm({
      title: t('mcp.revoke_title', { defaultValue: 'Revoke this token?' }),
      message: t('mcp.revoke_message', {
        defaultValue: 'Clients using "{{name}}" lose access at once. This cannot be undone.',
        name,
      }),
      confirmLabel: t('mcp.revoke', { defaultValue: 'Revoke' }),
      variant: 'danger',
    });
    if (ok) revokeToken.mutate(id);
  };

  const findingText = (f: McpValidationFinding) =>
    t(`mcp.validation.${f.rule_id.replace(/^mcp\./, '')}`, {
      defaultValue: f.message,
      ...(f.params as Record<string, unknown>),
    });

  return (
    <Card padding="md" data-testid="mcp-settings">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-lg bg-oe-blue/10 p-2 text-oe-blue">
          <Bot size={20} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="oe-section-title">
            {t('mcp.title', { defaultValue: 'AI clients (MCP)' })}
          </h3>
          <p className="mt-0.5 text-sm text-content-secondary">
            {t('mcp.intro', {
              defaultValue:
                'Let a desktop assistant or IDE read your projects with your permissions. Changes it suggests wait for you to apply them.',
            })}
          </p>
          <a href="/ai-agents/proposals" className="mt-1 inline-block text-sm font-medium text-oe-blue hover:underline" data-testid="mcp-proposals-link">
            {t('mcp.review_proposals', { defaultValue: 'Review agent proposals' })}
          </a>
        </div>
      </div>

      {/* 1. Switch and rate limit */}
      <section className="mt-5 flex flex-wrap items-end gap-4" aria-labelledby="mcp-access-heading">
        <h4 id="mcp-access-heading" className="sr-only">
          {t('mcp.access_heading', { defaultValue: 'Access' })}
        </h4>
        <label className="flex items-center gap-2 text-sm text-content-primary">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={enabled}
            disabled={!settings || saveSettings.isPending}
            onChange={(e) => saveSettings.mutate({ enabled: e.target.checked })}
            data-testid="mcp-enabled"
          />
          {t('mcp.enable', { defaultValue: 'Allow AI clients to connect' })}
        </label>
        <div className="w-44">
          <Input
            type="number"
            min={RATE_MIN}
            max={RATE_MAX}
            label={t('mcp.rate_limit', { defaultValue: 'Tool calls per minute' })}
            value={rateValue}
            onChange={(e) => setRateDraft(e.target.value)}
            error={
              rateValid
                ? undefined
                : t('mcp.rate_limit_range', {
                    defaultValue: 'Between {{min}} and {{max}}',
                    min: RATE_MIN,
                    max: RATE_MAX,
                  })
            }
            data-testid="mcp-rate"
          />
        </div>
        {rateDraft !== null && (
          <Button
            size="sm"
            variant="secondary"
            disabled={!rateValid}
            loading={saveSettings.isPending}
            onClick={() => saveSettings.mutate({ rate_limit_per_minute: rateNumber })}
          >
            {t('mcp.save', { defaultValue: 'Save' })}
          </Button>
        )}
      </section>

      <section className="mt-6 space-y-2" aria-labelledby="mcp-desktop-heading">
        <h4 id="mcp-desktop-heading" className="oe-card-title">
          {t('mcp.gfd_desktop_heading', { defaultValue: 'Connect a local AI client' })}
        </h4>
        <p className="text-sm text-content-secondary">
          {t('mcp.gfd_desktop_intro', {
            defaultValue:
              'Run GFD QSM and the client on the same computer with Node.js 18 or newer and the GFD QSM source checkout. The client uses its own model account; GFD QSM supplies no provider API key or public endpoint. The local connection does not mean your client processes model requests locally.',
          })}
        </p>
        <p className="text-sm text-content-secondary">
          {t('mcp.gfd_stages', { defaultValue: 'Tool stages requested:' })}{' '}
          <code dir="ltr" data-testid="mcp-workflow-stages">{MCP_WORKFLOW_STAGES.join(', ')}</code>.
          {' '}
          {t('mcp.gfd_scope_hint', {
            defaultValue:
              'Tools remain subject to the token, your project access and enabled modules. Proposals never apply automatically.',
          })}
        </p>
        <a
          href={`${GFD_REPOSITORY_URL}/blob/main/docs/api/mcp.md`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block text-sm font-medium text-oe-blue hover:underline"
        >
          {t('mcp.gfd_setup_guide', { defaultValue: 'Read the local setup guide' })}
        </a>
        <p className="text-xs text-content-secondary" data-testid="mcp-external-platform-note">
          {t('mcp.gfd_external_platforms', {
            defaultValue: 'External MCP setup does not require Apple Intelligence or a specific macOS version. On Mac, Windows, or Linux, choose a client that supports local MCP on your operating system.',
          })}
        </p>
        <details className="rounded border border-border-light px-3 py-2" data-testid="mcp-apple-local-pilot">
          <summary className="cursor-pointer text-sm font-medium text-content-primary">
            {t('mcp.gfd_apple_title', { defaultValue: 'Apple Intelligence on Mac (source pilot)' })}
          </summary>
          <p className="mt-2 text-sm text-content-secondary">
            {t('mcp.gfd_apple_intro', {
              defaultValue:
                'This optional source pilot uses the on-device model on supported Apple silicon. If you are on macOS 27.3, Apple Intelligence must still be available and enabled. GFD QSM calculates the measurement and leaves it pending for review. No model API key is needed. The pilot is not built into the installer, and iPad and iPhone are roadmap only.',
            })}
          </p>
          <div className="mt-2 flex flex-wrap gap-4 text-sm font-medium text-oe-blue">
            <a
              href={`${GFD_REPOSITORY_URL}/blob/main/packages/apple-intelligence/README.md`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              {t('mcp.gfd_apple_setup', { defaultValue: 'Mac pilot setup' })}
            </a>
            <a
              href={`${GFD_REPOSITORY_URL}/blob/main/docs/apple-platform-support.md`}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              {t('mcp.gfd_apple_roadmap', { defaultValue: 'iPad and iPhone roadmap' })}
            </a>
          </div>
        </details>
        {localOrigin ? (
          <>
            <p className="text-sm text-content-secondary">
              {t('mcp.gfd_local_endpoint', { defaultValue: 'This running instance:' })}{' '}
              <code dir="ltr" data-testid="mcp-local-endpoint">{mcpEndpointUrl(localOrigin)}</code>.
              {' '}
              {t('mcp.gfd_port_hint', { defaultValue: 'If the desktop app changes ports after restart, copy a fresh template.' })}
            </p>
            <label className="flex flex-wrap items-center gap-2 text-sm text-content-primary">
              {t('mcp.gfd_client_label', { defaultValue: 'AI client' })}
              <select className="oe-select" value={desktopClient} onChange={(e) => setDesktopClient(e.target.value as DesktopMcpClient)}>
                <option value="claude">Claude Desktop</option>
                <option value="codex">Codex desktop</option>
                <option value="gemini">Gemini CLI</option>
                <option value="antigravity">Google Antigravity</option>
              </select>
            </label>
            {desktopClient === 'antigravity' ? (
              <>
                <p className="text-xs text-content-secondary">
                  {t('mcp.gfd_antigravity_location', {
                    defaultValue:
                      'In the locally running Google Antigravity App, IDE, or CLI, merge the entry into mcpServers in your personal ~/.gemini/config/mcp_config.json. Replace the checkout path, reload your local client and confirm gfd-qsm is listed. This does not connect ordinary Gemini web chat, Antigravity Remote Agents, or a remote MCP server.',
                  })}
                  {' '}
                  <a
                    href="https://antigravity.google/docs/mcp/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-oe-blue hover:underline"
                  >
                    {t('mcp.gfd_antigravity_guide', { defaultValue: 'Google Antigravity MCP guide' })}
                  </a>
                </p>
                <p className="text-xs text-content-secondary">
                  {t('mcp.gfd_antigravity_token_setup', {
                    defaultValue:
                      'The template contains no token. Supply GFD_QSM_MCP_TOKEN privately to the bridge process through its environment or use a private launcher from the local setup guide. If the desktop client does not inherit the secret, use the launcher; do not put the token into mcp_config.json. Use the absolute path to node if needed.',
                  })}
                </p>
              </>
            ) : (
              <>
                <p className="text-xs text-content-secondary">
                  {desktopClient === 'claude'
                    ? t('mcp.gfd_claude_location', { defaultValue: 'Merge the entry into the mcpServers section of your personal claude_desktop_config.json, then restart Claude Desktop.' })
                    : desktopClient === 'codex'
                      ? t('mcp.gfd_codex_location', { defaultValue: 'Add this section to your personal ~/.codex/config.toml (not a project config), then reload Codex.' })
                      : t('mcp.gfd_gemini_location', { defaultValue: 'Merge the entry into the mcpServers section of your personal ~/.gemini/settings.json, then restart Gemini CLI.' })}
                </p>
                <p className="text-xs text-content-secondary">
                  {t('mcp.gfd_template_hint', {
                    defaultValue:
                      'Replace the checkout path with its absolute location and the token placeholder with your MCP token, only in your private client settings. Do not paste the token into chat, logs, or a repository. Use the absolute path to node if the client cannot find it.',
                  })}
                </p>
              </>
            )}
            <pre className="max-h-56 overflow-auto rounded bg-surface-secondary p-2 text-xs" dir="ltr" data-testid="mcp-config">
              {config}
            </pre>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon={<Copy size={14} />} onClick={() => void copy(config)}>
                {t('mcp.gfd_copy_template', { defaultValue: 'Copy configuration template' })}
              </Button>
              <Button size="sm" variant="ghost" icon={<Copy size={14} />} onClick={() => void copy(buildDesktopToolCheck(localOrigin))}>
                {t('mcp.gfd_copy_tool_check', { defaultValue: 'Copy tool-list check' })}
              </Button>
            </div>
            <p className="text-xs text-content-secondary">
              {t('mcp.gfd_check_hint', { defaultValue: 'Before running the tool-list check, set OCERP_MCP_TOKEN privately in the terminal environment. The copied command contains no token.' })}
            </p>
          </>
        ) : (
          <p className="text-sm text-content-secondary" role="status">
            {t('mcp.gfd_local_only', {
              defaultValue: 'Open the GFD QSM instance running on this computer to get its local address. Remote addresses are not supported by this setup.',
            })}
          </p>
        )}
      </section>

      {/* 2. Create a token */}
      <section className="mt-6" aria-labelledby="mcp-new-token-heading">
        <h4 id="mcp-new-token-heading" className="oe-card-title flex items-center gap-2">
          <KeyRound size={14} aria-hidden="true" />
          {t('mcp.new_token', { defaultValue: 'New token' })}
        </h4>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={!enabled || !localOrigin || createToken.isPending}
            onClick={() => issueToken('Desktop MCP (read only)', 30, false)}
          >
            {t('mcp.gfd_starter_token', { defaultValue: 'Create read-only starter token' })}
          </Button>
          <span className="text-xs text-content-secondary">
            {t('mcp.gfd_starter_hint', { defaultValue: '30 days, all four tool stages, no proposals.' })}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <div className="w-56">
            <Input
              label={t('mcp.token_name', { defaultValue: 'Name' })}
              placeholder={t('mcp.token_name_placeholder', { defaultValue: 'e.g. Laptop assistant' })}
              value={tokenName}
              maxLength={255}
              onChange={(e) => setTokenName(e.target.value)}
              data-testid="mcp-token-name"
            />
          </div>
          <label className="flex flex-col text-xs text-content-secondary">
            {t('mcp.expires_in', { defaultValue: 'Expires after' })}
            <select
              className="mt-1 oe-select"
              value={expiryDays}
              onChange={(e) => setExpiryDays(Number(e.target.value))}
            >
              {EXPIRY_CHOICES.map((d) => (
                <option key={d} value={d}>
                  {t('mcp.days', { defaultValue: '{{days}} days', days: d })}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 pb-1.5 text-sm text-content-primary">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={canPropose}
              onChange={(e) => setCanPropose(e.target.checked)}
            />
            {t('mcp.can_propose', { defaultValue: 'May propose changes' })}
          </label>
          {canPropose && (
            <label className="flex flex-col text-xs text-content-secondary">
              {t('mcp.gfd_proposal_role', { defaultValue: 'Proposal scope' })}
              <select
                className="mt-1 oe-select"
                value={proposalRole}
                onChange={(e) => setProposalRole(e.target.value === 'coordinator' ? 'coordinator' : 'estimator')}
              >
                <option value="estimator">
                  {t('mcp.gfd_estimator_role', { defaultValue: 'Estimator (BOQ, takeoff, BIM and costs)' })}
                </option>
                <option value="coordinator">
                  {t('mcp.gfd_coordinator_role', { defaultValue: 'Coordinator (all proposals your permissions allow)' })}
                </option>
              </select>
            </label>
          )}
          <Button
            size="sm"
            icon={<Plug size={14} />}
            disabled={!enabled || !localOrigin || !tokenName.trim()}
            loading={createToken.isPending}
            onClick={() => issueToken(tokenName.trim(), expiryDays, canPropose)}
            data-testid="mcp-create-token"
          >
            {t('mcp.create_token', { defaultValue: 'Create token' })}
          </Button>
        </div>
        {!enabled && (
          <p className="mt-2 text-xs text-content-tertiary">
            {t('mcp.enable_first', { defaultValue: 'Allow AI clients to connect first.' })}
          </p>
        )}

        {revealed && (
          <div className="mt-4 rounded-lg border border-oe-blue/30 bg-oe-blue/[0.04] p-3" data-testid="mcp-revealed">
            <p className="text-sm font-medium text-content-primary">
              {t('mcp.token_once', { defaultValue: 'Copy the token now. It is shown only once.' })}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-surface-secondary px-2 py-1 text-xs" dir="ltr">
                {revealed.token}
              </code>
              <Button size="sm" variant="ghost" icon={<Copy size={14} />} onClick={() => void copy(revealed.token)}>
                {t('mcp.copy', { defaultValue: 'Copy' })}
              </Button>
            </div>
            <Button size="sm" variant="ghost" className="mt-2" onClick={() => setRevealed(null)}>
              {t('mcp.gfd_hide_token', { defaultValue: 'Hide token' })}
            </Button>
          </div>
        )}
      </section>

      {/* 3. Existing tokens */}
      <section className="mt-6" aria-labelledby="mcp-tokens-heading">
        <h4 id="mcp-tokens-heading" className="oe-card-title">
          {t('mcp.tokens', { defaultValue: 'Tokens' })}
        </h4>
        {(tokensQ.data ?? []).length === 0 ? (
          <p className="mt-1 text-sm text-content-tertiary">
            {t('mcp.no_tokens', { defaultValue: 'No tokens yet.' })}
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-border rounded-lg border border-border" data-testid="mcp-token-list">
            {(tokensQ.data ?? []).map((tk) => (
              <li key={tk.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className="font-medium text-content-primary">{tk.name}</span>
                <code className="text-xs text-content-tertiary" dir="ltr">
                  {tk.key_prefix}…
                </code>
                <Badge size="sm" variant={tk.can_propose ? 'purple' : 'neutral'}>
                  {tk.can_propose
                    ? t('mcp.scope_propose', { defaultValue: 'Read and propose' })
                    : t('mcp.scope_read', { defaultValue: 'Read only' })}
                </Badge>
                {!tk.is_active && (
                  <Badge size="sm" variant="error">
                    {t('mcp.revoked', { defaultValue: 'Revoked' })}
                  </Badge>
                )}
                <span className="text-xs text-content-tertiary">
                  {tk.last_used_at
                    ? t('mcp.last_used', { defaultValue: 'Last used {{when}}', when: fmtDateTime(tk.last_used_at) })
                    : t('mcp.never_used', { defaultValue: 'Never used' })}
                  {tk.expires_at &&
                    ` · ${t('mcp.expires', { defaultValue: 'expires {{when}}', when: fmtDate(tk.expires_at) })}`}
                </span>
                {tk.is_active && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ms-auto"
                    icon={<Trash2 size={14} />}
                    onClick={() => void askRevoke(tk.id, tk.name)}
                    aria-label={t('mcp.revoke_named', { defaultValue: 'Revoke {{name}}', name: tk.name })}
                  >
                    {t('mcp.revoke', { defaultValue: 'Revoke' })}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-xs text-content-tertiary">
          {t('mcp.active_count', { defaultValue: 'Active: {{n}}', n: activeTokens.length })}
        </p>
      </section>

      {/* 4. Proposals waiting for review */}
      <section className="mt-6 flex flex-wrap items-center gap-3" aria-labelledby="mcp-review-heading">
        <h4 id="mcp-review-heading" className="oe-card-title flex items-center gap-2">
          <ListChecks size={14} aria-hidden="true" />
          {t('mcp.proposals', { defaultValue: 'Proposed changes' })}
        </h4>
        <span className="text-sm text-content-secondary" data-testid="mcp-pending">
          {t('mcp.pending', { defaultValue: 'Waiting for your review: {{n}}', n: pendingCount })}
        </span>
        <Button size="sm" variant="secondary" onClick={openChanges}>
          {t('mcp.review', { defaultValue: 'Review changes' })}
        </Button>
      </section>

      {/* 5. Validation */}
      <section className="mt-6" aria-labelledby="mcp-validation-heading">
        <h4 id="mcp-validation-heading" className="oe-card-title flex items-center gap-2">
          <ShieldCheck size={14} aria-hidden="true" />
          {t('mcp.checks', { defaultValue: 'Checks' })}
        </h4>
        {(validationQ.data?.findings ?? []).length === 0 ? (
          <p className="mt-1 text-sm text-content-secondary" data-testid="mcp-checks-ok">
            {t('mcp.checks_ok', { defaultValue: 'No problems found.' })}
          </p>
        ) : (
          <ul className="mt-2 space-y-1" data-testid="mcp-findings">
            {(validationQ.data?.findings ?? []).map((f, i) => (
              <li key={`${f.rule_id}-${f.element_ref ?? i}`} className="flex items-start gap-2 text-sm">
                <Badge size="sm" dot variant={SEVERITY_VARIANT[f.severity] ?? 'neutral'}>
                  {t(`mcp.severity.${f.severity}`, { defaultValue: f.severity })}
                </Badge>
                <span className="text-content-primary">{findingText(f)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 6. Recent tool calls */}
      <section className="mt-6" aria-labelledby="mcp-calls-heading">
        <h4 id="mcp-calls-heading" className="oe-card-title flex items-center gap-2">
          <ScrollText size={14} aria-hidden="true" />
          {t('mcp.recent_calls', { defaultValue: 'Recent tool calls' })}
        </h4>
        {(callsQ.data ?? []).length === 0 ? (
          <p className="mt-1 text-sm text-content-tertiary">
            {t('mcp.no_calls', { defaultValue: 'No calls yet.' })}
          </p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="oe-table oe-table-compact" data-testid="mcp-calls">
              <thead>
                <tr>
                  <th>{t('mcp.col_time', { defaultValue: 'Time' })}</th>
                  <th>{t('mcp.col_tool', { defaultValue: 'Tool' })}</th>
                  <th>
                    {t('mcp.col_outcome', { defaultValue: 'Outcome' })}
                  </th>
                  <th className="text-end">{t('mcp.col_duration', { defaultValue: 'Duration' })}</th>
                </tr>
              </thead>
              <tbody>
                {(callsQ.data ?? []).map((c) => (
                  <tr key={c.id}>
                    <td className="text-content-secondary">{fmtDateTime(c.created_at)}</td>
                    <td dir="ltr">
                      <code className="text-xs">{c.tool}</code>
                    </td>
                    <td>
                      <Badge size="sm" variant={OUTCOME_VARIANT[c.outcome] ?? 'neutral'}>
                        {t(`mcp.outcome.${c.outcome}`, { defaultValue: c.outcome })}
                      </Badge>
                    </td>
                    <td className="text-end text-content-secondary">
                      {c.duration_ms != null
                        ? t('mcp.duration_ms', { defaultValue: '{{ms}} ms', ms: c.duration_ms })
                        : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-6" aria-labelledby="mcp-tools-heading">
        <h4 id="mcp-tools-heading" className="oe-card-title flex items-center gap-2">
          <Wrench size={16} aria-hidden />
          {t('mcp.tools_heading', { defaultValue: 'Available tools' })}
        </h4>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2" data-testid="mcp-tools">
          {(toolsQ.data ?? []).map((tool) => (
            <li key={tool.name} className="flex min-w-0 items-center gap-2 text-xs" title={tool.description}>
              <code className="truncate" dir="ltr">
                {tool.name}
              </code>
              <Badge size="sm" variant={tool.kind === 'read' ? 'neutral' : 'blue'}>
                {tool.kind === 'read'
                  ? t('mcp.tool_kind_read', { defaultValue: 'Read' })
                  : t('mcp.tool_kind_propose', { defaultValue: 'Proposal' })}
              </Badge>
              {tool.stage && (
                <Badge size="sm" variant="neutral">{tool.stage}</Badge>
              )}
              {!tool.available && (
                <Badge size="sm" variant="warning">
                  {t('mcp.tool_module_off', { defaultValue: 'Module off' })}
                </Badge>
              )}
            </li>
          ))}
        </ul>
      </section>

      <ConfirmDialog {...confirmProps} />
    </Card>
  );
}
