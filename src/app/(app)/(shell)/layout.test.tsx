import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PERMISSIONS } from '@/lib/auth/permissions';

const m = vi.hoisted(() => ({ getCurrentUser: vi.fn(), loadTrialAccess: vi.fn() }));

vi.mock('@/lib/auth/tenant-context', () => ({ getCurrentUser: m.getCurrentUser }));
vi.mock('./_painel/trial-access-request', () => ({
  loadTrialAccessForRequest: m.loadTrialAccess,
}));
vi.mock('@/components/painel/shell-identity', () => ({
  getShellIdentity: async () => ({ userName: 'QA', userRole: 'QA', clinicName: 'Clínica QA' }),
}));
vi.mock('@/components/painel/painel-shell', () => ({
  PainelShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/lib/impersonation', () => ({ getImpersonationView: async () => null }));
vi.mock('@/lib/platform-announcements', () => ({ getActiveAnnouncement: async () => null }));
vi.mock('./_painel/onboarding-progress', () => ({ currentOnboardingProgress: async () => null }));
vi.mock('@/contexts/onboarding', () => ({ TOUR_STEPS: [] }));
vi.mock('./_painel/product-tour', () => ({ ProductTour: () => null }));
vi.mock('./_painel/handoff-watcher', () => ({ HandoffWatcher: () => null }));
vi.mock('@/app/(app)/_lib/inactivity-guard-slot', () => ({ InactivityGuardSlot: () => null }));
vi.mock('@/app/(app)/_lib/last-access-notice', () => ({ LastAccessNotice: () => null }));
vi.mock('@/app/(app)/_lib/session-lock-redirect', () => ({ redirectToLogin: vi.fn() }));
vi.mock('@/components/admin/impersonation-banner', () => ({ ImpersonationBanner: () => null }));
vi.mock('@/components/shared/announcement-popup', () => ({ AnnouncementPopup: () => null }));
vi.mock('../../(admin)/admin/actions/impersonation', () => ({ stopImpersonationAction: vi.fn() }));

import ShellLayout from './layout';

async function render(permissions: string[]): Promise<string> {
  m.getCurrentUser.mockResolvedValue({
    id: 'qa',
    clinicId: 'clinica-qa',
    role: 'financial',
    isSuperAdmin: false,
    aal: 'aal1',
    permissions,
  });
  return renderToStaticMarkup(await ShellLayout({ children: <p>conteúdo</p> }));
}

describe('aviso da avaliação na casca', () => {
  beforeEach(() => {
    m.loadTrialAccess.mockResolvedValue({ restricted: true, usage: { patients: 1 } });
  });

  it('oferece a assinatura a quem gerencia configurações', async () => {
    const html = await render([PERMISSIONS.MANAGE_FINANCIAL, PERMISSIONS.MANAGE_SETTINGS]);
    expect(html).toContain('Avaliação do sistema');
    expect(html).toContain('href="/configuracoes/assinatura"');
  });

  it('mantém o aviso sem o link para o financeiro sem gestão de configurações', async () => {
    const html = await render([PERMISSIONS.MANAGE_FINANCIAL]);
    expect(html).toContain('Avaliação do sistema');
    expect(html).not.toContain('href="/configuracoes/assinatura"');
  });

  it('não mostra o aviso fora da avaliação', async () => {
    m.loadTrialAccess.mockResolvedValue(null);
    const html = await render([PERMISSIONS.MANAGE_SETTINGS]);
    expect(html).toContain('conteúdo');
    expect(html).not.toContain('Avaliação do sistema');
  });
});
