// @vitest-environment happy-dom
/**
 * S6-A na tela de configuração: o aviso de coleta do CPF aparece ANTES de qualquer campo, só para quem administra,
 * só com o registro instalado, a clínica no alcance TISS e alguém que precise de CPF. Sem módulo/assinatura, a tela
 * nem chega a ler documentos. Acesso e consultas simulados; o serviço e o banco são testados à parte
 * (`user-document-service.test.ts`, `scripts/security/user-identity-documents-db.ts`).
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as AccessModule from '../_lib/access';

const m = vi.hoisted(() => ({
  conveniosAccess: vi.fn(),
  getInsuranceSetup: vi.fn(),
  readUserDocumentStatus: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/convenios/configuracao',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  notFound: () => {
    throw new Error('404');
  },
}));
vi.mock('../_lib/access', async (orig) => {
  const real = await orig<typeof AccessModule>();
  return { ...real, conveniosAccess: m.conveniosAccess };
});
vi.mock('@/contexts/health-insurance/config-queries', () => ({
  getInsuranceSetup: m.getInsuranceSetup,
  INSURER_STATUS_LABELS: {},
  PROVIDER_ID_LABELS: {},
}));
vi.mock('@/contexts/health-insurance/user-documents', () => ({ readUserDocumentStatus: m.readUserDocumentStatus }));
vi.mock('../_lib/config-ui', () => ({
  NewInsurerForm: () => null,
  ProfessionalProfileForm: () => null,
  ProviderIdentityForm: () => null,
  UserDocumentForm: ({ member }: { member: { memberId: string } }) => (
    <div data-testid="cpf-form" data-member={member.memberId}>
      <input aria-label="CPF" />
    </div>
  ),
}));

import ConfiguracaoConveniosPage from './page';
import { accessFor, PROFILES } from '../_lib/access-fixture';

const SETUP = {
  readiness: [],
  settings: { contractorName: null, providerKind: null, cnesStatus: 'unknown', cnes: null },
  insurers: [],
  professionals: [],
  terminologyVersion: null,
  councils: [],
  ufs: [],
};
const council = { memberId: 'm-med', name: 'Dra. Sintética', active: true, masked: null, decision: { required: true, kind: 'council', satisfied: true } };
const noCpf = { memberId: 'm-rec', name: 'Recepção Sintética', active: true, masked: null, decision: { required: true, kind: 'cpf', satisfied: false } };
const withCpf = { memberId: 'm-fin', name: 'Financeiro Sintético', active: true, masked: '***.***.***-00', decision: { required: true, kind: 'cpf', satisfied: true } };
const inactive = { memberId: 'm-old', name: 'Ex-recepção', active: false, masked: null, decision: { required: true, kind: 'cpf', satisfied: false } };

beforeEach(() => {
  vi.clearAllMocks();
  m.conveniosAccess.mockResolvedValue(accessFor(PROFILES.gestor));
  m.getInsuranceSetup.mockResolvedValue(SETUP);
});
afterEach(cleanup);

const renderPage = async () => render(await ConfiguracaoConveniosPage());

describe('Documento dos usuários: aviso de coleta do CPF (S6-A)', () => {
  it('gestor, clínica no alcance, usuário sem conselho: o aviso aparece ANTES do campo de CPF', async () => {
    m.readUserDocumentStatus.mockResolvedValue({ installed: true, inScope: true, members: [council, noCpf, withCpf] });
    await renderPage();
    const notice = screen.getByTestId('cpf-collection-notice');
    const forms = screen.getAllByTestId('cpf-form');
    expect(forms.map((f) => f.getAttribute('data-member'))).toEqual(['m-rec', 'm-fin']);
    for (const form of forms) {
      // O aviso precede o formulário na ordem do documento (lido antes por leitor de tela e por quem rola a página).
      expect(notice.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.getByTestId('user-documents-missing').textContent).toMatch(/1 usuário ativo sem documento/u);
  });

  it('só profissionais identificados pelo conselho: nenhum CPF é pedido e o aviso não aparece', async () => {
    m.readUserDocumentStatus.mockResolvedValue({ installed: true, inScope: true, members: [council] });
    await renderPage();
    expect(screen.queryByTestId('cpf-collection-notice')).toBeNull();
    expect(screen.queryByTestId('cpf-form')).toBeNull();
  });

  it('usuário inativo sem CPF: nenhum campo nem aviso (não se coleta de quem saiu)', async () => {
    m.readUserDocumentStatus.mockResolvedValue({ installed: true, inScope: true, members: [council, inactive] });
    await renderPage();
    expect(screen.queryByTestId('cpf-collection-notice')).toBeNull();
    expect(screen.queryByTestId('cpf-form')).toBeNull();
  });

  it('clínica fora do alcance TISS (perfil TISS desligado): nenhum documento é pedido, sem aviso nem campo', async () => {
    m.readUserDocumentStatus.mockResolvedValue({ installed: true, inScope: false, members: [noCpf] });
    await renderPage();
    expect(screen.getByText(/nenhum documento de usuário é pedido/u)).toBeTruthy();
    expect(screen.queryByTestId('cpf-collection-notice')).toBeNull();
    expect(screen.queryByTestId('cpf-form')).toBeNull();
  });

  it('registro não instalado neste ambiente: aviso de ambiente, sem coleta', async () => {
    m.readUserDocumentStatus.mockResolvedValue({ installed: false, inScope: true, members: [] });
    await renderPage();
    expect(screen.queryByTestId('cpf-collection-notice')).toBeNull();
    expect(screen.queryByTestId('cpf-form')).toBeNull();
  });

  it.each([
    ['recepção', PROFILES.recepcao],
    ['financeiro', PROFILES.financeiro],
    ['médica', PROFILES.medica],
  ])('%s (sem configurar Convênios): a situação dos documentos nem é lida', async (_who, profile) => {
    m.conveniosAccess.mockResolvedValue(accessFor(profile));
    await renderPage();
    expect(m.readUserDocumentStatus).not.toHaveBeenCalled();
    expect(screen.queryByTestId('cpf-collection-notice')).toBeNull();
    expect(screen.queryByTestId('cpf-form')).toBeNull();
  });

  it('sem módulo, sem assinatura que inclua Convênios ou em avaliação: a tela de acesso responde e nada é lido', async () => {
    m.conveniosAccess.mockResolvedValue({ ok: false, view: <p data-testid="no-access">Convênios não está habilitado nesta clínica.</p> });
    await renderPage();
    expect(screen.getByTestId('no-access')).toBeTruthy();
    expect(m.getInsuranceSetup).not.toHaveBeenCalled();
    expect(m.readUserDocumentStatus).not.toHaveBeenCalled();
  });
});
