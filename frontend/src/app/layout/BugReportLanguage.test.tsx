// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
/**
 * The report copied to the local clipboard uses stable English scaffolding,
 * whatever language the menu uses. Mark every translated string to prove
 * nothing from the UI spills into the copied text.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type React from 'react';

const clipboard = vi.hoisted(() => vi.fn<(report: string) => Promise<boolean>>());
vi.mock('@/shared/lib/browser', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/shared/lib/browser')>(),
  copyToClipboard: clipboard,
}));

const { TRANSLATED } = vi.hoisted(() => ({ TRANSLATED: 'traduccion-de-la-interfaz' }));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => `${TRANSLATED}:${key}`,
    i18n: { language: 'es', changeLanguage: vi.fn() },
  }),
  Trans: ({ children }: { children: React.ReactNode }) => children,
  initReactI18next: { type: '3rdParty', init: () => {} },
  I18nextProvider: ({ children }: { children: React.ReactNode }) => children,
}));

import { BugReportMenu, MIN_DESCRIPTION_LENGTH } from './Header';

/** What a Spanish-speaking reporter would have written into the field. */
const REPORTER_WORDS =
  'Pulse Instalar en un modulo y la pagina se quedo vacia, sin ningun mensaje.';

async function copyReport(lang: string | null = 'es', text = REPORTER_WORDS): Promise<string> {
  window.history.replaceState({}, '', '/modules?session=not-for-sharing');
  if (lang !== null) document.documentElement.lang = lang;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BugReportMenu />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: `${TRANSLATED}:bug.menu_title` }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByRole('textbox'), { target: { value: text } });
  expect(text.trim().length).toBeGreaterThanOrEqual(MIN_DESCRIPTION_LENGTH);
  fireEvent.click(dialog.getByRole('button', {
    name: new RegExp(`${TRANSLATED}:bim\\.geometry_copy_diagnostic`),
  }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(clipboard).toHaveBeenCalledTimes(1);
  return clipboard.mock.calls[0]![0];
}

beforeEach(() => {
  clipboard.mockReset().mockResolvedValue(true);
  document.documentElement.lang = '';
});

afterEach(() => {
  window.history.replaceState({}, '', '/');
  document.documentElement.lang = '';
});

describe('locally copied diagnostic from a translated menu', () => {
  it('titles the local report in English and names the screen it came from', async () => {
    const title = (await copyReport()).split('\n')[0];

    // The exact line that arrived in Spanish, and the surface it names.
    expect(title).toBe('[Modules] Bug report from in-app menu');
    expect(title).not.toContain(TRANSLATED);
  });

  it('says in English that a quiet session captured no error', async () => {
    const body = await copyReport();

    // A session with nothing wrong in it is the case that produced the
    // report this test exists for: the marker is all a reader gets, so it
    // has to be a marker they can read.
    expect(body).toContain('_No error captured during this session._');
    expect(body).not.toContain(TRANSLATED);
  });

  it('keeps the scaffolding of the body English', async () => {
    const body = await copyReport();

    expect(body).toContain('### Description');
    expect(body).toContain('### Environment');
    expect(body).toContain('### Last error captured');
    expect(body).toContain('- Component: Modules');
    expect(body).toContain('- Page: /modules\n');
    expect(body).not.toContain('not-for-sharing');
  });

  it('copies the reporter’s own words untouched, in their own language', async () => {
    const body = await copyReport();

    // Not translated, not scrubbed, not summarised. This is the half of the
    // payload that is data rather than ours to word.
    expect(body).toContain(`### Description\n${REPORTER_WORDS}\n`);
  });

  it('records the language the app was running in', async () => {
    const body = await copyReport();

    // Absent from the report that prompted this, and the reason its language
    // had to be inferred from the reporter prose rather than read off a line.
    expect(body).toContain('- UI locale: es');
  });

  it('preserves a full non-Latin description without requiring URL encoding', async () => {
    const words = `  ${'計測の途中で画面が止まりました。'.repeat(120)}  `;
    const body = await copyReport('ja', words);
    expect(body).toContain(`### Description\n${words}\n`);
    expect(body).not.toContain('truncated');
  });

  it('names the browser language when the document attribute is unset', async () => {
    // The attribute belongs to App.tsx. If it ever stops being set, the line
    // has to fall back to the browser locale rather than emit an empty value,
    // which would read as though the question had not been asked.
    const body = await copyReport(null);

    expect(body).toMatch(/- UI locale: \S+/);
    expect(body).not.toContain('- UI locale: unknown');
  });
});
