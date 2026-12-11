import { describe, expect, it } from 'vitest';

import { renderPartnerCodeEmail, renderPartnerInviteEmail } from './partner-invite';

const token = 'a'.repeat(64);
const origin = 'https://app.qoro.test';
const inviteUrl = `${origin}/parceiro/convite#t=${token}`;
const render = (url: string, clinicName = 'Clínica & <Vida>') =>
  renderPartnerInviteEmail({
    inviteUrl: url,
    expectedOrigin: origin,
    clinicName,
    kind: 'marketing',
  });

describe('e-mail do convite de parceiro', () => {
  it('diz quem convidou e como quê, com o conteúdo escapado', () => {
    const result = render(inviteUrl, 'Clínica &\r\n<Vida>');
    expect(result.subject).toBe('Convite de Clínica & <Vida> no Qoro');
    expect(result.text).toContain('como agência de marketing');
    expect(result.text).toContain(inviteUrl);
    expect(result.html).toContain('Clínica &amp; &lt;Vida&gt;');
    expect(result.html).not.toContain('<Vida>');
    expect(result.html).toContain(`href="${inviteUrl}"`);
  });

  it.each([
    `https://outro.test/parceiro/convite#t=${token}`,
    `http://app.qoro.test/parceiro/convite#t=${token}`,
    `${origin}/join#t=${token}`,
    `${origin}/parceiro/convite?t=${token}`,
    `${origin}/parceiro/convite#t=${token}&next=%2Fx`,
    `${origin}/parceiro/convite#t=curto`,
  ])('recusa destino fora do contrato: %s', (url) => {
    expect(() => render(url)).toThrow('[email]');
  });

  it('o e-mail de código só aceita dígitos', () => {
    const result = renderPartnerCodeEmail({ code: '12345678', clinicName: 'Clínica' });
    expect(result.text).toContain('12345678');
    expect(result.subject).not.toContain('12345678');
    expect(() => renderPartnerCodeEmail({ code: '<b>', clinicName: 'x' })).toThrow('[email]');
  });
});
