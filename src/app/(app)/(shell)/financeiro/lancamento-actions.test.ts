import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/contexts/financial/actions', () => ({ createLancamento: vi.fn() }));
import { redirect } from 'next/navigation';
import { createLancamento } from '@/contexts/financial/actions';
import { createLancamentoFormAction } from './lancamento-actions';

const KEY = '44444444-4444-4444-8444-444444444444';

function form(dueDate: string | undefined): FormData {
  const fd = new FormData();
  fd.set('tipo', 'receber');
  fd.set('descricao', 'Lançamento sintético');
  fd.set('valor', '100');
  fd.set('idempotencyKey', KEY);
  if (dueDate !== undefined) fd.set('dueDate', dueDate);
  return fd;
}

describe('createLancamentoFormAction: vencimento', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['2026-04-31', '2026-02-29', '2026-00-00'])(
    'recusa %s antes de criar o lançamento',
    async (dueDate) => {
      expect(await createLancamentoFormAction({ error: null }, form(dueDate))).toEqual({
        error: 'data inválida (YYYY-MM-DD)',
      });
      expect(createLancamento).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    },
  );

  it.each([
    { caso: 'bissexto', dueDate: '2028-02-29', esperado: '2028-02-29' },
    { caso: 'vazio', dueDate: '', esperado: undefined },
    { caso: 'omitido', dueDate: undefined, esperado: undefined },
  ])('cria o lançamento com vencimento $caso', async ({ dueDate, esperado }) => {
    await createLancamentoFormAction({ error: null }, form(dueDate));

    expect(createLancamento).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createLancamento).mock.calls[0]?.[0].dueDate).toBe(esperado);
    expect(vi.mocked(createLancamento).mock.calls[0]?.[1]).toBe(KEY);
    expect(redirect).toHaveBeenCalledWith('/financeiro');
  });
});
