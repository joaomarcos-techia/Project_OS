import 'server-only';

import { isPartnerInviteToken, PARTNER_KIND_LABEL } from '@/lib/auth/partner-account';
import type { PartnerKind } from '@/lib/auth/partner-capabilities';

const LOCALHOST_NAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

export type PartnerEmail = { subject: string; text: string; html: string };

function escapeHtml(value: string): string {
  const replacements: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;',
  };
  return value.replace(/[&<>'"]/g, (character) => replacements[character] ?? character);
}

function displayText(value: string, fallback: string): string {
  return value.replace(/\s+/gu, ' ').trim().slice(0, 160) || fallback;
}

/** O link só pode apontar para a tela de aceite da própria aplicação, com o token no fragmento. */
function assertInviteUrl(raw: string, expectedOrigin: string): string {
  let url: URL;
  let origin: string;
  try {
    url = new URL(raw);
    origin = new URL(expectedOrigin).origin;
  } catch {
    throw new Error('[email] partner invite URL or origin is invalid');
  }
  const insecureLocal = url.protocol === 'http:' && LOCALHOST_NAMES.has(url.hostname);
  if ((url.protocol !== 'https:' && !insecureLocal) || url.origin !== origin) {
    throw new Error('[email] partner invite URL must use the application origin');
  }
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (
    url.username ||
    url.password ||
    url.search ||
    url.pathname !== '/parceiro/convite' ||
    [...fragment.keys()].join(',') !== 't' ||
    !isPartnerInviteToken(fragment.get('t'))
  ) {
    throw new Error('[email] partner invite URL has an invalid target');
  }
  return url.toString();
}

const SANS = "font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;";

function layout(subject: string, title: string, body: string): string {
  return `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px 16px;background:#eef3f4;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center">
    <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#fff;border:1px solid #d9dfe2;border-top:5px solid #00737e;border-radius:14px;">
      <tr><td style="padding:28px 28px 32px;${SANS}color:#4b5457;font-size:16px;line-height:1.65;">
        <p style="margin:0;font-size:13px;font-weight:700;color:#00737e;">Qoro</p>
        <h1 style="margin:12px 0 0;font-size:24px;line-height:1.3;color:#202b2d;">${escapeHtml(title)}</h1>
        ${body}
      </td></tr>
    </table>
    <p style="max-width:600px;${SANS}font-size:12px;color:#7a8284;">Qoro, gestão de clínicas. Este é um e-mail automático; não responda.</p>
  </td></tr></table>
</body>
</html>`;
}

export function renderPartnerInviteEmail(input: {
  inviteUrl: string;
  expectedOrigin: string;
  clinicName: string;
  kind: PartnerKind;
}): PartnerEmail {
  const inviteUrl = assertInviteUrl(input.inviteUrl, input.expectedOrigin);
  const safeUrl = escapeHtml(inviteUrl);
  const clinicName = displayText(input.clinicName, 'uma clínica');
  const subject = `Convite de ${clinicName} no Qoro`;
  const introduction = `${clinicName} convidou você para acessar o Qoro como ${PARTNER_KIND_LABEL[input.kind]}.`;
  const notice =
    'O convite vale por 7 dias, funciona uma vez e só com este endereço de e-mail. Se você não esperava este convite, ignore esta mensagem.';
  return {
    subject,
    text: [introduction, '', inviteUrl, '', notice].join('\n'),
    html: layout(
      subject,
      'Você recebeu um convite',
      `<p style="margin:16px 0 0;">${escapeHtml(introduction)}</p>
        <p style="margin:24px 0;"><a href="${safeUrl}" style="display:inline-block;background:#00737e;color:#fff;font-weight:700;text-decoration:none;border-radius:11px;padding:13px 26px;">Ver convite</a></p>
        <p style="margin:0;font-size:13px;word-break:break-all;">Se o botão não funcionar, copie este endereço:<br>${safeUrl}</p>
        <p style="margin:20px 0 0;font-size:13px;color:#7a8284;">${escapeHtml(notice)}</p>`,
    ),
  };
}

export function renderPartnerCodeEmail(input: { code: string; clinicName: string }): PartnerEmail {
  if (!/^\d{6,10}$/u.test(input.code)) throw new Error('[email] partner code is invalid');
  const clinicName = displayText(input.clinicName, 'uma clínica');
  const subject = 'Seu código de confirmação do Qoro';
  const introduction = `Use este código para confirmar seu e-mail e aceitar o convite de ${clinicName}:`;
  const notice =
    'O código vence em pouco tempo e funciona uma vez. Não envie este código a ninguém. Se você não pediu, ignore esta mensagem.';
  return {
    subject,
    text: [introduction, '', input.code, '', notice].join('\n'),
    html: layout(
      subject,
      'Confirme seu e-mail',
      `<p style="margin:16px 0 0;">${escapeHtml(introduction)}</p>
        <p style="margin:20px 0;font-family:'Courier New',monospace;font-size:30px;font-weight:700;letter-spacing:6px;color:#202b2d;">${escapeHtml(input.code)}</p>
        <p style="margin:0;font-size:13px;color:#7a8284;">${escapeHtml(notice)}</p>`,
    ),
  };
}
