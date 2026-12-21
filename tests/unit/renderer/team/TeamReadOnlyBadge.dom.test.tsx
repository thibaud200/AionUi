import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? _key,
  }),
}));

import TeamReadOnlyBadge from '@/renderer/pages/team/components/TeamReadOnlyBadge';

describe('TeamReadOnlyBadge', () => {
  it('names a read-only team by default', () => {
    render(<TeamReadOnlyBadge />);
    expect(screen.getByTestId('team-read-only-badge').textContent).toBe('Read-only');
  });

  it('names a review-only member and explains it on hover', async () => {
    render(<TeamReadOnlyBadge reviewOnly />);
    const badge = screen.getByTestId('team-read-only-badge');
    expect(badge.textContent).toBe('Review only');
    fireEvent.mouseEnter(badge);
    await waitFor(() => expect(screen.getByText(/the Leader's mode does not change it/)).toBeTruthy());
  });
});
