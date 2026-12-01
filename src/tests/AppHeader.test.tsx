import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'a@b.c', role: 'publisher' }, signOut: vi.fn() }),
}));

import { AppHeader } from '../components/AppHeader';

describe('AppHeader', () => {
  const renderHeader = () =>
    render(
      <AppHeader
        activeView="article"
        isUploadOpen={false}
        isSettingsOpen={false}
        hasAssets={false}
        onToggleUpload={vi.fn()}
        onToggleSettings={vi.fn()}
      />,
    );

  it('keeps the full view title as the heading name', () => {
    renderHeader();
    expect(screen.getByRole('heading', { name: 'Contribution_Detail' })).toBeInTheDocument();
  });

  it('allows the title to break after the underscore on narrow screens', () => {
    renderHeader();
    const heading = screen.getByRole('heading', { name: 'Contribution_Detail' });
    expect(heading.querySelectorAll('wbr')).toHaveLength(1);
  });
});
