/**
 * Gerenciador de conexões do portal do parceiro (`getDbPartner`): um cliente por conta, identidade
 * verificada antes do uso, SEM fallback para outro pool. O driver e o banco são simulados.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  env: {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgres://postgres:pw@db.local:5432/postgres',
    DATABASE_URL_RUNTIME: undefined as string | undefined,
    DATABASE_URL_PARTNER: 'postgres://qoro_partner@db.local:5432/postgres' as string | undefined,
    PARTNER_LOGIN_SECRET: 'z'.repeat(40) as string | undefined,
  },
  postgres: vi.fn().mockReturnValue({}),
  verify: vi.fn(),
  ends: [] as string[],
}));

vi.mock('@/lib/env', () => ({ env: m.env }));
vi.mock('postgres', () => ({ default: m.postgres }));
vi.mock('drizzle-orm/postgres-js', () => ({
  drizzle: (client: { url: string }) => ({ execute: vi.fn(), client }),
}));
vi.mock('./schema', () => ({}));
vi.mock('./partner-identity', async (importActual) => ({
  ...(await importActual<typeof PartnerIdentityModule>()),
  verifyPartnerConnectionIdentity: m.verify,
}));

import type * as PartnerIdentityModule from './partner-identity';
import { PartnerIdentityError } from './partner-identity';
import {
  allowDbPartner,
  getDbPartner,
  PARTNER_MAX_CLIENTS,
  PARTNER_REFUSAL_MS,
  PartnerPoolUnavailableError,
  refuseDbPartner,
} from './index';

const roleOf = (n: number) => `qoro_p_${n.toString(16).padStart(32, '0')}`;
const USER = '11111111-1111-4111-8111-111111111111';
const partnerCalls = () =>
  m.postgres.mock.calls.filter(([url]) => String(url).includes('qoro_p_')) as Array<
    [string, Record<string, unknown>]
  >;

beforeEach(async () => {
  // Esvazia o cache do módulo entre os testes: fecha tudo o que ficou aberto.
  m.verify.mockReset().mockResolvedValue({});
  m.env.DATABASE_URL_PARTNER = 'postgres://qoro_partner@db.local:5432/postgres';
  m.env.PARTNER_LOGIN_SECRET = 'z'.repeat(40);
  const pools = (globalThis as { __partnerPools?: Map<string, { client: { end: () => void } }> })
    .__partnerPools;
  pools?.clear();
  m.ends.length = 0;
  m.postgres.mockReset().mockImplementation((url: string) => ({
    url,
    end: vi.fn(async () => {
      m.ends.push(url);
    }),
  }));
});

describe('getDbPartner', () => {
  it.each(['', 'postgres://qoro_runtime@db.local:5432/postgres'])(
    'N-47 recusa modelo vazio ou de outro papel (%s) antes de criar o cliente',
    async (template) => {
      m.env.DATABASE_URL_PARTNER = template;
      await expect(getDbPartner(roleOf(1), USER)).rejects.toBeInstanceOf(
        PartnerPoolUnavailableError,
      );
      expect(m.postgres).not.toHaveBeenCalled();
      expect(m.verify).not.toHaveBeenCalled();
    },
  );
  it('sem DATABASE_URL_PARTNER ou sem PARTNER_LOGIN_SECRET não abre conexão alguma', async () => {
    m.env.DATABASE_URL_PARTNER = undefined;
    await expect(getDbPartner(roleOf(1), USER)).rejects.toBeInstanceOf(PartnerPoolUnavailableError);
    m.env.DATABASE_URL_PARTNER = 'postgres://qoro_partner@db.local:5432/postgres';
    m.env.PARTNER_LOGIN_SECRET = undefined;
    await expect(getDbPartner(roleOf(1), USER)).rejects.toBeInstanceOf(PartnerPoolUnavailableError);
    expect(m.postgres).not.toHaveBeenCalled();
  });

  it('login fora do formato (papel comum) não abre conexão', async () => {
    for (const login of ['postgres', 'qoro_partner', 'qoro_runtime', 'qoro_p_xyz']) {
      await expect(getDbPartner(login, USER)).rejects.toThrow(/fora do formato/);
    }
    expect(m.postgres).not.toHaveBeenCalled();
  });

  it('conecta como o login da conta, uma conexão, limites de partida e identidade verificada', async () => {
    const login = roleOf(2);
    await getDbPartner(login, USER);
    const [[url, options]] = partnerCalls() as [[string, Record<string, unknown>]];
    expect(new URL(url).username).toBe(login);
    expect(new URL(url).hostname).toBe('db.local');
    expect(options).toMatchObject({
      max: 1,
      prepare: false,
      idle_timeout: 5,
      connection: { statement_timeout: 5000, lock_timeout: 2000 },
      // Com a busca de tipos ligada, a recusa do pooler vira reconexão sem fim no driver.
      fetch_types: false,
    });
    expect(m.verify).toHaveBeenCalledTimes(1);
    expect(m.verify.mock.calls[0]!.slice(1)).toEqual([login, USER]);
  });

  it('reaproveita o cliente da mesma conta; outra conta no mesmo login troca o cliente', async () => {
    const login = roleOf(3);
    await getDbPartner(login, USER);
    await getDbPartner(login, USER);
    expect(partnerCalls()).toHaveLength(1);
    await getDbPartner(login, '22222222-2222-4222-8222-222222222222');
    expect(partnerCalls()).toHaveLength(2);
    await vi.waitFor(() => expect(m.ends).toHaveLength(1));
  });

  it('identidade recusada: fecha o cliente, lança indisponível e a próxima chamada recomeça', async () => {
    m.verify.mockRejectedValueOnce(
      new PartnerIdentityError('o banco mapeou o login a outra conta'),
    );
    const login = roleOf(4);
    await expect(getDbPartner(login, USER)).rejects.toThrow(/outra conta/);
    await expect(getDbPartner(login, USER).catch((e: unknown) => e)).resolves.toBeDefined();
    expect(m.ends).toHaveLength(1);
    expect(partnerCalls()).toHaveLength(2);
  });

  it('erro que não é de identidade nem de conexão também fecha, e propaga', async () => {
    m.verify.mockRejectedValueOnce(
      Object.assign(new Error('could not open relation'), { code: 'XX000' }),
    );
    await expect(getDbPartner(roleOf(5), USER)).rejects.toThrow('could not open relation');
    expect(m.ends).toHaveLength(1);
  });

  it.each([
    ['ECONNRESET', 'read ECONNRESET'],
    ['ECONNREFUSED', 'connect ECONNREFUSED 127.0.0.1:6543'],
    ['XX000', 'Authentication error, reason: "Failed to retrieve secrets"'],
    ['XX000', 'Tenant or user not found'],
    ['XX000', 'DbHandler exited'],
  ])('queda ou recusa do pooler (%s, %s): indisponível, sem nova tentativa', async (code, text) => {
    const login = roleOf(2000 + text.length);
    m.verify.mockRejectedValueOnce(
      Object.assign(new Error('falhou'), { cause: Object.assign(new Error(text), { code }) }),
    );
    await expect(getDbPartner(login, USER)).rejects.toBeInstanceOf(PartnerPoolUnavailableError);
    await expect(getDbPartner(login, USER)).rejects.toThrow(/recusado há pouco/);
    expect(partnerCalls()).toHaveLength(1);
  });

  it.each(['CONNECTION_CLOSED', 'CONNECT_TIMEOUT'])(
    'conexão que cai ou não abre (%s): indisponível, fecha e não tenta de novo até o prazo',
    async (code) => {
      vi.useFakeTimers();
      try {
        const login = roleOf(Number.parseInt(code.slice(-4), 36) + 1000);
        // O drizzle embrulha o erro do driver em `cause`.
        m.verify.mockRejectedValueOnce(Object.assign(new Error('falhou'), { cause: { code } }));
        await expect(getDbPartner(login, USER)).rejects.toBeInstanceOf(PartnerPoolUnavailableError);
        await expect(getDbPartner(login, USER)).rejects.toThrow(/recusado há pouco/);
        expect(partnerCalls()).toHaveLength(1);
        expect(m.ends).toHaveLength(1);
        vi.advanceTimersByTime(PARTNER_REFUSAL_MS + 1);
        await getDbPartner(login, USER);
        expect(partnerCalls()).toHaveLength(2);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it.each([
    ['XX000', 'Authentication error, reason: "There is no user \'x\' in the database"'],
    ['28000', 'role "x" is not permitted to log in'],
    ['28P01', 'password authentication failed for user "x"'],
  ])(
    'recusa definitiva (%s): não tenta de novo nem depois do prazo; só a concessão nova tenta',
    async (code, text) => {
      vi.useFakeTimers();
      try {
        const login = roleOf(3000 + text.length);
        m.verify.mockRejectedValueOnce(
          Object.assign(new Error('falhou'), { cause: Object.assign(new Error(text), { code }) }),
        );
        await expect(getDbPartner(login, USER, 'g1')).rejects.toBeInstanceOf(
          PartnerPoolUnavailableError,
        );
        for (let minute = 0; minute < 60; minute += 1) {
          vi.advanceTimersByTime(PARTNER_REFUSAL_MS + 1);
          // Outra recusa, de outra conta, não apaga esta.
          refuseDbPartner(roleOf(4000));
          await expect(getDbPartner(login, USER, 'g1')).rejects.toThrow(/em definitivo/);
        }
        expect(partnerCalls()).toHaveLength(1);
        await getDbPartner(login, USER, 'g2');
        expect(partnerCalls()).toHaveLength(2);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('falha passageira atrasada não encurta a recusa definitiva', async () => {
    vi.useFakeTimers();
    try {
      const login = roleOf(8);
      refuseDbPartner(login, 'g1', { code: '28000' });
      refuseDbPartner(login, 'g1', { code: 'CONNECTION_CLOSED' });
      vi.advanceTimersByTime(PARTNER_REFUSAL_MS + 1);
      await expect(getDbPartner(login, USER, 'g1')).rejects.toThrow(/em definitivo/);
      expect(partnerCalls()).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('recusar fecha o cliente em cache; o provisionamento libera a conta na hora', async () => {
    const login = roleOf(7);
    await getDbPartner(login, USER);
    refuseDbPartner(login, '', { code: '28000' });
    await vi.waitFor(() => expect(m.ends).toHaveLength(1));
    await expect(getDbPartner(login, USER)).rejects.toBeInstanceOf(PartnerPoolUnavailableError);
    allowDbPartner(login);
    await getDbPartner(login, USER);
    expect(partnerCalls()).toHaveLength(2);
  });

  it(`no máximo ${PARTNER_MAX_CLIENTS} contas com cliente aberto: a mais antiga fecha`, async () => {
    for (let n = 100; n < 100 + PARTNER_MAX_CLIENTS; n += 1) await getDbPartner(roleOf(n), USER);
    expect(m.ends).toHaveLength(0);
    await getDbPartner(roleOf(999), USER);
    await vi.waitFor(() => expect(m.ends).toHaveLength(1));
    expect(new URL(m.ends[0]!).username).toBe(roleOf(100));
  });

  it('nunca cria cliente com as credenciais do runtime ou do admin para o parceiro', async () => {
    await getDbPartner(roleOf(6), USER);
    for (const [url] of partnerCalls()) {
      expect(new URL(url).username).toMatch(/^qoro_p_[0-9a-f]{32}$/);
      expect(url).not.toContain('postgres:pw');
    }
  });
});
