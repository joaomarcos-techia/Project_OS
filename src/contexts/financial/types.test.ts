import { describe, expect, it } from 'vitest';

import { CreateEstornoSchema, CreateLancamentoSchema } from './types';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

describe('CreateEstornoSchema', () => {
  it('exige pagamento original, valor, metodo e motivo', () => {
    expect(
      CreateEstornoSchema.safeParse({
        lancamentoId: U1,
        paymentId: U2,
        valor: 100,
        paymentMethod: 'pix',
        motivo: 'Pagamento duplicado',
      }).success,
    ).toBe(true);

    expect(CreateEstornoSchema.safeParse({ lancamentoId: U1, motivo: 'duplicado' }).success).toBe(
      false,
    );
  });
});

describe('CreateLancamentoSchema: vencimento', () => {
  const base = { tipo: 'receber', descricao: 'Lançamento sintético', valor: 100 };

  it.each([
    '2026-04-31',
    '2026-06-31',
    '2026-02-29',
    '1900-02-29',
    '2026-02-30',
    '2026-00-15',
    '2026-04-00',
    '2026-00-00',
    '2026-13-01',
  ])('rejeita %s, que não existe no calendário', (dueDate) => {
    const parsed = CreateLancamentoSchema.safeParse({ ...base, dueDate });

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map(({ path, message }) => ({ path, message }))).toEqual([
      { path: ['dueDate'], message: 'data inválida (YYYY-MM-DD)' },
    ]);
  });

  it.each(['2028-02-29', '2024-02-29', '2000-02-29', '2026-02-28', '2026-04-30', '2026-12-31'])(
    'aceita %s',
    (dueDate) => {
      expect(CreateLancamentoSchema.parse({ ...base, dueDate }).dueDate).toBe(dueDate);
    },
  );

  it('mantém o vencimento opcional', () => {
    expect(CreateLancamentoSchema.parse(base).dueDate).toBeUndefined();
    expect(CreateLancamentoSchema.parse({ ...base, dueDate: undefined }).dueDate).toBeUndefined();
  });

  it('continua recusando texto vazio, nulo e formatos fora de YYYY-MM-DD', () => {
    for (const dueDate of ['', null, '30/04/2026', '2026-4-30', '2026-04-30T00:00:00Z']) {
      expect(CreateLancamentoSchema.safeParse({ ...base, dueDate }).success).toBe(false);
    }
  });
});
