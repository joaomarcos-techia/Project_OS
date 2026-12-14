// @vitest-environment happy-dom
/**
 * C9: a rota do portal do parceiro não toca `dbAdmin`, o pool runtime, o cache da flag nem
 * `readAuthoritativeProfile`. Prova em duas frentes:
 *   1. em execução: o código real de `partner-portal.ts` roda contra um pool dedicado simulado, e
 *      todo o resto do banco e da configuração são espiões que não podem ser chamados;
 *   2. no código-fonte: o fecho de importações das telas não contém nenhum dos módulos proibidos.
 */
import { readFileSync } from 'node:fs';

import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  comparePartnerEntries,
  inspectPartnerPortal,
} from '../../../../scripts/security/partner-portal-graph';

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
  stage: vi.fn<(operation: string) => void>(),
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
  createServerClient: async () => {
    m.stage('auth');
    return {
      auth: {
        getUser: async () => ({ data: { user: m.user } }),
        mfa: {
          listFactors: async () => ({
            data: {
              all: m.verifiedFactor ? [{ status: 'verified' }] : [],
              totp: m.verifiedFactor ? [{ status: 'verified' }] : [],
            },
          }),
        },
      },
    };
  },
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
import { assertOutsidePartnerScope, PartnerScopeError } from '@/lib/db/partner-scope';
import { getContext, runWithContext } from '@/lib/observability/context';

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
    m.stage,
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
    m.stage(text);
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
  it('isola pedidos simultâneos desde o Auth até o financeiro, mesmo trocando o fluxo', async () => {
    const trace: Record<string, string[]> = {};
    m.stage.mockImplementation((step) => {
      const id = getContext()?.requestId;
      if (!id) throw new Error('sem correlação');
      runWithContext({ flow: 'outro' }, () => {
        expect(() => assertOutsidePartnerScope('dbWorker')).toThrow(PartnerScopeError);
      });
      (trace[id] ??= []).push(step);
    });
    await Promise.all([
      runWithContext({ requestId: 'lista' }, () => PartnerHomePage()),
      runWithContext({ requestId: 'detalhe' }, () =>
        PartnerClinicPage({ params: Promise.resolve({ linkId: LINK.id }) }),
      ),
    ]);
    const common = [
      'auth',
      expect.stringContaining('partner_api.perfil_de_equipe'),
      expect.stringContaining('partner_api.acessos'),
    ];
    expect(trace).toEqual({
      lista: common,
      detalhe: [...common, expect.stringContaining('partner_api.financeiro_mes')],
    });
    untouched();
    expect(() => assertOutsidePartnerScope('dbWorker')).not.toThrow();
  });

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

  it('antes do segundo fator nem a leitura do perfil é permitida', async () => {
    m.aal = 'aal1';
    await expect(PartnerHomePage()).rejects.toThrow('REDIRECT:/login/mfa');
    expect(m.getDbPartner).not.toHaveBeenCalled();
    expect(m.partnerExecute).not.toHaveBeenCalled();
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
  const graph = inspectPartnerPortal();
  const base = 'src/app/(app)/parceiro';
  const invite = base + '/convite';
  const home = base + '/page.tsx';

  it('nenhum arquivo alcançável pelas telas importa tenant-context, cache de flag, aceite ou admin do Auth', () => {
    expect(graph.issues).toEqual([]);
    expect(graph.exemptions).toHaveLength(1);
    expect(graph.entries).toContain(invite + '/page.tsx');
    expect(graph.actions).toContain(invite + '/actions.ts');
    expect(graph.actionNames).toContain(
      base + '/authenticator-actions.ts#partnerAuthenticatorAction',
    );
    expect(graph.actionNames).toHaveLength(9);
  });

  it('nenhum arquivo alcançável pelas telas importa `dbAdmin`, `db` ou `dbWorker` de @/lib/db', () => {
    const shared = graph.edges.filter(
      ({ to, names }) =>
        to === 'src/lib/db/index.ts' &&
        names.some((name) => ['db', 'dbAdmin', 'dbWorker', '*', 'default'].includes(name)),
    );
    expect(shared).toEqual([]);
  });

  it('recusa alias, barril, import dinâmico e código sem resolução mesmo em entradas públicas', () => {
    const extra = new Map([
      [home, "import { db as shared } from '@/lib/db'; import('@/lib/db');"],
      [base + '/_lib/access.ts', "export { dbAdmin as admin } from '@/lib/db';"],
      [
        invite + '/page.tsx',
        "import { dbWorker } from '@/lib/db'; import(arquivo); import './ausente';",
      ],
      [invite + '/actions.ts', "import { after as later } from 'next/server';"],
      [
        base + '/[linkId]/page.tsx',
        "export const runtime='edge'; import {uploadStorageFile as send} from '@/lib/storage/clinical';",
      ],
      ['src/middleware.ts', "import { getDbPartner } from '@/lib/db';"],
    ]);
    const changed = inspectPartnerPortal(
      (file) => readFileSync(file, 'utf8') + (extra.has(file) ? '\n' + extra.get(file) : ''),
    );
    const db = ' -> src/lib/db/index.ts';
    expect(changed.issues).toEqual(
      expect.arrayContaining([
        home + db + ' db',
        home + db + ' *',
        base + '/_lib/access.ts' + db + ' dbAdmin',
        invite + '/page.tsx' + db + ' dbWorker',
        invite + '/page.tsx -> importação não literal',
        invite + '/page.tsx -> sem resolução: ./ausente',
        invite + '/actions.ts -> after',
        'rever exceção da saga de convite',
        'runtime: ' + base + '/[linkId]/page.tsx',
        base + '/[linkId]/page.tsx -> uploadStorageFile',
        'src/middleware.ts' + db,
      ]),
    );
  });

  it('a exceção do convite não permite importar ou reexportar a consulta de cadastro', () => {
    const extra = new Map([
      [home, "import { lookupPartnerResume as resume } from '@/lib/auth/partner-resume';"],
      [invite + '/page.tsx', "export { lookupPartnerResume } from '@/lib/auth/partner-resume';"],
    ]);
    const changed = inspectPartnerPortal(
      (file) => readFileSync(file, 'utf8') + (extra.has(file) ? '\n' + extra.get(file) : ''),
    );
    const denied = ' -> src/lib/auth/partner-resume.ts';
    expect(changed.issues).toEqual(
      expect.arrayContaining([home + denied, invite + '/page.tsx' + denied]),
    );
    expect(changed.exemptions).toHaveLength(1);
  });

  it('confronta as entradas nos dois sentidos e acusa uma página nova fora do manifesto', () => {
    const omitted = base + '/nova/page.tsx';
    const stale = base + '/antiga/page.tsx';
    expect(comparePartnerEntries([...graph.routes, omitted], [...graph.routes, stale])).toEqual([
      'ausente no build: ' + omitted,
      'ausente no código: ' + stale,
    ]);
  });
});
