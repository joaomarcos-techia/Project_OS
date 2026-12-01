// @vitest-environment happy-dom
/**
 * S6-A — aviso de coleta do CPF de usuários no alcance TISS: diz por que, para quem, o que depende, como é protegido,
 * quem vê, a alternativa do conselho e os direitos; aponta a Política de Privacidade; não finge consentimento.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { CpfCollectionNotice, cpfNoticeItems, PRIVACY_POLICY_URL } from './cpf-collection-notice';

afterEach(cleanup);

const REQUIRED = ['who', 'why', 'depends', 'protection', 'access', 'alternative', 'rights'];

describe.each(['member', 'self'] as const)('aviso de coleta do CPF (%s)', (audience) => {
  it('traz todos os itens exigidos, com título acessível e link da Política de Privacidade', () => {
    render(<CpfCollectionNotice audience={audience} id="t" />);
    const region = screen.getByRole('region', { name: /antes de registrar/iu });
    for (const key of REQUIRED) expect(region.querySelector(`[data-notice-item="${key}"]`)).not.toBeNull();
    const link = within(region).getByRole('link', { name: /política de privacidade/iu });
    expect(link.getAttribute('href')).toBe(PRIVACY_POLICY_URL);
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('não apresenta caixa de consentimento nem linguagem de aceite (a base legal não é consentimento)', () => {
    const { container } = render(<CpfCollectionNotice audience={audience} id="t" />);
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).not.toMatch(/consint|concordo|aceito|autorizo/iu);
  });

  it('é fiel ao sistema: requisito 41, cifrado, máscara de 2 dígitos, sem envio a operadora, art. 18', () => {
    const text = cpfNoticeItems(audience)
      .map((i) => i.body)
      .join(' ');
    expect(text).toMatch(/requisito 41/u);
    expect(text).toMatch(/cifrado/u);
    expect(text).toMatch(/2 dígitos verificadores/u);
    expect(text).toMatch(/não é enviado às operadoras/u);
    expect(text).toMatch(/art\. 18 da LGPD/u);
    // Igual à Política: o código de verificação não é o CPF nem anonimiza.
    expect(text).toMatch(/não é o CPF e não o torna anônimo/u);
    expect(text).not.toMatch(/\bhash\b/iu);
    expect(text).toMatch(/não opera Convênios/u);
    // Nenhum número de CPF de exemplo que pareça real.
    expect(text).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}/u);
  });
});

describe('diferenças entre quem registra pelos outros e quem registra o próprio', () => {
  it('member: só quem não tem conselho; profissional pelo conselho; não fala pelo CPF de paciente; pede informar a pessoa', () => {
    render(<CpfCollectionNotice audience="member" id="m" />);
    const items = Object.fromEntries(cpfNoticeItems('member').map((i) => [i.key, i.body]));
    expect(items.who).toMatch(/SEM registro em conselho/u);
    expect(items.alternative).toMatch(/conselho, número e UF/u);
    // O CPF do paciente é obrigatório no cadastro de pacientes (regra própria): o aviso não pode dizer que é opcional.
    expect(items.alternative).toMatch(/não trata do CPF dos pacientes/u);
    expect(JSON.stringify(cpfNoticeItems('member'))).not.toMatch(/opcional/u);
    expect(items.rights).toMatch(/clínica é a controladora/u);
    expect(screen.getByText(/informe a pessoa/iu)).toBeTruthy();
  });

  it('título no nível pedido pela página e link que avisa a nova aba', () => {
    render(<CpfCollectionNotice audience="self" id="h" headingLevel="h2" />);
    expect(screen.getByRole('heading', { level: 2, name: /antes de registrar o seu cpf/iu })).toBeTruthy();
    expect(screen.getByRole('link', { name: /abre em outra aba/iu })).toBeTruthy();
  });

  it('self: o suporte registra o próprio CPF; sem instrução de informar terceiros', () => {
    const { container } = render(<CpfCollectionNotice audience="self" id="s" />);
    const items = Object.fromEntries(cpfNoticeItems('self').map((i) => [i.key, i.body]));
    expect(items.who).toMatch(/registra o próprio CPF/u);
    expect(container.querySelector('[data-notice-item="inform"]')).toBeNull();
  });
});
