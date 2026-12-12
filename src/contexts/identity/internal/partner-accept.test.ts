/**
 * Fluxo de aceite do convite de parceiro (T-PAR-02), com Auth, banco e e-mail em dublês com estado.
 * As garantias do banco (e-mail confirmado, prazo, elegibilidade, equipe ou parceiro) são provadas
 * em PostgreSQL real por `scripts/security/partner-seats-db.ts`.
 */
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const EMAIL = 'contador@parceiro.invalid';
const CODE = '12345678';
const TOKEN = 'a'.repeat(64);

interface FakeUser {
  id: string;
  email: string;
  email_confirmed_at?: string | undefined;
  last_sign_in_at?: string | undefined;
  identities?: Array<{ provider: string }> | undefined;
  confirmed_at?: string | undefined;
  factors?: Array<{ id: string }> | undefined;
  app_metadata: Record<string, unknown>;
}

const m = vi.hoisted(() => ({
  execute: vi.fn(),
  createServerClient: vi.fn(),
  clearSelector: vi.fn(),
  createAdminClient: vi.fn(),
  findAdminUserByEmail: vi.fn(),
  readAuthoritativeProfile: vi.fn(),
  sendTransactionalEmail: vi.fn(),
  getPlatformSetting: vi.fn(),
  getAal: vi.fn(),
  enrollTotp: vi.fn(),
  verifyTotpEnroll: vi.fn(),
  challengeAndVerify: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ dbAdmin: { execute: m.execute } }));
vi.mock('@/lib/auth/supabase-server', () => ({
  createServerClient: m.createServerClient,
  clearSupabaseSessionSelector: m.clearSelector,
}));
vi.mock('@/lib/auth/supabase-admin', () => ({
  createAdminClient: m.createAdminClient,
  findAdminUserByEmail: m.findAdminUserByEmail,
}));
vi.mock('@/lib/auth/tenant-context', () => ({
  readAuthoritativeProfile: m.readAuthoritativeProfile,
}));
vi.mock('@/lib/email/resend', () => ({ sendTransactionalEmail: m.sendTransactionalEmail }));
vi.mock('@/lib/platform-settings', () => ({ getPlatformSetting: m.getPlatformSetting }));
vi.mock('@/lib/auth/mfa', () => ({
  getAal: m.getAal,
  enrollTotp: m.enrollTotp,
  verifyTotpEnroll: m.verifyTotpEnroll,
  challengeAndVerify: m.challengeAndVerify,
}));
vi.mock('@/lib/observability/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock('./partner-seats', () => ({ PARTNER_FLAG: 'parceiros' }));

import {
  acceptInviteLink,
  confirmPartnerCode,
  confirmPartnerInvite,
  enrollPartnerMfa,
  hasOpenPartnerInvite,
  listPartnerAccess,
  readPartnerInvite,
  sendPartnerCode,
  setPartnerPassword,
  verifyPartnerMfa,
} from './partner-accept';

const world = {
  open: true as boolean,
  link: {
    id: 'convite-1',
    status: 'convidado',
    kind: 'contabil',
    email: EMAIL,
    expired: false,
    userId: null as string | null,
    clinicName: 'Clínica sintética',
    eligible: true,
  },
  linkMissing: false,
  user: null as FakeUser | null,
  signedIn: false,
  aal: 'aal1',
  factorVerified: false,
  staff: false,
  hasLink: false,
};

const admin = {
  createUser: vi.fn(),
  updateUserById: vi.fn(),
  generateLink: vi.fn(),
  deleteUser: vi.fn(),
  getUserById: vi.fn(),
};

const dialect = new PgDialect();
const queryText = (query: SQL) => dialect.sqlToQuery(query).sql;
const acceptCalls = () =>
  m.execute.mock.calls.filter(([q]) => queryText(q as SQL).includes('parceiro_convite_aceitar'));

function account(overrides: Partial<FakeUser> = {}): FakeUser {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    email: EMAIL,
    email_confirmed_at: '2026-12-01T00:00:00Z',
    identities: [{ provider: 'email' }],
    app_metadata: {},
    ...overrides,
  };
}

const sessionClient = {
  auth: {
    getUser: async () => ({ data: { user: world.signedIn ? world.user : null } }),
    verifyOtp: vi.fn(async ({ token }: { token: string }) => {
      if (token !== CODE || !world.user) return { data: { user: null }, error: { code: 'otp' } };
      world.user.email_confirmed_at = '2026-12-11T00:00:00Z';
      world.signedIn = true;
      return { data: { user: world.user }, error: null };
    }),
    updateUser: vi.fn(async () => ({ error: null as { code: string } | null })),
    signOut: vi.fn(async () => ({ error: null })),
    mfa: {
      listFactors: async () => {
        const totp = world.factorVerified ? [{ id: 'fator', status: 'verified' }] : [];
        return { data: { totp, all: totp }, error: null };
      },
      unenroll: vi.fn(),
    },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  world.open = true;
  Object.assign(world.link, {
    status: 'convidado',
    expired: false,
    userId: null,
    eligible: true,
  });
  world.linkMissing = false;
  world.user = null;
  world.signedIn = false;
  world.aal = 'aal1';
  world.factorVerified = false;
  world.staff = false;
  world.hasLink = false;

  m.getPlatformSetting.mockImplementation(async () => world.open);
  m.execute.mockImplementation(async (query: SQL) => {
    const text = queryText(query);
    if (text.includes('parceiro_convite_aceitar')) {
      world.link.status = 'ativo';
      world.link.userId = world.user!.id;
      return [{ link_id: 'vinculo' }];
    }
    if (text.includes('FROM public.clinic_partner_links WHERE user_id'))
      return world.hasLink ? [{ achou: 1 }] : [];
    if (text.includes('convite_token_sha256 ='))
      return world.linkMissing ? [] : [{ ...world.link }];
    return [{ achou: 1 }];
  });
  m.createServerClient.mockResolvedValue(sessionClient);
  m.findAdminUserByEmail.mockImplementation(async () =>
    world.user ? { kind: 'found', user: world.user } : { kind: 'missing' },
  );
  m.readAuthoritativeProfile.mockImplementation(async () => (world.staff ? { id: 'x' } : null));
  admin.createUser.mockImplementation(async (input: { app_metadata: Record<string, unknown> }) => {
    world.user = account({ email_confirmed_at: undefined, app_metadata: input.app_metadata });
    return { data: { user: world.user }, error: null };
  });
  admin.deleteUser.mockImplementation(async () => {
    world.user = null;
    return { error: null };
  });
  admin.getUserById.mockImplementation(async () =>
    world.user
      ? { data: { user: structuredClone(world.user) }, error: null }
      : { data: { user: null }, error: { code: 'user_not_found' } },
  );
  admin.updateUserById.mockImplementation(
    async (_id: string, input: { app_metadata: Record<string, unknown> }) => {
      Object.assign(world.user!.app_metadata, input.app_metadata);
      return { error: null };
    },
  );
  admin.generateLink.mockImplementation(async () => ({
    data: { user: world.user, properties: { email_otp: CODE } },
    error: null,
  }));
  m.createAdminClient.mockReturnValue({ auth: { admin } });
  m.sendTransactionalEmail.mockResolvedValue({ providerMessageId: 'email_1' });
  m.getAal.mockImplementation(async () => world.aal);
  m.enrollTotp.mockResolvedValue({ factorId: 'novo', qrCodeSvg: 'data:svg', secret: 'SEGREDO' });
  m.verifyTotpEnroll.mockImplementation(async () => {
    world.factorVerified = true;
    world.aal = 'aal2';
  });
  m.challengeAndVerify.mockImplementation(async () => {
    world.aal = 'aal2';
  });
});

const step = async () => (await readPartnerInvite(TOKEN)).step;

describe('conta nova: do link ao vínculo ativo', () => {
  it('código por e-mail, senha própria, segundo fator e só então o aceite', async () => {
    expect(await readPartnerInvite(TOKEN)).toEqual({
      step: 'send_code',
      invite: {
        clinicName: 'Clínica sintética',
        kind: 'contabil',
        emailMasked: 'c***@parceiro.invalid',
      },
    });

    expect(await sendPartnerCode(TOKEN)).toEqual({ ok: true });
    expect(admin.createUser).toHaveBeenCalledWith({
      email: EMAIL,
      email_confirm: false,
      app_metadata: { qoro_partner: { password: 'pending', invite: 'convite-1' } },
    });
    const mail = m.sendTransactionalEmail.mock.calls[0]![0];
    expect(mail.to).toBe(EMAIL);
    expect(mail.text).toContain(CODE);
    expect(mail.idempotencyKey).toMatch(/^partner-code\/[a-f0-9]{64}$/u);
    expect(mail.idempotencyKey).not.toContain(CODE);

    expect(await confirmPartnerCode(TOKEN, '00000000')).toMatchObject({ ok: false });
    expect(await step()).toBe('send_code');
    expect(await confirmPartnerCode(TOKEN, CODE)).toEqual({ ok: true });
    expect(m.clearSelector).toHaveBeenCalled();

    expect(await step()).toBe('password');
    expect(await confirmPartnerInvite(TOKEN)).toMatchObject({ ok: false });
    expect(await setPartnerPassword(TOKEN, 'Senha#sintetica1')).toEqual({ ok: true });
    expect(sessionClient.auth.signOut).toHaveBeenCalledWith({ scope: 'others' });

    expect(await step()).toBe('mfa_enroll');
    expect(await confirmPartnerInvite(TOKEN)).toMatchObject({ ok: false });
    expect(acceptCalls()).toHaveLength(0);
    expect(await enrollPartnerMfa(TOKEN)).toMatchObject({ ok: true, factorId: 'novo' });
    expect(await verifyPartnerMfa(TOKEN, '12345', 'novo')).toMatchObject({ ok: false });
    expect(await verifyPartnerMfa(TOKEN, '123456', 'novo')).toEqual({ ok: true });

    expect(await step()).toBe('confirm');
    expect(await confirmPartnerInvite(TOKEN)).toEqual({ ok: true });
    expect(acceptCalls()).toHaveLength(1);
    expect(await step()).toBe('accepted');
    expect(await confirmPartnerInvite(TOKEN)).toEqual({ ok: true });
    expect(acceptCalls()).toHaveLength(1);
    expect(admin.deleteUser).not.toHaveBeenCalled();
  });

  it('o código não volta para o navegador', async () => {
    const result = await sendPartnerCode(TOKEN);
    expect(JSON.stringify(result)).not.toContain(CODE);
    expect(JSON.stringify(await readPartnerInvite(TOKEN))).not.toContain(CODE);
  });
});

describe('contas que já existem', () => {
  it('confirmada: entra, confirma o segundo fator e aceita', async () => {
    world.user = account();
    expect(await step()).toBe('login');
    world.signedIn = true;
    world.factorVerified = true;
    expect(await step()).toBe('mfa_verify');
    expect(await verifyPartnerMfa(TOKEN, '123456', undefined)).toEqual({ ok: true });
    expect(await confirmPartnerInvite(TOKEN)).toEqual({ ok: true });
    expect(admin.createUser).not.toHaveBeenCalled();
  });

  it('não confirmada, de terceiro, sem perfil, vínculo, login nem outra identidade: apagada e recriada (S2-06)', async () => {
    world.user = account({
      email_confirmed_at: undefined,
      identities: [{ provider: 'email' }],
      app_metadata: {},
    });
    const terceiro = world.user.id;

    expect(await sendPartnerCode(TOKEN)).toEqual({ ok: true });
    expect(admin.deleteUser).toHaveBeenCalledWith(terceiro);
    expect(admin.createUser).toHaveBeenCalledWith({
      email: EMAIL,
      email_confirm: false,
      app_metadata: { qoro_partner: { password: 'pending', invite: 'convite-1' } },
    });
    expect(admin.deleteUser.mock.invocationCallOrder[0]!).toBeLessThan(
      admin.createUser.mock.invocationCallOrder[0]!,
    );
    expect(admin.createUser.mock.invocationCallOrder[0]!).toBeLessThan(
      admin.generateLink.mock.invocationCallOrder[0]!,
    );
    expect(m.sendTransactionalEmail).toHaveBeenCalledTimes(1);
  });

  it('apagar a conta de terceiro falha: nada é recriado nem enviado', async () => {
    world.user = account({ email_confirmed_at: undefined });
    admin.deleteUser.mockResolvedValueOnce({ error: { code: 'x' } });

    expect(await sendPartnerCode(TOKEN)).toMatchObject({ ok: false });
    expect(admin.createUser).not.toHaveBeenCalled();
    expect(m.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it.each([
    ['sem lista de identidades', () => (world.user!.identities = undefined)],
    ['com lista de identidades vazia', () => (world.user!.identities = [])],
    ['com fator MFA cadastrado', () => (world.user!.factors = [{ id: 'f1' }])],
    ['com confirmed_at preenchido', () => (world.user!.confirmed_at = '2026-12-01T00:00:00Z')],
  ])(
    'dados do Auth incompletos ou de uso (%s): a conta é conservada, nunca apagada (S2-06)',
    async (_what, change) => {
      world.user = account({ email_confirmed_at: undefined });
      change();
      expect(await sendPartnerCode(TOKEN)).toEqual({ ok: true });
      expect(admin.deleteUser).not.toHaveBeenCalled();
      expect(admin.createUser).not.toHaveBeenCalled();
      expect(world.user!.app_metadata).toEqual({ qoro_partner: { password: 'pending' } });
    },
  );

  it('a leitura atual do Auth mostra uso depois da busca por e-mail: conserva a conta', async () => {
    world.user = account({ email_confirmed_at: undefined });
    admin.getUserById.mockResolvedValueOnce({
      data: { user: { ...world.user, last_sign_in_at: '2026-12-11T10:00:00Z' } },
      error: null,
    });

    expect(await sendPartnerCode(TOKEN)).toEqual({ ok: true });
    expect(admin.deleteUser).not.toHaveBeenCalled();
    expect(admin.createUser).not.toHaveBeenCalled();
  });

  it('sem conseguir ler a conta no Auth antes de apagar: nada é apagado, recriado nem enviado', async () => {
    world.user = account({ email_confirmed_at: undefined });
    admin.getUserById.mockResolvedValueOnce({ data: { user: null }, error: { code: 'x' } });

    expect(await sendPartnerCode(TOKEN)).toMatchObject({ ok: false });
    expect(admin.deleteUser).not.toHaveBeenCalled();
    expect(admin.createUser).not.toHaveBeenCalled();
    expect(m.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('perfil aparece entre a busca e a exclusão: a conta fica e o convite mudou de situação', async () => {
    world.user = account({ email_confirmed_at: undefined });
    m.readAuthoritativeProfile.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'perfil' });

    expect(await sendPartnerCode(TOKEN)).toMatchObject({ ok: false });
    expect(admin.deleteUser).not.toHaveBeenCalled();
    expect(admin.createUser).not.toHaveBeenCalled();
    expect(m.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it.each([
    ['com vínculo', () => (world.hasLink = true)],
    ['com login', () => (world.user!.last_sign_in_at = '2026-12-10T00:00:00Z')],
    ['com outra identidade', () => (world.user!.identities = [{ provider: 'google' }])],
  ])(
    'não confirmada %s não é apagada: marca senha pendente ANTES de gerar o código (P-28)',
    async (_what, change) => {
      world.user = account({ email_confirmed_at: undefined });
      change();
      expect(await sendPartnerCode(TOKEN)).toEqual({ ok: true });
      expect(admin.deleteUser).not.toHaveBeenCalled();
      expect(admin.createUser).not.toHaveBeenCalled();
      expect(admin.updateUserById.mock.invocationCallOrder[0]!).toBeLessThan(
        admin.generateLink.mock.invocationCallOrder[0]!,
      );
      expect(world.user!.app_metadata).toEqual({ qoro_partner: { password: 'pending' } });
    },
  );

  it('conta que este convite criou: o link reaberto retoma sem apagar (S2-07)', async () => {
    world.user = account({
      email_confirmed_at: undefined,
      app_metadata: { qoro_partner: { password: 'pending', invite: 'convite-1' } },
    });

    expect(await sendPartnerCode(TOKEN)).toEqual({ ok: true });
    expect(admin.deleteUser).not.toHaveBeenCalled();
    expect(admin.createUser).not.toHaveBeenCalled();
  });

  it('sem conseguir marcar, não envia código', async () => {
    world.user = account({ email_confirmed_at: undefined });
    world.hasLink = true;
    admin.updateUserById.mockResolvedValue({ error: { code: 'x' } });
    expect(await sendPartnerCode(TOKEN)).toMatchObject({ ok: false });
    expect(m.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('código que pertence a outra conta não é aceito', async () => {
    world.user = account({ email_confirmed_at: undefined });
    sessionClient.auth.verifyOtp.mockResolvedValueOnce({
      data: { user: account({ id: 'outro' }) },
      error: null,
    });
    expect(await confirmPartnerCode(TOKEN, CODE)).toMatchObject({ ok: false });
  });

  it('definir a senha preserva o convite que criou a conta', async () => {
    world.user = account({
      app_metadata: { qoro_partner: { password: 'pending', invite: 'convite-1' } },
    });
    world.signedIn = true;

    expect(await setPartnerPassword(TOKEN, 'Senha#sintetica1')).toEqual({ ok: true });
    expect(world.user.app_metadata).toEqual({
      qoro_partner: { password: 'set', invite: 'convite-1' },
    });
  });

  it.each([
    ['devolve erro', async () => ({ error: { code: 'x' } })],
    [
      'é rejeitado',
      async () => {
        throw new Error('rede');
      },
    ],
  ])('encerramento das outras sessões que %s não conclui a senha', async (_how, signOut) => {
    world.user = account({ app_metadata: { qoro_partner: { password: 'pending' } } });
    world.signedIn = true;
    sessionClient.auth.signOut.mockImplementationOnce(signOut as never);

    expect(await setPartnerPassword(TOKEN, 'Senha#sintetica1')).toMatchObject({ ok: false });
    expect(admin.updateUserById).not.toHaveBeenCalled();
    expect(await step()).toBe('password');
  });

  it('senha já gravada e marca perdida: a nova tentativa conclui', async () => {
    world.user = account({ app_metadata: { qoro_partner: { password: 'pending' } } });
    world.signedIn = true;
    sessionClient.auth.updateUser.mockResolvedValueOnce({ error: { code: 'same_password' } });
    expect(await setPartnerPassword(TOKEN, 'Senha#sintetica1')).toEqual({ ok: true });
    expect(await step()).toBe('mfa_enroll');
  });
});

describe('recusas', () => {
  it.each(['', 'curto', 'A'.repeat(64), null])(
    'token malformado (%s) nem consulta o banco',
    async (token) => {
      expect(await readPartnerInvite(token)).toEqual({ step: 'invalid' });
      expect(m.execute).not.toHaveBeenCalled();
    },
  );

  it('interruptor desligado: fechado, sem consultar convite', async () => {
    world.open = false;
    expect(await readPartnerInvite(TOKEN)).toEqual({ step: 'closed' });
    expect(m.execute).not.toHaveBeenCalled();
    expect(await listPartnerAccess('x')).toEqual([]);
    expect(await hasOpenPartnerInvite(EMAIL)).toBe(false);
  });

  it('token desconhecido, cancelado ou revogado: inválido, sem dados do convite', async () => {
    world.linkMissing = true;
    expect(await readPartnerInvite(TOKEN)).toEqual({ step: 'invalid' });
    world.linkMissing = false;
    for (const status of ['cancelado', 'revogado', 'suspenso', 'ativo']) {
      world.link.status = status;
      expect(await readPartnerInvite(TOKEN)).toEqual({ step: 'invalid' });
    }
  });

  it('vencido responde igual a link inexistente, sem dados e sem conta criada', async () => {
    world.linkMissing = true;
    const unknown = await readPartnerInvite(TOKEN);
    world.linkMissing = false;
    world.link.expired = true;
    expect(await readPartnerInvite(TOKEN)).toEqual(unknown);
    world.link.expired = false;
    world.link.status = 'expirado';
    expect(await readPartnerInvite(TOKEN)).toEqual(unknown);
    expect(await sendPartnerCode(TOKEN)).toMatchObject({ ok: false });
    expect(admin.createUser).not.toHaveBeenCalled();
  });

  it('clínica sem plano: avisa e não deixa avançar', async () => {
    world.link.eligible = false;
    expect(await step()).toBe('unavailable');
    expect(await sendPartnerCode(TOKEN)).toMatchObject({ ok: false });
    expect(admin.createUser).not.toHaveBeenCalled();
  });

  it('sessão de outro e-mail não aceita nem troca a senha', async () => {
    world.user = account({ email: 'outra@parceiro.invalid' });
    world.signedIn = true;
    world.aal = 'aal2';
    expect(await step()).toBe('wrong_account');
    expect(await confirmPartnerInvite(TOKEN)).toMatchObject({ ok: false });
    expect(await setPartnerPassword(TOKEN, 'Senha#sintetica1')).toMatchObject({ ok: false });
    expect(sessionClient.auth.updateUser).not.toHaveBeenCalled();
    expect(acceptCalls()).toHaveLength(0);
  });

  it('identidade de equipe não vira parceira, com ou sem sessão', async () => {
    world.user = account();
    world.staff = true;
    expect(await step()).toBe('staff');
    world.signedIn = true;
    world.aal = 'aal2';
    expect(await step()).toBe('staff');
    expect(await confirmPartnerInvite(TOKEN)).toMatchObject({ ok: false });
    expect(acceptCalls()).toHaveLength(0);
  });

  it('Auth fora do ar não cria conta às cegas', async () => {
    m.findAdminUserByEmail.mockResolvedValue({ kind: 'unavailable' });
    expect(await step()).toBe('error');
    expect(await sendPartnerCode(TOKEN)).toMatchObject({ ok: false });
    expect(admin.createUser).not.toHaveBeenCalled();
  });
});

describe('tradução das recusas do banco', () => {
  it.each([
    ['QS002', 'unavailable'],
    ['QS005', 'invalid'],
    ['QS007', 'staff'],
  ])('%s vira %s', async (code, outcome) => {
    m.execute.mockRejectedValueOnce(new Error('consulta', { cause: { code } }));
    expect(await acceptInviteLink('00', 'x')).toBe(outcome);
  });

  it('sem vínculo de volta é convite vencido; falha desconhecida sobe', async () => {
    m.execute.mockResolvedValueOnce([{ link_id: null }]);
    expect(await acceptInviteLink('00', 'x')).toBe('expired');
    m.execute.mockRejectedValueOnce(new Error('rede'));
    await expect(acceptInviteLink('00', 'x')).rejects.toThrow('rede');
  });

  it('falha ao procurar convite aberto não derruba o login', async () => {
    m.execute.mockRejectedValueOnce(new Error('rede'));
    expect(await hasOpenPartnerInvite(EMAIL)).toBe(false);
  });
});
