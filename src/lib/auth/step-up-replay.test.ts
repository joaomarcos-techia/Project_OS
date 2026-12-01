/**
 * Trava contra reuso do código TOTP (step-up). A semântica no banco (lock por super admin, janela de 5 min, segunda
 * transação simultânea recusada) está provada em scripts/security/health-insurance-platform-db.ts.
 */
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const env = vi.hoisted(() => ({ SUPABASE_SECRET_KEY: 'sb_secret_test_a' as string | undefined, SUPABASE_SERVICE_ROLE_KEY: undefined as string | undefined }));
vi.mock('@/lib/env', () => ({ env }));

import { claimStepUpTx, isStepUpReference, StepUpReplayError, stepUpReference } from './step-up-replay';

const render = (q: unknown) => new PgDialect().sqlToQuery(q as SQL);
const U1 = '00000000-0000-4000-8000-00000000a001';
const U2 = '00000000-0000-4000-8000-00000000a002';

beforeEach(() => {
  env.SUPABASE_SECRET_KEY = 'sb_secret_test_a';
  env.SUPABASE_SERVICE_ROLE_KEY = undefined;
});

describe('stepUpReference', () => {
  it('é determinística para o mesmo usuário, fator e código, e tem 40 hex', () => {
    const a = stepUpReference({ userId: U1, factorId: 'f1', code: '123456' });
    expect(a).toBe(stepUpReference({ userId: U1, factorId: 'f1', code: '123456' }));
    expect(isStepUpReference(a)).toBe(true);
  });

  it('muda com o código, o fator, o usuário e a chave do servidor', () => {
    const base = stepUpReference({ userId: U1, factorId: 'f1', code: '123456' });
    expect(stepUpReference({ userId: U1, factorId: 'f1', code: '123457' })).not.toBe(base);
    expect(stepUpReference({ userId: U1, factorId: 'f2', code: '123456' })).not.toBe(base);
    expect(stepUpReference({ userId: U2, factorId: 'f1', code: '123456' })).not.toBe(base);
    env.SUPABASE_SECRET_KEY = 'sb_secret_test_b';
    expect(stepUpReference({ userId: U1, factorId: 'f1', code: '123456' })).not.toBe(base);
  });

  it('não contém o código em claro', () => {
    expect(stepUpReference({ userId: U1, factorId: 'f1', code: '987654' })).not.toContain('987654');
  });

  it('sem segredo do servidor, falha fechada (não gera referência fraca)', () => {
    env.SUPABASE_SECRET_KEY = undefined;
    expect(() => stepUpReference({ userId: U1, factorId: 'f1', code: '123456' })).toThrow(/ausente/u);
  });
});

describe('claimStepUpTx', () => {
  const ref = 'd'.repeat(40);

  it('trava por super admin e procura a referência na janela; livre → segue', async () => {
    const execute = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    await claimStepUpTx({ execute } as never, { userId: U1, ref });
    expect(execute).toHaveBeenCalledTimes(2);
    const lock = render(execute.mock.calls[0]![0]);
    expect(lock.sql).toContain('pg_advisory_xact_lock');
    expect(lock.params).toContain(`qoro:admin-step-up:${U1}`);
    const find = render(execute.mock.calls[1]![0]);
    expect(find.sql).toContain('super_admin_actions');
    expect(find.sql).toContain("interval '5 minutes'");
    expect(find.params).toEqual(expect.arrayContaining([U1, 'step_up_ref', ref]));
  });

  it('referência já usada → StepUpReplayError', async () => {
    const execute = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ '?column?': 1 }]);
    await expect(claimStepUpTx({ execute } as never, { userId: U1, ref })).rejects.toBeInstanceOf(StepUpReplayError);
  });

  it('referência malformada → recusa sem tocar o banco', async () => {
    const execute = vi.fn();
    await expect(claimStepUpTx({ execute } as never, { userId: U1, ref: '123456' })).rejects.toBeInstanceOf(StepUpReplayError);
    expect(execute).not.toHaveBeenCalled();
  });
});
