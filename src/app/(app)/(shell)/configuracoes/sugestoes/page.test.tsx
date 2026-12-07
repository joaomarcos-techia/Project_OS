// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A página lê o usuário por `requirePageUser` (sessão morta vai para /login, OBS-001). Aqui ele
// delega ao `requireUser` simulado, para os cenários continuarem os mesmos; o redirecionamento
// tem teste próprio em `src/lib/auth/page-guard.test.ts`.
vi.mock('@/lib/auth/page-guard', () => ({
  requirePageUser: async () => (await import('@/lib/auth/tenant-context')).requireUser(),
}));
vi.mock('@/lib/auth/tenant-context', () => ({
  requireClinicId: vi.fn(async () => 'clinic-a'),
  requireUser: vi.fn(async () => ({ userId: 'user-1' })),
}));
const { list, progress } = vi.hoisted(() => ({ list: vi.fn(), progress: vi.fn() }));
vi.mock('@/contexts/feedback/internal/suggestions', () => ({
  listOwnFeedbackSuggestions: list,
  getOwnFeedbackProgress: progress,
}));
vi.mock('@/contexts/tenancy/queries', () => ({
  getClinicTimezone: vi.fn(async () => 'Asia/Tokyo'),
}));
vi.mock('./feedback-form', () => ({ FeedbackForm: () => null }));

import SugestoesPage from './page';

const suggestion = {
  id: 'suggestion-1',
  title: 'Melhorar a agenda',
  status: 'received',
  createdAt: '2026-09-14T20:00:00.000Z',
};
const open = async (params: Record<string, string | string[]> = {}) =>
  render(await SugestoesPage({ searchParams: Promise.resolve(params) }));

beforeEach(() => {
  list.mockReset().mockResolvedValue({ items: [suggestion], nextCursor: null });
  progress.mockReset().mockResolvedValue(null);
});
afterEach(cleanup);

describe('SugestoesPage', () => {
  it('data a sugestão no fuso da clínica', async () => {
    await open();

    // 20:00Z já é dia 15 em Tóquio, e ainda dia 14 em São Paulo.
    expect(screen.getByText('15/09/2026')).toBeTruthy();
    expect(progress).not.toHaveBeenCalled();
  });

  it('acompanha o protocolo do próprio autor, com datas no fuso da clínica', async () => {
    progress.mockResolvedValue({
      suggestion: { ...suggestion, status: 'planned' },
      steps: [
        { status: 'received', at: '2026-09-14T20:00:00.000Z' },
        { status: 'planned', at: '2026-09-15T20:00:00.000Z' },
      ],
    });
    await open({ protocolo: 'suggestion-1' });

    expect(progress).toHaveBeenCalledWith('clinic-a', 'user-1', 'suggestion-1');
    const steps = within(screen.getByRole('list', { name: 'Andamento' })).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual([
      expect.stringMatching(/15\/09\/2026,? 05:00/u),
      expect.stringMatching(/16\/09\/2026,? 05:00/u),
    ]);
  });

  it('protocolo sem registro visível recebe uma resposta única', async () => {
    await open({ protocolo: 'de-outra-pessoa' });
    expect(screen.getByRole('alert').textContent).toContain('Protocolo indisponível');
  });

  it('pagina o histórico e ignora parâmetro repetido', async () => {
    list.mockResolvedValue({ items: [suggestion], nextCursor: '2026-09-14T20:00:00.000000Z_id' });
    await open({ cursor: 'anterior', protocolo: ['a', 'b'] });

    expect(list).toHaveBeenCalledWith('clinic-a', 'user-1', 'anterior');
    expect(progress).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Envios anteriores' }).getAttribute('href')).toBe(
      '/configuracoes/sugestoes?cursor=2026-09-14T20%3A00%3A00.000000Z_id',
    );
    expect(screen.getByRole('link', { name: 'Mais recentes' })).toBeTruthy();
  });
});
