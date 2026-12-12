// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  user: null as { id: string } | null,
  staff: false,
  aal: 'aal2' as 'aal1' | 'aal2',
  verifiedFactor: true,
  listPartnerAccess: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('@/contexts/identity/internal/partner-accept', () => ({
  listPartnerAccess: m.listPartnerAccess,
}));
vi.mock('@/lib/auth/mfa', () => ({ getAal: async () => m.aal }));
vi.mock('@/lib/auth/supabase-server', () => ({
  createServerClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: m.user } }),
      mfa: {
        listFactors: async () => ({
          data: { totp: m.verifiedFactor ? [{ status: 'verified' }] : [] },
        }),
      },
    },
  }),
}));
vi.mock('@/lib/auth/tenant-context', () => ({
  readAuthoritativeProfile: async () => (m.staff ? { id: 'x' } : null),
}));

import PartnerClinicPage from './[linkId]/page';
import PartnerHomePage from './page';

const links = [
  { id: 'v-a', clinicName: 'Clínica Alfa', kind: 'contabil', status: 'ativo' },
  { id: 'v-b', clinicName: 'Clínica Beta', kind: 'contabil', status: 'suspenso' },
];
const clinic = (linkId: string) => PartnerClinicPage({ params: Promise.resolve({ linkId }) });
const hrefs = () =>
  screen
    .queryAllByRole('link')
    .map((link) => link.getAttribute('href')!)
    .filter((href) => href.startsWith('/parceiro'));

beforeEach(() => {
  Object.assign(m, { user: { id: 'u1' }, staff: false, aal: 'aal2', verifiedFactor: true });
  m.listPartnerAccess.mockReset().mockResolvedValue(links);
});
afterEach(cleanup);

describe('telas do parceiro', () => {
  it('o hub deixa escolher entre as clínicas', async () => {
    render(await PartnerHomePage());
    expect(hrefs()).toEqual(['/parceiro/v-a', '/parceiro/v-b']);
    expect(m.listPartnerAccess).toHaveBeenCalledWith('u1');
  });

  it('a clínica da URL aparece com o seletor das outras', async () => {
    render(await clinic('v-b'));
    expect(screen.getByRole('heading', { name: 'Clínica Beta' })).toBeTruthy();
    expect(document.body.textContent).toContain('acesso suspenso');
    expect(screen.getByRole('navigation', { name: 'Trocar de clínica' })).toBeTruthy();
    expect(hrefs()).toEqual(['/parceiro/v-a']);
  });

  it('id que não é da pessoa responde como página inexistente', async () => {
    await expect(clinic('v-de-outra')).rejects.toThrow('NOT_FOUND');
  });

  it('sem sessão, equipe e sem segundo fator não chegam à lista', async () => {
    m.user = null;
    await expect(clinic('v-a')).rejects.toThrow('REDIRECT:/login');
    m.user = { id: 'u1' };
    m.staff = true;
    await expect(clinic('v-a')).rejects.toThrow('REDIRECT:/dashboard');
    m.staff = false;
    m.aal = 'aal1';
    await expect(clinic('v-a')).rejects.toThrow('REDIRECT:/login/mfa');
    m.verifiedFactor = false;
    await expect(clinic('v-a')).rejects.toThrow('NOT_FOUND');
    expect(m.listPartnerAccess).not.toHaveBeenCalled();
  });
});
