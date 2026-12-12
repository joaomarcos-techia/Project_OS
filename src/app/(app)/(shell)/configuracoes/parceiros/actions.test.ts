/** X-03: depois de gravar, a action tenta o envio pela fila e diz a verdade na tela. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invitePartner: vi.fn(),
  replacePartner: vi.fn(),
  resendPartnerInvite: vi.fn(),
  runNow: vi.fn(),
  isSent: vi.fn(),
  revalidatePath: vi.fn(),
  capture: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('@/app/api/cron/outbox/process-soon', () => ({ runOutboxSelectionsNow: mocks.runNow }));
vi.mock('@/contexts/identity/internal/partner-seats', () => ({
  invitePartner: mocks.invitePartner,
  replacePartner: mocks.replacePartner,
  resendPartnerInvite: mocks.resendPartnerInvite,
  changePartnerSeat: vi.fn(),
  isPartnerInviteSent: mocks.isSent,
  PartnerSeatError: class extends Error {},
}));
vi.mock('@/lib/auth/action-guard', () => ({
  authorizeAction: vi.fn(async () => ({
    ok: true,
    clinicId: '11111111-1111-4111-8111-111111111111',
    user: { userId: '22222222-2222-4222-8222-222222222222' },
  })),
}));
vi.mock('@/lib/auth/rate-limit', () => ({
  assertInviteAllowed: vi.fn(async () => ({ ok: true })),
  assertResendInviteAllowed: vi.fn(async () => ({ ok: true })),
}));
vi.mock('@/lib/observability/capture', () => ({ captureBackgroundError: mocks.capture }));

import { invitePartnerAction, replacePartnerAction, resendPartnerInviteAction } from './actions';

const key = '33333333-3333-4333-8333-333333333333';
const linkId = '44444444-4444-4444-8444-444444444444';
const email = 'contador@parceiro.invalid';

const commands = [
  [
    'convidar',
    () =>
      invitePartnerAction({
        kind: 'contabil',
        email,
        history: 'doze_meses',
        idempotencyKey: key,
      }),
  ],
  [
    'substituir',
    () =>
      replacePartnerAction({
        linkId,
        email,
        history: 'doze_meses',
        version: 2,
        idempotencyKey: key,
      }),
  ],
  ['reenviar', () => resendPartnerInviteAction({ linkId, idempotencyKey: key })],
] as const;

describe.each(commands)('%s: e-mail pela fila', (_name, run) => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.runNow.mockResolvedValue({ processed: 1, failed: 0 });
    mocks.isSent.mockResolvedValue(true);
  });

  it('roda só o evento deste pedido e confirma', async () => {
    await expect(run()).resolves.toEqual({ ok: true });
    expect(mocks.runNow).toHaveBeenCalledWith([
      { eventType: 'identity.partner_invite.requested', idempotencyKeys: [key] },
    ]);
    expect(mocks.isSent).toHaveBeenCalledWith({
      clinicId: '11111111-1111-4111-8111-111111111111',
      requestKey: key,
    });
  });

  it('avisa que o e-mail ainda não saiu quando o envio falha, e atualiza a tela', async () => {
    mocks.runNow.mockResolvedValue({ processed: 0, failed: 1 });
    mocks.isSent.mockResolvedValue(false);
    await expect(run()).resolves.toEqual({ error: expect.stringContaining('ainda não saiu') });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/configuracoes/parceiros');
  });

  it('repetir a confirmação enquanto o evento espera não vira sucesso', async () => {
    mocks.runNow.mockResolvedValue({ processed: 0, failed: 0 });
    mocks.isSent.mockResolvedValue(false);
    await expect(run()).resolves.toEqual({ error: expect.stringContaining('ainda não saiu') });
  });

  it('confirma quando o cron já tinha enviado antes desta tentativa', async () => {
    mocks.runNow.mockResolvedValue({ processed: 0, failed: 0 });
    await expect(run()).resolves.toEqual({ ok: true });
  });

  it('falha da própria fila não vira erro de tela genérico', async () => {
    mocks.runNow.mockRejectedValue(new Error('banco indisponível'));
    await expect(run()).resolves.toEqual({ error: expect.stringContaining('ainda não saiu') });
    expect(mocks.capture).toHaveBeenCalled();
  });
});
