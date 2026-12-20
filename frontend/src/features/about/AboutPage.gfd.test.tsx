import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AboutPage } from './AboutPage';

describe('GFD QSM About', () => {
  it('shows company identity, fork resources, and the license and attribution notices', () => {
    render(<main><AboutPage /></main>);
    // The AppLayout owns the sole main landmark and page spacing.
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1 }));
    expect(screen.getByText('Gerardo Faustin Designs Limited')).toBeInTheDocument();
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(6);
    const repo = 'https://github.com/ArchiCAD1/GFD-QSM';
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      repo,
      repo + '/blob/main/docs/README.md',
      repo + '/blob/main/docs/getting-started.md',
      repo + '/blob/main/SUPPORT.md',
      repo + '/blob/main/LICENSE',
      repo + '/blob/main/NOTICE',
    ]);
    expect(screen.queryByText(/OpenConstructionERP|DataDrivenConstruction/)).not.toBeInTheDocument();
  });
});
