// @vitest-environment happy-dom
/**
 * C9: a rota do portal do parceiro não toca `dbAdmin`, o pool runtime, o cache da flag nem
 * `readAuthoritativeProfile`. Prova em duas frentes:
 *   1. em execução: o código real de `partner-portal.ts` roda contra um pool dedicado simulado, e
 *      todo o resto do banco e da configuração são espiões que não podem ser chamados;
 *   2. no código-fonte: o fecho de importações das telas não contém nenhum dos módulos proibidos.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const LOGIN = 'qoro_p_0123456789abcdef0123456789abcdef';
const partnerUser = () => ({
  id: USER_ID,
  app_metadata: { qoro_partner: { password: 'set', login: LOGIN, grant: 'concessao-1' } },
});

const m = vi.hoisted(() => ({
  user: null as { id: string; app_metadata?: Record<string, unknown> } | null,
  getDbPartner: vi.fn(),
  refuseDbPartner: vi.fn(),
  aal: 'aal2' as 'aal1' | 'aal2',
  verifiedFactor: true,
  team: false,
  pool: true as boolean,
  partnerExecute: vi.fn(),
  dbAdminExecute: vi.fn(),
  dbExecute: vi.fn(),
  dbTransaction: vi.fn(),
  dbAdminTransaction: vi.fn(),
  readAuthoritativeProfile: vi.fn(),
  getPlatformSetting: vi.fn(),
  PartnerPoolUnavailableError: class PartnerPoolUnavailableError extends Error {},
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
vi.mock('@/lib/platform-settings', () => ({ getPlatformSetting: m.getPlatformSetting }));
vi.mock('@/lib/observability/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock('@/lib/db', () => ({
  PartnerPoolUnavailableError: m.PartnerPoolUnavailableError,
  refuseDbPartner: m.refuseDbPartner,
  db: { execute: m.dbExecute, transaction: m.dbTransaction },
  dbAdmin: { execute: m.dbAdminExecute, transaction: m.dbAdminTransaction },
  getDbPartner: async (login: string, userId: string, grant: string) => {
    m.getDbPartner(login, userId, grant);
    if (!m.pool) throw new m.PartnerPoolUnavailableError('sem pool');
    return { execute: m.partnerExecute };
  },
}));

import { PARTNER_READ_DEADLINE_MS } from '@/contexts/identity/internal/partner-portal';

import PartnerClinicPage from './[linkId]/page';
import PartnerHomePage from './page';

const LINK = {
  id: 'v-a',
  clinicName: 'Clínica Alfa',
  kind: 'contabil',
  status: 'ativo',
};
const queryText = (query: unknown): string =>
  JSON.stringify((query as { queryChunks?: unknown }).queryChunks ?? query);

const untouched = () => {
  expect(m.dbAdminExecute).not.toHaveBeenCalled();
  expect(m.dbAdminTransaction).not.toHaveBeenCalled();
  expect(m.dbExecute).not.toHaveBeenCalled();
  expect(m.dbTransaction).not.toHaveBeenCalled();
  expect(m.readAuthoritativeProfile).not.toHaveBeenCalled();
  expect(m.getPlatformSetting).not.toHaveBeenCalled();
};

beforeEach(() => {
  Object.assign(m, { user: partnerUser(), aal: 'aal2' });
  Object.assign(m, { verifiedFactor: true, team: false, pool: true });
  for (const fn of [
    m.getDbPartner,
    m.refuseDbPartner,
    m.partnerExecute,
    m.dbAdminExecute,
    m.dbExecute,
    m.dbTransaction,
    m.dbAdminTransaction,
    m.readAuthoritativeProfile,
    m.getPlatformSetting,
  ]) {
    fn.mockReset();
  }
  m.partnerExecute.mockImplementation(async (query: unknown) => {
    const text = queryText(query);
    if (text.includes('perfil_de_equipe')) return [{ equipe: m.team }];
    if (text.includes('partner_api.acessos')) return [LINK];
    if (text.includes('partner_api.financeiro_mes')) {
      return [{ lancamentos: 1, pagamentos: 1, vinculados: 1, clinicas: 1, total: '10.00' }];
    }
    throw new Error(`consulta inesperada no pool do parceiro: ${text}`);
  });
});
afterEach(cleanup);

describe('rota do parceiro: só o pool dedicado, em execução', () => {
  it('hub: equipe? e vínculos saem do pool do parceiro; dbAdmin, runtime, cache e perfil, zero', async () => {
    render(await PartnerHomePage());
    const sent = m.partnerExecute.mock.calls.map(([query]) => queryText(query));
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain('partner_api.perfil_de_equipe');
    expect(sent[1]).toContain('partner_api.acessos');
    // Toda leitura pede a conexão DA CONTA (login do app_metadata + id autenticado), nunca um papel comum.
    expect(m.getDbPartner).toHaveBeenCalledWith(LOGIN, USER_ID, 'concessao-1');
    expect(m.getDbPartner.mock.calls.every(([login]) => login === LOGIN)).toBe(true);
    untouched();
  });

  it('página da clínica: mesmo caminho, mais o financeiro do mês pelo login da conta', async () => {
    render(await PartnerClinicPage({ params: Promise.resolve({ linkId: 'v-a' }) }));
    const sent = m.partnerExecute.mock.calls.map(([query]) => queryText(query));
    expect(sent).toHaveLength(3);
    expect(sent[2]).toContain('partner_api.financeiro_mes');
    expect(sent.join()).not.toMatch(/\bFROM\s+public\./i);
    untouched();
  });

  it('conta sem marca de parceiro: painel, e nenhum pool (nem o do parceiro) é aberto', async () => {
    m.user = { id: USER_ID, app_metadata: {} };
    await expect(PartnerHomePage()).rejects.toThrow('REDIRECT:/dashboard');
    expect(m.getDbPartner).not.toHaveBeenCalled();
    untouched();
  });

  it('parceiro sem login de banco: hub vazio, nenhum pool aberto', async () => {
    m.user = { id: USER_ID, app_metadata: { qoro_partner: { password: 'pending' } } };
    render(await PartnerHomePage());
    expect(m.getDbPartner).not.toHaveBeenCalled();
    expect(m.partnerExecute).not.toHaveBeenCalled();
    untouched();
  });

  it('o login vem só de app_metadata: valor de outro formato (ex.: papel comum) não abre pool', async () => {
    for (const login of ['postgres', 'qoro_partner', 'qoro_runtime', 'qoro_p_XYZ', '']) {
      m.user = { id: USER_ID, app_metadata: { qoro_partner: { password: 'set', login } } };
      render(await PartnerHomePage());
      cleanup();
    }
    expect(m.getDbPartner).not.toHaveBeenCalled();
    untouched();
  });

  it('equipe vai ao painel pela resposta do pool do parceiro, sem listar vínculos', async () => {
    m.team = true;
    await expect(PartnerHomePage()).rejects.toThrow('REDIRECT:/dashboard');
    expect(m.partnerExecute).toHaveBeenCalledTimes(1);
    untouched();
  });

  it('sem segundo fator: pergunta só "é equipe?" e não lista vínculos', async () => {
    m.aal = 'aal1';
    await expect(PartnerHomePage()).rejects.toThrow('REDIRECT:/login/mfa');
    expect(m.partnerExecute).toHaveBeenCalledTimes(1);
    untouched();
  });

  it('sem sessão não consulta banco nenhum', async () => {
    m.user = null;
    await expect(PartnerHomePage()).rejects.toThrow('REDIRECT:/login');
    expect(m.partnerExecute).not.toHaveBeenCalled();
    untouched();
  });

  it('sem pool dedicado (ou identidade recusada): lista vazia, e nenhum outro pool assume', async () => {
    m.pool = false;
    render(await PartnerHomePage());
    expect(m.partnerExecute).not.toHaveBeenCalled();
    untouched();
    await expect(PartnerClinicPage({ params: Promise.resolve({ linkId: 'v-a' }) })).rejects.toThrow(
      'NOT_FOUND',
    );
    untouched();
  });
});

describe('rota do parceiro: login recusado pelo banco', () => {
  const refused = (code: string) => Object.assign(new Error('recusado'), { cause: { code } });

  it.each(['28000', '28P01'])(
    'conta recolhida (%s): hub vazio e clínica inexistente, sem outro pool',
    async (code) => {
      m.partnerExecute.mockReset().mockRejectedValue(refused(code));
      render(await PartnerHomePage());
      await expect(
        PartnerClinicPage({ params: Promise.resolve({ linkId: 'v-a' }) }),
      ).rejects.toThrow('NOT_FOUND');
      untouched();
    },
  );

  it('atrás do pooler a recusa chega como queda da conexão: hub vazio e novas tentativas suspensas', async () => {
    m.partnerExecute.mockReset().mockRejectedValue(refused('CONNECTION_CLOSED'));
    render(await PartnerHomePage());
    expect(m.refuseDbPartner).toHaveBeenCalledWith(LOGIN, 'concessao-1', expect.any(Error));
    untouched();
  });

  it('conexão que não responde estoura o teto: hub vazio e cliente fechado, a página não trava', async () => {
    vi.useFakeTimers();
    try {
      m.partnerExecute.mockReset().mockReturnValue(new Promise(() => undefined));
      const page = PartnerHomePage();
      await vi.advanceTimersByTimeAsync(PARTNER_READ_DEADLINE_MS);
      render(await page);
      expect(m.refuseDbPartner).toHaveBeenCalledWith(LOGIN, 'concessao-1');
      untouched();
    } finally {
      vi.useRealTimers();
    }
  });

  it('outra falha do banco não vira "sem acesso"', async () => {
    m.partnerExecute.mockReset().mockRejectedValue(refused('57014'));
    await expect(PartnerHomePage()).rejects.toThrow('recusado');
    expect(m.refuseDbPartner).not.toHaveBeenCalled();
    untouched();
  });
});

describe('rota do parceiro: fecho de importações do código-fonte', () => {
  const root = resolve(__dirname, '../../..');
  const entries = [
    join(__dirname, 'page.tsx'),
    join(__dirname, '[linkId]', 'page.tsx'),
    join(__dirname, '_lib', 'access.ts'),
  ];
  const importRe = /(?:from|import)\s+['"]([^'"]+)['"]/g;

  const resolveLocal = (from: string, spec: string): string | null => {
    const base = spec.startsWith('@/')
      ? join(root, spec.slice(2))
      : spec.startsWith('.')
        ? resolve(dirname(from), spec)
        : null;
    if (!base) return null;
    for (const candidate of [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      join(base, 'index.ts'),
      join(base, 'index.tsx'),
    ]) {
      try {
        readFileSync(candidate);
        return candidate;
      } catch {
        /* tenta o próximo */
      }
    }
    return null;
  };

  const closure = (): Map<string, string[]> => {
    const seen = new Map<string, string[]>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      const source = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const specs = [...source.matchAll(importRe)].map((match) => match[1]!);
      seen.set(file, specs);
      for (const spec of specs) {
        const next = resolveLocal(file, spec);
        if (next && /\.(ts|tsx)$/.test(next)) walk(next);
      }
    };
    entries.forEach(walk);
    return seen;
  };

  const forbidden = [
    '@/lib/auth/tenant-context',
    '@/lib/platform-settings',
    '@/contexts/identity/internal/partner-accept',
    '@/contexts/identity/internal/partner-login',
    '@/lib/auth/supabase-admin',
  ];

  it('nenhum arquivo alcançável pelas telas importa tenant-context, cache de flag, aceite ou admin do Auth', () => {
    const offenders: string[] = [];
    for (const [file, specs] of closure()) {
      for (const spec of specs) if (forbidden.includes(spec)) offenders.push(`${file} -> ${spec}`);
    }
    expect(offenders).toEqual([]);
  });

  it('nenhum arquivo alcançável pelas telas importa `dbAdmin`, `db` ou `dbWorker` de @/lib/db', () => {
    const offenders: string[] = [];
    for (const file of closure().keys()) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*'@\/lib\/db'/g)) {
        const names = match[1]!.split(',').map((name) => name.trim().replace(/^type\s+/, ''));
        for (const name of names) {
          if (['dbAdmin', 'db', 'dbWorker'].includes(name)) offenders.push(`${file}: ${name}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
