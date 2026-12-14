// @vitest-environment happy-dom
import type { ComponentProps } from 'react';

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/admin' }));
vi.mock('next/link', () => ({
  default: ({ prefetch, ...props }: ComponentProps<'a'> & { prefetch?: boolean }) => (
    <a {...props} data-prefetch={prefetch === false ? 'false' : 'enabled'} />
  ),
}));
vi.mock('@/components/painel/icons', () => ({ Icon: () => null }));

import { AdminNav } from './admin-nav';

afterEach(cleanup);

describe('AdminNav', () => {
  it('does not prefetch the ten server-rendered console pages', () => {
    render(<AdminNav />);

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(10);
    expect(screen.getByRole('link', { name: 'Suporte' }).getAttribute('href')).toBe(
      '/admin/suporte',
    );
    for (const link of links) expect(link.getAttribute('data-prefetch')).toBe('false');
  });

  it('exposes the feedback queue in the console navigation', () => {
    render(<AdminNav />);

    expect(screen.getByRole('link', { name: 'Feedbacks' }).getAttribute('href')).toBe(
      '/admin/feedbacks',
    );
  });
});
