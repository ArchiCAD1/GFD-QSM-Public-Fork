// DDC-CWICR-OE: DataDrivenConstruction · OpenConstructionERP
// Copyright (c) 2026 Artem Boiko / DataDrivenConstruction
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DemoHeavyNotice, DemoScopeNotice } from './DemoScopeNotice';
import type { DemoScope } from '@/shared/lib/useDemoScope';

function scope(over: Partial<DemoScope>): DemoScope {
  return {
    demoMode: true,
    profile: null,
    project: { id: 'london', name: 'Halesworth House' },
    projectId: 'london',
    showAll: false,
    setShowAll: vi.fn(),
    ...over,
  };
}

describe('DemoScopeNotice', () => {
  it('says the list is the open demo only, and offers every demo project', () => {
    const s = scope({});
    render(<DemoScopeNotice scope={s} />);
    expect(screen.getByTestId('demo-scope-notice').getAttribute('data-scope')).toBe('demo');
    expect(screen.getByTestId('demo-scope-notice').textContent).toContain('Halesworth House');
    fireEvent.click(screen.getByTestId('demo-scope-toggle'));
    expect(s.setShowAll).toHaveBeenCalledWith(true);
  });

  it('offers the way back once every project is shown', () => {
    const s = scope({ projectId: null, showAll: true });
    render(<DemoScopeNotice scope={s} />);
    expect(screen.getByTestId('demo-scope-notice').getAttribute('data-scope')).toBe('all');
    fireEvent.click(screen.getByTestId('demo-scope-toggle'));
    expect(s.setShowAll).toHaveBeenCalledWith(false);
  });

  it('offers the fork source setup instead of an installer when a demo feature is disabled', () => {
    render(<DemoHeavyNotice />);
    expect(screen.getByRole('note')).toHaveTextContent('3D and CAD features are off on the online demo');
    expect(screen.getByRole('link', { name: 'Getting started' })).toHaveAttribute(
      'href',
      'https://github.com/ArchiCAD1/GFD-QSM/blob/main/docs/getting-started.md',
    );
  });

  it('renders nothing outside a demo', () => {
    const { container } = render(<DemoScopeNotice scope={scope({ demoMode: false })} />);
    expect(container.innerHTML).toBe('');
  });
});
