import type { SQL } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';

import { PartnerIdentityError, parseMs, verifyPartnerConnectionIdentity } from './partner-identity';

const ROLE = 'qoro_p_0123456789abcdef0123456789abcdef';
const OTHER = 'qoro_p_fedcba9876543210fedcba9876543210';
const USER = '11111111-1111-4111-8111-111111111111';
const OTHER_USER = '22222222-2222-4222-8222-222222222222';

const good = {
  currentUser: ROLE,
  sessionUser: ROLE,
  inGroup: true,
  superuser: false,
  bypassRls: false,
  createRole: false,
  createDb: false,
  statement: '5s',
  lock: '2s',
  idle: '15s',
  transaction: '10s',
};

/** Banco simulado: primeira consulta devolve o perfil da sessão; a segunda, a conta mapeada. */
function fake(row: Partial<typeof good> | null, account: string | null = USER) {
  let call = 0;
  return vi.fn(async (_query: SQL) => {
    call += 1;
    if (call === 1) return row === null ? [] : [{ ...good, ...row }];
    return [{ id: account }];
  });
}

describe('verifyPartnerConnectionIdentity', () => {
  it('aceita o login certo da conta certa, com limites no teto', async () => {
    const identity = await verifyPartnerConnectionIdentity(fake({}), ROLE, USER);
    expect(identity.accountId).toBe(USER);
    expect(identity.limits).toEqual({
      statement_timeout: 5000,
      lock_timeout: 2000,
      idle_in_transaction_session_timeout: 15000,
      transaction_timeout: 10000,
    });
  });

  it('recusa um terceiro login errado: outro papel de parceiro na conexão', async () => {
    const run = verifyPartnerConnectionIdentity(
      fake({ currentUser: OTHER, sessionUser: OTHER }),
      ROLE,
      USER,
    );
    await expect(run).rejects.toThrow(PartnerIdentityError);
    await expect(run).rejects.toThrow(/não é o login desta conta/);
  });

  it('recusa papel comum na conexão (admin, runtime, o próprio grupo)', async () => {
    for (const name of ['postgres', 'qoro_runtime', 'qoro_partner']) {
      await expect(
        verifyPartnerConnectionIdentity(fake({ currentUser: name, sessionUser: name }), ROLE, USER),
      ).rejects.toThrow(/não é o login desta conta/);
    }
  });

  it('recusa SET ROLE: session_user certo, current_user de outro papel', async () => {
    await expect(
      verifyPartnerConnectionIdentity(fake({ currentUser: 'postgres' }), ROLE, USER),
    ).rejects.toThrow(/não é o login desta conta/);
  });

  it('recusa login esperado fora do formato sem consultar o banco', async () => {
    const execute = fake({});
    await expect(verifyPartnerConnectionIdentity(execute, 'postgres', USER)).rejects.toThrow(
      /fora do formato/,
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it('recusa quando o banco mapeou o login a outra conta (ou a nenhuma)', async () => {
    await expect(verifyPartnerConnectionIdentity(fake({}, OTHER_USER), ROLE, USER)).rejects.toThrow(
      /outra conta/,
    );
    await expect(verifyPartnerConnectionIdentity(fake({}, null), ROLE, USER)).rejects.toThrow(
      /outra conta/,
    );
  });

  it('recusa quem está fora do grupo ou tem atributo privilegiado', async () => {
    await expect(
      verifyPartnerConnectionIdentity(fake({ inGroup: false }), ROLE, USER),
    ).rejects.toThrow(/grupo/);
    for (const attr of ['superuser', 'bypassRls', 'createRole', 'createDb'] as const) {
      await expect(
        verifyPartnerConnectionIdentity(fake({ [attr]: true }), ROLE, USER),
      ).rejects.toThrow(/privilegiado/);
    }
  });

  it('recusa limite acima do teto, zerado ou ilegível', async () => {
    for (const patch of [
      { statement: '30s' },
      { statement: '0' },
      { lock: '15s' },
      { idle: '2min' },
      { transaction: '0' },
      { transaction: 'abc' },
    ]) {
      await expect(verifyPartnerConnectionIdentity(fake(patch), ROLE, USER)).rejects.toThrow(
        /fora da faixa/,
      );
    }
  });

  it('recusa conexão cuja identidade não pode ser lida', async () => {
    await expect(verifyPartnerConnectionIdentity(fake(null), ROLE, USER)).rejects.toThrow(
      /não verificável/,
    );
  });
});

describe('parseMs', () => {
  it('converte as unidades do PostgreSQL e trata zero e lixo como sem limite', () => {
    expect(parseMs('5s')).toBe(5000);
    expect(parseMs('2000ms')).toBe(2000);
    expect(parseMs('1min')).toBe(60_000);
    expect(parseMs('1h')).toBe(3_600_000);
    expect(parseMs('1d')).toBe(86_400_000);
    expect(parseMs('1500')).toBe(1500);
    expect(parseMs('0')).toBe(0);
    expect(parseMs('5 s')).toBe(0);
    expect(parseMs('')).toBe(0);
  });
});
