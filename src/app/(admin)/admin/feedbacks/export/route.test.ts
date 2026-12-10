import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ guard: vi.fn(), rows: vi.fn(), audit: vi.fn() }));

vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/audit/request-context', () => ({ buildRequestContext: () => ({ ip: null }) }));
vi.mock('@/lib/audit/super-admin', () => ({ superAdminAction: m.audit }));
vi.mock('../../_lib/guard', () => ({ guardAdminAccess: m.guard }));
vi.mock('../../_lib/repositories/feedback.repo', () => ({
  exportFeedback: m.rows,
  isFeedbackCategory: () => false,
  isFeedbackOrder: () => false,
  isFeedbackStatus: () => false,
}));

import { GET } from './route';

const row = (overrides: object = {}) => ({
  id: '40000000-0000-4000-8000-000000000001',
  clinicName: 'Clínica A',
  userName: 'Pessoa',
  title: 'Filtro',
  description: 'Texto comum, com "aspas".',
  category: 'bug',
  priority: 'low',
  status: 'received',
  browser: null,
  platform: null,
  createdAt: new Date('2026-12-10T12:00:00Z'),
  updatedAt: new Date('2026-12-10T12:00:00Z'),
  ...overrides,
});
const csv = async () => (await GET(new Request('http://localhost/admin/feedbacks/export'))).text();

beforeEach(() => {
  vi.resetAllMocks();
  m.rows.mockResolvedValue([row()]);
});

describe('exportação de feedbacks', () => {
  it('sem super admin não lê nem registra', async () => {
    m.guard.mockRejectedValue(new Error('NOT_FOUND'));

    await expect(csv()).rejects.toThrow('NOT_FOUND');
    expect(m.rows).not.toHaveBeenCalled();
    expect(m.audit).not.toHaveBeenCalled();
  });

  // O nome do caso vai para o manifesto de QA, que recusa barra invertida: por isso o rótulo.
  it.each([
    ['link', '=HYPERLINK("http://x";"ver")'],
    ['sinal de mais', '+1+1'],
    ['sinal de menos', '-2+3'],
    ['arroba', '@SUM(A1)'],
    ['tabulação antes', '\t=1'],
    ['espaços antes', '  =1'],
    ['retorno de carro antes', '\r=1'],
  ])('texto escrito por usuário não vira fórmula: %s', async (_caso, value) => {
    m.rows.mockResolvedValue([
      row({
        clinicName: value,
        userName: value,
        title: value,
        description: value,
        browser: value,
        platform: value,
      }),
    ]);

    const body = await csv();
    const safe = `"'${value.replace(/"/g, '""')}"`;

    expect(body.split(safe)).toHaveLength(7);
  });

  it('mantém texto comum, dobra aspas e registra a exportação', async () => {
    const body = await csv();

    expect(body).toContain('"Texto comum, com ""aspas""."');
    expect(body).toContain('"Filtro"');
    expect(m.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'feedback.exported',
        payload: expect.objectContaining({ rowCount: 1 }),
      }),
      expect.any(Function),
    );
  });
});
