// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
/** Drive the real diagnostic menu and browser clipboard boundary, not an issue URL. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const openLink = vi.hoisted(() => vi.fn());
vi.mock('@/shared/lib/desktop', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/shared/lib/desktop')>(),
  openLink,
}));

import { BugReportMenu, MIN_DESCRIPTION_LENGTH } from './Header';

const REAL_DESCRIPTION =
  'I clicked Install on the UK JCT pack on the modules page and nothing happened.';
const writeText = vi.fn<(text: string) => Promise<void>>();
const legacyCopy = vi.fn(() => false);
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const originalExecCommand = Object.getOwnPropertyDescriptor(document, 'execCommand');

function openMenu() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter><BugReportMenu /></MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Report a bug or send feedback' }));
}

const dialog = () => within(screen.getByRole('dialog'));
const copyButton = () => dialog().getByRole('button', { name: /^Copy diagnostic/ });
const descriptionField = () => dialog().getByRole('textbox', { name: /What happened/ });
function type(text: string) {
  fireEvent.change(descriptionField(), { target: { value: text } });
}

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  legacyCopy.mockClear();
  openLink.mockClear();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  Object.defineProperty(document, 'execCommand', { configurable: true, value: legacyCopy });
});

afterEach(() => {
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  else Reflect.deleteProperty(navigator, 'clipboard');
  if (originalExecCommand) Object.defineProperty(document, 'execCommand', originalExecCommand);
  else Reflect.deleteProperty(document, 'execCommand');
});

describe('local diagnostic report', () => {
  it('waits for an explicit copy and disables it with an explanation when the draft is empty', () => {
    openMenu();
    const minimum = new RegExp(`At least ${MIN_DESCRIPTION_LENGTH} characters`, 'i');
    expect(copyButton()).toBeDisabled();
    expect(copyButton()).toHaveAccessibleName(minimum);
    expect(descriptionField()).toHaveAccessibleDescription(minimum);
    fireEvent.click(copyButton());
    expect(writeText).not.toHaveBeenCalled();
    expect(openLink).not.toHaveBeenCalled();
  });

  it('checks the trimmed minimum before copying', () => {
    openMenu();
    type('x'.repeat(MIN_DESCRIPTION_LENGTH - 1));
    expect(copyButton()).toBeDisabled();

    type(`   ${'x'.repeat(MIN_DESCRIPTION_LENGTH - 1)}   `);
    expect(copyButton()).toBeDisabled();

    type('x'.repeat(MIN_DESCRIPTION_LENGTH));
    expect(copyButton()).toBeEnabled();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies the written report only to the local clipboard', async () => {
    openMenu();
    type(REAL_DESCRIPTION);
    fireEvent.click(copyButton());

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writeText).toHaveBeenCalledTimes(1);
    const body = writeText.mock.calls[0]![0];
    expect(body).toContain(`### Description\n${REAL_DESCRIPTION}\n`);
    expect(body).not.toContain('<!--');
    expect(body).toContain('No error captured during this session');
    expect(openLink).not.toHaveBeenCalled();
  });

  it('retains the draft when both clipboard methods fail', async () => {
    writeText.mockRejectedValue(new Error('permission denied'));
    openMenu();
    type(REAL_DESCRIPTION);
    fireEvent.click(copyButton());

    await waitFor(() => expect(copyButton()).toBeEnabled());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(legacyCopy).toHaveBeenCalledExactlyOnceWith('copy');
    expect(descriptionField()).toHaveValue(REAL_DESCRIPTION);
    expect(openLink).not.toHaveBeenCalled();
  });

  it('uses a placeholder without pre-filling the draft', () => {
    openMenu();
    expect(descriptionField()).toHaveValue('');
    expect(descriptionField()).toHaveAttribute('placeholder', expect.stringMatching(/\S/));
  });

  it('leaves GFD support and local download available before writing', () => {
    openMenu();
    expect(dialog().getByRole('button', { name: /^Download log only/ })).toBeEnabled();
    const support = dialog().getByRole('button', { name: 'Help & feedback' });
    expect(support).toBeEnabled();

    type(REAL_DESCRIPTION);
    fireEvent.click(support);
    expect(openLink).toHaveBeenCalledExactlyOnceWith(
      'https://github.com/ArchiCAD1/GFD-QSM/blob/main/SUPPORT.md',
    );
    expect(writeText).not.toHaveBeenCalled();
  });
});
