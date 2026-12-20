// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
/** Verify that evaluation diagnostics stay local unless deliberately shared. */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const openLink = vi.hoisted(() => vi.fn());
const copyReport = vi.hoisted(() => vi.fn().mockResolvedValue(true));
vi.mock('@/shared/lib/browser', async (importOriginal) => ({ ...await importOriginal<typeof import('@/shared/lib/browser')>(), copyToClipboard: copyReport }));
const networkOnly = vi.hoisted(() => ({ value: false }));

vi.mock('@/shared/lib/desktop', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib/desktop')>();
  return { ...actual, openLink };
});

vi.mock('@/shared/lib/errorLogger', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/lib/errorLogger')>();
  return { ...actual, isLastErrorNetworkOnly: () => networkOnly.value };
});

import { BugReportMenu } from './Header';

const REAL_DESCRIPTION =
  'I clicked Install on the UK JCT pack on the modules page and nothing happened.';

function openMenu() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BugReportMenu />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByLabelText('Report a bug or send feedback'));
  fireEvent.change(screen.getByLabelText(/What happened/), { target: { value: REAL_DESCRIPTION } });
}

const channel = (label: string) => screen.getByText(label).closest('button') as HTMLButtonElement;

describe('bug menu channels', () => {
  beforeEach(() => {
    openLink.mockClear();
    copyReport.mockClear();
    networkOnly.value = false;
  });

  it('opens only the GFD QSM support guide, without packing the report into its URL', () => {
    openMenu();
    fireEvent.click(channel('GFD QSM support'));
    expect(openLink).toHaveBeenCalledExactlyOnceWith(
      'https://github.com/ArchiCAD1/GFD-QSM/blob/main/SUPPORT.md',
    );
  });

  it('copies diagnostic text locally without opening a website or email client', () => {
    openMenu();
    fireEvent.click(channel('Copy diagnostic report'));
    expect(copyReport).toHaveBeenCalledWith(expect.stringContaining(REAL_DESCRIPTION));
    expect(openLink).not.toHaveBeenCalled();
  });

  it('keeps support available while the network banner is visible', () => {
    networkOnly.value = true;
    openMenu();
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.click(channel('GFD QSM support'));
    expect(openLink).toHaveBeenCalledTimes(1);
  });
});
