import { beforeEach, describe, expect, it, vi } from 'vitest';

const execute = vi.fn();
const transaction = vi.fn();
const getUserById = vi.fn();
const deleteUser = vi.fn();
const logAudit = vi.fn();
const error = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ dbAdmin: { execute, transaction } }));
vi.mock('@/lib/auth/supabase-admin', () => ({
  createAdminClient: () => ({ auth: { admin: { getUserById, deleteUser } } }),
}));
vi.mock('@/lib/audit/log', () => ({ logAudit }));
vi.mock('@/lib/observability/logger', () => ({ logger: { error } }));

const { reconcilePartnerAccounts } = await import('./partner-reconcile');

const orphan = { userId: 'conta', inviteId: 'convite', clinicId: 'clinica' };
const unused = { data: { user: { id: 'conta' } }, error: null };
const NONE = {
  partnerAccountsRemoved: 0,
  partnerAccountsFailed: 0,
  partnerAccountsCancelled: 0,
  partnerAccountsRecovered: 0,
};

/** Ordem das consultas: intenções sem fim, lote, e a conferência de cada conta antes de apagar. */
function queries(opts: { unfinished?: unknown[]; batch?: unknown[]; recheck?: unknown[] } = {}) {
  execute
    .mockResolvedValueOnce(opts.unfinished ?? [])
    .mockResolvedValueOnce(opts.batch ?? [orphan])
    .mockResolvedValue(opts.recheck ?? [orphan]);
}

beforeEach(() => {
  vi.resetAllMocks();
  queries();
  transaction.mockImplementation(async (run: (tx: object) => Promise<void>) => run({}));
  getUserById.mockResolvedValue(unused);
  deleteUser.mockResolvedValue({ error: null });
});

const actions = () => logAudit.mock.calls.map((call) => (call[1] as { action: string }).action);

describe('reconcilePartnerAccounts', () => {
  it('grava a intenção, confere de novo, remove a conta órfã e registra o fim, como sistema', async () => {
    await expect(reconcilePartnerAccounts()).resolves.toEqual({
      ...NONE,
      partnerAccountsRemoved: 1,
    });
    expect(deleteUser).toHaveBeenCalledWith('conta');
    expect(actions()).toEqual([
      'parceiro.conta.orfa_remocao_iniciada',
      'parceiro.conta.orfa_removida',
    ]);
    expect(logAudit).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        clinicId: 'clinica',
        userId: null,
        resourceId: 'convite',
        after: { ator: 'system', origem: 'job:reconciliador', conta: 'conta' },
      }),
    );
  });

  it('a trilha da intenção é confirmada antes de o Auth apagar a conta', async () => {
    const order: string[] = [];
    transaction.mockImplementation(async (run: (tx: object) => Promise<void>) => {
      await run({});
      order.push('commit');
    });
    deleteUser.mockImplementation(async () => {
      order.push('auth');
      return { error: null };
    });

    await reconcilePartnerAccounts();
    expect(order).toEqual(['commit', 'auth', 'commit']);
  });

  it('corrida: a elegibilidade muda no banco depois da intenção, nada é apagado e fica cancelada', async () => {
    queries({ recheck: [] }); // vínculo, perfil ou convite aberto apareceu nesse meio tempo

    await expect(reconcilePartnerAccounts()).resolves.toEqual({
      ...NONE,
      partnerAccountsCancelled: 1,
    });
    expect(deleteUser).not.toHaveBeenCalled();
    expect(actions()).toEqual([
      'parceiro.conta.orfa_remocao_iniciada',
      'parceiro.conta.orfa_remocao_cancelada',
    ]);
  });

  it('corrida: a conta confirma no Auth depois da intenção, nada é apagado e fica cancelada', async () => {
    getUserById.mockResolvedValueOnce(unused).mockResolvedValueOnce({
      data: { user: { id: 'conta', email_confirmed_at: '2026-12-11T00:00:00Z' } },
      error: null,
    });

    await expect(reconcilePartnerAccounts()).resolves.toEqual({
      ...NONE,
      partnerAccountsCancelled: 1,
    });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('falha da trilha antes da exclusão: a conta não é apagada e a falha é contada', async () => {
    transaction.mockRejectedValue(new Error('banco indisponível'));

    await expect(reconcilePartnerAccounts()).resolves.toEqual({
      ...NONE,
      partnerAccountsFailed: 1,
    });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('falha da trilha de cancelamento: nada é apagado e a falha é contada', async () => {
    queries({ recheck: [] });
    transaction
      .mockImplementationOnce(async (run: (tx: object) => Promise<void>) => run({}))
      .mockRejectedValueOnce(new Error('banco caiu'));

    await expect(reconcilePartnerAccounts()).resolves.toEqual({
      ...NONE,
      partnerAccountsFailed: 1,
    });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('falha da trilha final não desfaz a exclusão, conta como falha (cron vermelho) e o run seguinte conclui', async () => {
    transaction
      .mockImplementationOnce(async (run: (tx: object) => Promise<void>) => run({}))
      .mockRejectedValueOnce(new Error('banco caiu'));

    await expect(reconcilePartnerAccounts()).resolves.toEqual({
      ...NONE,
      partnerAccountsRemoved: 1,
      partnerAccountsFailed: 1,
    });
    expect(deleteUser).toHaveBeenCalledTimes(1);
    expect(actions()).toEqual(['parceiro.conta.orfa_remocao_iniciada']);

    // Próximo run: a intenção ficou sem fim e a conta já não existe no Auth.
    vi.clearAllMocks();
    queries({ unfinished: [orphan], batch: [] });
    transaction.mockImplementation(async (run: (tx: object) => Promise<void>) => run({}));
    await expect(reconcilePartnerAccounts()).resolves.toEqual({
      ...NONE,
      partnerAccountsRecovered: 1,
    });
    expect(deleteUser).not.toHaveBeenCalled();
    expect(logAudit).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        action: 'parceiro.conta.orfa_removida',
        after: { ator: 'system', origem: 'job:reconciliador', conta: 'conta', recuperada: true },
      }),
    );
  });

  it('falha ao concluir uma intenção interrompida é contada', async () => {
    queries({ unfinished: [orphan], batch: [] });
    transaction.mockRejectedValue(new Error('banco caiu'));

    await expect(reconcilePartnerAccounts()).resolves.toEqual({
      ...NONE,
      partnerAccountsFailed: 1,
    });
  });

  it('falha na consulta de intenções interrompidas é contada e o lote segue', async () => {
    execute.mockReset();
    execute
      .mockRejectedValueOnce(new Error('consulta falhou'))
      .mockResolvedValueOnce([orphan])
      .mockResolvedValue([orphan]);

    await expect(reconcilePartnerAccounts()).resolves.toEqual({
      ...NONE,
      partnerAccountsFailed: 1,
      partnerAccountsRemoved: 1,
    });
  });

  it('falha na consulta do lote é contada e nada é apagado', async () => {
    execute.mockReset();
    execute.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('consulta falhou'));

    await expect(reconcilePartnerAccounts()).resolves.toEqual({
      ...NONE,
      partnerAccountsFailed: 1,
    });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ['confirmou', { email_confirmed_at: '2026-12-11T00:00:00Z' }],
    ['entrou', { last_sign_in_at: '2026-12-11T00:00:00Z' }],
  ])('conta que %s depois da consulta fica, sem trilha', async (_what, change) => {
    getUserById.mockResolvedValue({ data: { user: { id: 'conta', ...change } }, error: null });

    await expect(reconcilePartnerAccounts()).resolves.toEqual(NONE);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(logAudit).not.toHaveBeenCalled();
  });

  it('recusa do Auth fica na trilha (intenção e recusa) e conta como falha', async () => {
    deleteUser.mockResolvedValue({ error: new Error('indisponível') });

    await expect(reconcilePartnerAccounts()).resolves.toEqual({
      ...NONE,
      partnerAccountsFailed: 1,
    });
    expect(actions()).toEqual([
      'parceiro.conta.orfa_remocao_iniciada',
      'parceiro.conta.orfa_remocao_recusada',
    ]);
  });
});

describe('reconcilePartnerAccounts: logins de banco sem vínculo (C9)', () => {
  it('pede ao banco o recolhimento depois das contas órfãs', async () => {
    await reconcilePartnerAccounts();
    expect(JSON.stringify(execute.mock.calls)).toContain('partner_internal.login_recolhe');
  });

  it('falha no recolhimento deixa o cron vermelho, sem desfazer o que já foi removido', async () => {
    execute.mockReset();
    execute
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([orphan])
      .mockResolvedValueOnce([orphan])
      .mockRejectedValue(new Error('banco fora'));
    await expect(reconcilePartnerAccounts()).resolves.toMatchObject({
      partnerAccountsRemoved: 1,
      partnerAccountsFailed: 1,
    });
  });
});
