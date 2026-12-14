// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runWithContext } from '@/lib/observability/context';

const LOGIN = 'qoro_p_0123456789abcdef0123456789abcdef';
const partner = (extra: Record<string, unknown> = {}) => ({
  id: 'u1',
  app_metadata: { qoro_partner: { password: 'set', login: LOGIN, ...extra } },
});

const m = vi.hoisted(() => ({
  user: null as { id: string; app_metadata?: Record<string, unknown> } | null,
  authError: null as null | { code?: string; name?: string },
  staff: false,
  aal: 'aal2' as 'aal1' | 'aal2' | null,
  verifiedFactor: true,
  factors: vi.fn(),
  claims: vi.fn(),
  enroll: vi.fn(),
  verify: vi.fn(),
  rate: vi.fn(),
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
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/auth/rate-limit', () => ({
  assertMfaAllowed: m.rate,
  getClientIp: () => '127.0.0.1',
}));
vi.mock('@/lib/auth/mfa', () => ({
  getAal: async () => m.aal,
  enrollTotp: m.enroll,
  verifyTotpEnroll: m.verify,
}));
vi.mock('@/lib/auth/supabase-server', () => ({
  createServerClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: m.user }, error: m.authError }),
      getClaims: m.claims,
      mfa: { listFactors: m.factors },
    },
  }),
}));
vi.mock('@/lib/auth/tenant-context', () => ({
  readAuthoritativeProfile: m.readAuthoritativeProfile,
}));

import PartnerClinicPage from './[linkId]/page';
import { partnerAuthenticatorAction } from './authenticator-actions';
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
  m.authError = null;
  m.claims
    .mockReset()
    .mockResolvedValue({ data: { claims: { sub: 'u1', amr: [{ method: 'password' }] } } });
  m.factors.mockReset().mockImplementation(async () => {
    const verified = m.verifiedFactor ? [{ id: 'v', status: 'verified', factor_type: 'totp' }] : [];
    return {
      data: {
        all: [...verified, { id: 'novo', status: 'unverified', factor_type: 'totp' }],
        totp: verified,
      },
    };
  });
  m.rate.mockReset().mockResolvedValue({ ok: true });
  m.enroll.mockReset().mockResolvedValue({ factorId: 'novo' });
  m.verify.mockReset().mockResolvedValue(undefined);
  m.listPartnerAccess.mockReset().mockResolvedValue(links);
  m.readMonthFinance.mockReset().mockResolvedValue(null);
  m.readAuthoritativeProfile.mockReset();
  m.isTeamProfile.mockReset().mockImplementation(async () => m.staff);
});
afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

function captureDenials() {
  const rows: unknown[] = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    const line = String(chunk);
    if (line.startsWith('{') && line.includes('partner.denied')) rows.push(JSON.parse(line));
    return true;
  });
  return rows;
}

describe('sessão confirmada no Auth antes do acesso à conta', () => {
  it.each([{ code: 'session_not_found' }, { name: 'AuthSessionMissingError' }])(
    'recusa dados antigos no hub, no detalhe e na ação, registrando só o motivo (%o)',
    async (error) => {
      m.authError = error;
      const rows = captureDenials();
      await runWithContext(
        {
          userId: 'pessoa-teste',
          clinicId: 'clinica-teste',
          requestId: 'req-teste',
          flow: 'teste',
        },
        async () => {
          await expect(PartnerHomePage()).rejects.toThrow('REDIRECT:/login');
          await expect(clinic('v-a')).rejects.toThrow('REDIRECT:/login');
          await expect(partnerAuthenticatorAction(new FormData())).resolves.toHaveProperty('error');
        },
      );
      expect(rows).toEqual(
        Array(3).fill({
          ts: expect.any(String),
          kind: 'metric',
          event: 'auth.partner.denied',
          motivo: 'sessao_encerrada',
        }),
      );
      expect(m.isTeamProfile).not.toHaveBeenCalled();
      expect(m.listPartnerAccess).not.toHaveBeenCalled();
      expect(m.readMonthFinance).not.toHaveBeenCalled();
      expect(m.factors).not.toHaveBeenCalled();
    },
  );

  it('não classifica indisponibilidade como encerramento nem usa os dados residuais', async () => {
    m.authError = { code: 'unexpected_failure' };
    const rows = captureDenials();
    await expect(PartnerHomePage()).rejects.toThrow('REDIRECT:/login');
    expect(rows).toEqual([]);
    expect(m.isTeamProfile).not.toHaveBeenCalled();
    expect(m.listPartnerAccess).not.toHaveBeenCalled();
  });
});

describe('cadastro do autenticador depois da remoção pelo suporte', () => {
  function submit(operation: 'start' | 'confirm', id = 'novo', code = '123456') {
    const form = new FormData();
    form.set('operation', operation);
    if (operation === 'confirm') {
      form.set('factorId', id);
      form.set('code', code);
    }
    return partnerAuthenticatorAction(form);
  }

  beforeEach(() => {
    m.aal = 'aal1';
    m.verifiedFactor = false;
  });

  function noPortalRead() {
    expect(m.isTeamProfile).not.toHaveBeenCalled();
    expect(m.listPartnerAccess).not.toHaveBeenCalled();
    expect(m.readMonthFinance).not.toHaveBeenCalled();
    expect(m.readAuthoritativeProfile).not.toHaveBeenCalled();
  }

  it('autoriza o início com lista vazia e confirma só o fator pendente da própria conta', async () => {
    m.factors.mockResolvedValueOnce({ data: { all: [], totp: [] } });
    expect(await submit('start')).toEqual({ enrollment: { factorId: 'novo' } });
    expect(await submit('confirm', 'de-outro')).toHaveProperty('error');
    expect(await submit('confirm', 'novo', '12')).toHaveProperty('error');
    expect(m.verify).not.toHaveBeenCalled();
    await expect(submit('confirm')).rejects.toThrow('REDIRECT:/parceiro');
    expect(m.verify).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'novo', '123456');
    expect(m.rate).toHaveBeenCalledTimes(4);
    expect(m.rate).toHaveBeenCalledWith('u1', '127.0.0.1');
    noPortalRead();
    m.aal = 'aal2';
    render(await PartnerHomePage());
    expect(hrefs()).toEqual(['/parceiro/v-a', '/parceiro/v-b']);
    expect(screen.queryByRole('button', { name: 'Cadastrar autenticador' })).toBeNull();
  });

  it('reconfere o Auth na confirmação mesmo após iniciar em outra aba sem fator verificado', async () => {
    await submit('start');
    m.verifiedFactor = true;
    await expect(submit('confirm')).rejects.toThrow('REDIRECT:/login/mfa');
    await expect(submit('start')).rejects.toThrow('REDIRECT:/login/mfa');
    expect(m.enroll).toHaveBeenCalledTimes(1);
    expect(m.verify).not.toHaveBeenCalled();
    noPortalRead();
  });

  it.each(['erro', 'rede', 'incompleta', 'inconsistente', 'nível', 'outro login', 'sem senha'])(
    'não oferece nem aceita inscrição com verificação incerta ou sem login normal (%s)',
    async (reason) => {
      if (reason === 'erro') m.factors.mockResolvedValue({ data: null, error: new Error('Auth') });
      if (reason === 'rede') m.factors.mockRejectedValue(new Error('rede'));
      if (reason === 'incompleta') m.factors.mockResolvedValue({ data: { totp: [] } });
      if (reason === 'inconsistente')
        m.factors.mockResolvedValue({ data: { all: [], totp: [{ status: 'verified' }] } });
      if (reason === 'nível') m.aal = null;
      if (reason === 'outro login') m.user = partner({ login: undefined });
      if (reason === 'sem senha')
        m.claims.mockResolvedValue({ data: { claims: { sub: 'u1', amr: [{ method: 'otp' }] } } });
      render(await PartnerHomePage());
      expect(screen.queryByRole('button', { name: 'Cadastrar autenticador' })).toBeNull();
      expect(hrefs()).toEqual([]);
      expect(await submit('start')).toHaveProperty('error');
      expect(await submit('confirm')).toHaveProperty('error');
      expect(m.enroll).not.toHaveBeenCalled();
      expect(m.verify).not.toHaveBeenCalled();
      noPortalRead();
    },
  );

  it('recusa a ação em AAL2 e sem sessão ou marca de parceiro', async () => {
    m.aal = 'aal2';
    expect(await submit('start')).toHaveProperty('error');
    m.aal = 'aal1';
    m.user = null;
    expect(await submit('start')).toHaveProperty('error');
    m.user = { id: 'u1', app_metadata: {} };
    expect(await submit('confirm')).toHaveProperty('error');
    expect(m.enroll).not.toHaveBeenCalled();
    expect(m.verify).not.toHaveBeenCalled();
    noPortalRead();
  });

  it('aplica o limite do MFA ao iniciar e ao confirmar', async () => {
    m.rate.mockResolvedValue({ ok: false });
    for (const operation of ['start', 'confirm'] as const) {
      expect(await submit(operation)).toEqual({
        error: expect.stringContaining('Muitas tentativas'),
      });
    }
    expect(m.rate).toHaveBeenCalledTimes(2);
    expect(m.enroll).not.toHaveBeenCalled();
    expect(m.verify).not.toHaveBeenCalled();
    noPortalRead();
  });

  it('com falha no cadastro ou código recusado não libera o hub', async () => {
    m.enroll.mockRejectedValue(new Error('Auth'));
    m.verify.mockRejectedValue(new Error('expired'));
    expect(await submit('start')).toHaveProperty('error');
    expect(await submit('confirm')).toMatchObject({ error: expect.any(String), retryCode: true });
    noPortalRead();
  });
});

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

  it.each([true, false])(
    'em AAL1, não abre o pool nem lê o perfil antes do segundo fator (verificado: %s)',
    async (verified) => {
      m.aal = 'aal1';
      m.verifiedFactor = verified;
      if (verified) {
        await expect(PartnerHomePage()).rejects.toThrow('REDIRECT:/login/mfa');
        await expect(clinic('v-a')).rejects.toThrow('REDIRECT:/login/mfa');
      } else {
        render(await PartnerHomePage());
        expect(screen.getByRole('button', { name: 'Cadastrar autenticador' })).toBeTruthy();
        expect(document.body.textContent).not.toContain('Clínica Alfa');
        expect(document.body.textContent).not.toContain('Clínica Beta');
        expect(hrefs()).toEqual([]);
        await expect(clinic('v-a')).rejects.toThrow('NOT_FOUND');
      }
      expect(m.isTeamProfile).not.toHaveBeenCalled();
      expect(m.listPartnerAccess).not.toHaveBeenCalled();
      expect(m.readMonthFinance).not.toHaveBeenCalled();
      expect(m.readAuthoritativeProfile).not.toHaveBeenCalled();
    },
  );

  it('se o Auth não confirmar o nível, não usa o pool do parceiro', async () => {
    m.aal = null;
    m.verifiedFactor = false;
    render(await PartnerHomePage());
    expect(screen.queryByRole('button', { name: 'Cadastrar autenticador' })).toBeNull();
    await expect(clinic('v-a')).rejects.toThrow('NOT_FOUND');
    expect(m.isTeamProfile).not.toHaveBeenCalled();
    expect(m.listPartnerAccess).not.toHaveBeenCalled();
    expect(m.readMonthFinance).not.toHaveBeenCalled();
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
    m.aal = 'aal1';
    m.verifiedFactor = false;
    render(await PartnerHomePage());
    expect(screen.queryByRole('button', { name: 'Cadastrar autenticador' })).toBeNull();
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
