import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { HeaderNewsButton } from './HeaderNewsButton';

const openLink = vi.hoisted(() => vi.fn());
vi.mock('@/shared/lib/desktop', () => ({ openLink }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, opts?: { defaultValue: string }) => opts?.defaultValue }),
}));

describe('GFD QSM source updates', () => {
  it('opens the fork history rather than an upstream newsfeed or a download', () => {
    render(<HeaderNewsButton />);
    fireEvent.click(screen.getByRole('button', { name: "What's new" }));
    expect(screen.getByText('GFD QSM on GitHub')).toBeInTheDocument();
    expect(screen.queryByText(/openconstructionerp|cookie policy/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open source updates' }));
    expect(openLink).toHaveBeenCalledWith('https://github.com/ArchiCAD1/GFD-QSM/commits/main/');
  });
});
