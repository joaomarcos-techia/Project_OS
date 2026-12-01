// @vitest-environment happy-dom
/**
 * S6-A no console: o suporte vê o aviso de coleta ANTES do campo do próprio CPF; sem super admin AAL2 o guard barra
 * antes de ler qualquer coisa; sem a 0173, nada é coletado.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ guard: vi.fn(), read: vi.fn() }));
vi.mock('../_lib/guard', () => ({ guardAdminAccess: m.guard }));
vi.mock('@/contexts/health-insurance', () => ({ readOwnPlatformStaffDocument: m.read }));
vi.mock('./document-form', () => ({
  PlatformDocumentForm: () => (
    <form data-testid="platform-cpf-form">
      <input aria-label="CPF" />
    </form>
  ),
}));

import PlatformDocumentPage from './page';

beforeEach(() => {
  vi.clearAllMocks();
  m.guard.mockResolvedValue(undefined);
  m.read.mockResolvedValue({ installed: true, masked: null });
});
afterEach(cleanup);

describe('/admin/documento (S6-A, suporte)', () => {
  it('mostra o aviso (variante do próprio titular) antes do campo', async () => {
    render(await PlatformDocumentPage());
    const notice = screen.getByTestId('cpf-collection-notice');
    expect(notice.getAttribute('data-audience')).toBe('self');
    const form = screen.getByTestId('platform-cpf-form');
    expect(notice.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sem a 0173 no ambiente: nenhum campo nem aviso', async () => {
    m.read.mockResolvedValue({ installed: false, masked: null });
    render(await PlatformDocumentPage());
    expect(screen.queryByTestId('cpf-collection-notice')).toBeNull();
    expect(screen.queryByTestId('platform-cpf-form')).toBeNull();
  });

  it('sem super admin AAL2: o guard barra antes de ler o documento', async () => {
    m.guard.mockRejectedValue(new Error('NEXT_NOT_FOUND'));
    await expect(PlatformDocumentPage()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(m.read).not.toHaveBeenCalled();
  });
});
