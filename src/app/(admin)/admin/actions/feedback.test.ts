import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  requireSuperAdmin: vi.fn(),
  read: vi.fn(),
  set: vi.fn(),
  insert: vi.fn(),
  audit: vi.fn(),
  revalidate: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidate }));
vi.mock('@/lib/audit/request-context', () => ({ buildRequestContext: () => ({ ip: null }) }));
vi.mock('@/lib/auth/tenant-context', () => ({
  requireSuperAdmin: m.requireSuperAdmin,
  requireUser: async () => ({ userId: 'admin-1' }),
}));
vi.mock('@/lib/db', () => ({
  dbAdmin: { select: () => ({ from: () => ({ where: () => ({ limit: m.read }) }) }) },
}));
vi.mock('@/lib/audit/super-admin', () => ({
  superAdminAction: async (opts: unknown, run: (tx: object) => Promise<unknown>) => {
    m.audit(opts);
    return run({
      update: () => ({
        set: (values: unknown) => ({ where: async () => m.set(values) }),
      }),
      insert: () => ({ values: async (values: unknown) => m.insert(values) }),
    });
  },
}));

import { manageFeedbackAction } from './feedback';

const ID = '40000000-0000-4000-8000-000000000001';
const row = (overrides: object = {}) => ({
  id: ID,
  clinicId: 'clinic-a',
  status: 'received',
  adminNotes: null,
  deletedAt: null,
  ...overrides,
});
const manage = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries({ feedbackId: ID, ...fields })) form.set(name, value);
  return manageFeedbackAction({ error: null }, form);
};

beforeEach(() => {
  vi.resetAllMocks();
  m.read.mockResolvedValue([row()]);
});

describe('manageFeedbackAction (triagem)', () => {
  it('sem super admin nada é lido nem gravado', async () => {
    m.requireSuperAdmin.mockRejectedValue(new Error('FORBIDDEN'));

    await expect(manage({ operation: 'update', status: 'planned' })).rejects.toThrow('FORBIDDEN');
    expect(m.read).not.toHaveBeenCalled();
    expect(m.audit).not.toHaveBeenCalled();
    expect(m.set).not.toHaveBeenCalled();
  });

  it('muda a situação e grava a trilha com quem mudou e a clínica do próprio relato', async () => {
    expect(
      await manage({ operation: 'update', status: 'completed', note: 'publicado', clinicId: 'x' }),
    ).toEqual({ error: null, success: true });

    expect(m.set).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'completed', adminNotes: 'publicado' }),
    );
    expect(m.set.mock.calls[0]![0]).toHaveProperty('closedAt');
    expect(m.insert).toHaveBeenCalledWith({
      clinicId: 'clinic-a',
      feedbackId: ID,
      action: 'status_changed',
      fromStatus: 'received',
      toStatus: 'completed',
      note: 'publicado',
      changedBy: 'admin-1',
    });
    expect(m.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'feedback.update', targetClinicId: 'clinic-a' }),
    );
    expect(m.revalidate).toHaveBeenCalledWith(`/admin/feedbacks/${ID}`);
  });

  it('nota em relato já encerrado não muda a data de encerramento', async () => {
    m.read.mockResolvedValue([row({ status: 'completed' })]);

    await manage({ operation: 'update', status: 'completed', note: 'retorno da clínica' });

    expect(m.set).toHaveBeenCalledTimes(1);
    expect(m.set.mock.calls[0]![0]).not.toHaveProperty('closedAt');
  });

  it('reabrir limpa a data de encerramento', async () => {
    m.read.mockResolvedValue([row({ status: 'completed' })]);

    await manage({ operation: 'update', status: 'under_review' });

    expect(m.set).toHaveBeenCalledWith(expect.objectContaining({ closedAt: null }));
  });

  it('excluir só marca o registro e grava a trilha', async () => {
    await manage({ operation: 'delete' });

    expect(Object.keys(m.set.mock.calls[0]![0] as object)).toEqual(['deletedAt']);
    expect(m.insert).toHaveBeenCalledWith(expect.objectContaining({ action: 'deleted' }));
  });

  it('relato já excluído não é alterado de novo', async () => {
    m.read.mockResolvedValue([row({ deletedAt: new Date() })]);

    await manage({ operation: 'update', status: 'planned' });

    expect(m.audit).not.toHaveBeenCalled();
    expect(m.set).not.toHaveBeenCalled();
  });

  it('falha ao gravar volta como aviso, sem detalhe interno', async () => {
    m.set.mockRejectedValue(new Error('permission denied for table feedback_suggestions'));

    expect(await manage({ operation: 'archive' })).toEqual({
      error: 'Não foi possível atualizar o feedback agora.',
    });
  });
});
