// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LOGIN = 'qoro_p_0123456789abcdef0123456789abcdef';
const partner = (extra: Record<string, unknown> = {}) => ({
  id: 'u1',
  app_metadata: { qoro_partner: { password: 'set', login: LOGIN, ...extra } },
});

const m = vi.hoisted(() => ({
  user: null as { id: string; app_metadata?: Record<string, unknown> } | null,
  staff: false,
  aal: 'aal2' as 'aal1' | 'aal2',
  verifiedFactor: true,
  listPartnerAccess: vi.fn(),
  isTeamProfile: vi.fn(),
  readMonthFinance: vi.fn(),
  readAuthoritativeProfile: vi.fn(),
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
vi.mock('@/contexts/identity/internal/partner-portal', () => ({
  listPartnerAccess: m.listPartnerAccess,
  isTeamProfile: m.isTeamProfile,
  readMonthFinance: m.readMonthFinance,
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
  readAuthoritativeProfile: m.readAuthoritativeProfile,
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
  Object.assign(m, { user: partner(), staff: false, aal: 'aal2', verifiedFactor: true });
  m.listPartnerAccess.mockReset().mockResolvedValue(links);
  m.readMonthFinance.mockReset().mockResolvedValue(null);
  m.readAuthoritativeProfile.mockReset();
  m.isTeamProfile.mockReset().mockImplementation(async () => m.staff);
});
afterEach(cleanup);

describe('telas do parceiro', () => {
  it('o hub deixa escolher entre as clínicas', async () => {
    render(await PartnerHomePage());
    expect(hrefs()).toEqual(['/parceiro/v-a', '/parceiro/v-b']);
    expect(m.listPartnerAccess).toHaveBeenCalledWith({ login: LOGIN, userId: 'u1', grant: '' });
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
    m.user = partner();
    m.staff = true;
    await expect(clinic('v-a')).rejects.toThrow('REDIRECT:/dashboard');
    m.staff = false;
    m.aal = 'aal1';
    await expect(clinic('v-a')).rejects.toThrow('REDIRECT:/login/mfa');
    m.verifiedFactor = false;
    await expect(clinic('v-a')).rejects.toThrow('NOT_FOUND');
    expect(m.listPartnerAccess).not.toHaveBeenCalled();
  });

  it('sem o pool dedicado a rota falha fechada: nada listado e nenhum perfil lido por outro caminho', async () => {
    m.isTeamProfile.mockResolvedValue(null);
    render(await PartnerHomePage());
    expect(hrefs()).toEqual([]);
    expect(m.listPartnerAccess).not.toHaveBeenCalled();
    expect(m.readAuthoritativeProfile).not.toHaveBeenCalled();
    await expect(clinic('v-a')).rejects.toThrow('NOT_FOUND');
  });

  it('a pergunta "é equipe?" usa o pool dedicado, nunca readAuthoritativeProfile', async () => {
    render(await PartnerHomePage());
    expect(m.isTeamProfile).toHaveBeenCalledWith({ login: LOGIN, userId: 'u1', grant: '' });
    expect(m.readAuthoritativeProfile).not.toHaveBeenCalled();
  });

  it('conta sem marca de parceiro (equipe ou outra) vai ao painel sem consulta alguma ao banco', async () => {
    m.user = { id: 'u1', app_metadata: {} };
    await expect(PartnerHomePage()).rejects.toThrow('REDIRECT:/dashboard');
    expect(m.isTeamProfile).not.toHaveBeenCalled();
    expect(m.listPartnerAccess).not.toHaveBeenCalled();
  });

  it('parceiro marcado mas sem login (provisionamento pendente) vê o hub vazio, sem consulta', async () => {
    m.user = partner({ login: undefined });
    render(await PartnerHomePage());
    expect(hrefs()).toEqual([]);
    expect(m.isTeamProfile).not.toHaveBeenCalled();
    expect(m.listPartnerAccess).not.toHaveBeenCalled();
    await expect(clinic('v-a')).rejects.toThrow('NOT_FOUND');
  });

  it('login fora do formato vale como ausente: nada é consultado', async () => {
    m.user = partner({ login: 'postgres' });
    render(await PartnerHomePage());
    expect(hrefs()).toEqual([]);
    expect(m.isTeamProfile).not.toHaveBeenCalled();
    expect(m.listPartnerAccess).not.toHaveBeenCalled();
  });

  it('o resumo financeiro só é lido para contabilidade ativa, com o login da conta', async () => {
    m.readMonthFinance.mockResolvedValue({
      lancamentos: 3,
      pagamentos: 2,
      vinculados: 2,
      clinicas: 1,
      total: '120.50',
    });
    render(await clinic('v-a'));
    expect(m.readMonthFinance).toHaveBeenCalledWith(
      { login: LOGIN, userId: 'u1', grant: '' },
      'v-a',
    );
    expect(screen.getByRole('region', { name: 'Resumo financeiro do mês' })).toBeTruthy();
    expect(document.body.textContent).toContain('120,50');
    cleanup();
    m.readMonthFinance.mockClear();
    render(await clinic('v-b'));
    expect(m.readMonthFinance).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Resumo financeiro do mês' })).toBeNull();
  });

  it('recusa do banco no financeiro: página sem o resumo, sem erro', async () => {
    render(await clinic('v-a'));
    expect(m.readMonthFinance).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region', { name: 'Resumo financeiro do mês' })).toBeNull();
  });
});
