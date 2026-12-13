import { describe, it, expect } from 'vitest';
import { __internal } from './env';

const { loadEnv } = __internal;

// Valor sintético só para teste (>= 32 caracteres). Nunca é um segredo real.
const PARTNER_SECRET = 'x'.repeat(40);

const asEnv = (obj: Record<string, string>) => obj as unknown as NodeJS.ProcessEnv;

// Minimal C1-valid env: DATABASE_URL + NEXT_PUBLIC_SUPABASE_URL + one Supabase key.
const baseValid: Record<string, string> = {
  DATABASE_URL: 'postgres://user:pass@host:5432/db?sslmode=require',
  NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_xyz',
};

describe('env validation (C1 contract)', () => {
  it('rejects empty env — DATABASE_URL now required', () => {
    expect(() => loadEnv(asEnv({}))).toThrow(/DATABASE_URL/);
  });

  it('rejects env missing NEXT_PUBLIC_SUPABASE_URL', () => {
    const { NEXT_PUBLIC_SUPABASE_URL: _drop, ...rest } = baseValid;
    expect(() => loadEnv(asEnv(rest))).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });

  it('rejects env with no Supabase publishable/anon key', () => {
    const { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: _drop, ...rest } = baseValid;
    expect(() => loadEnv(asEnv(rest))).toThrow(/PUBLISHABLE_KEY.*or.*ANON_KEY/);
  });

  it('accepts legacy ANON_KEY in place of PUBLISHABLE_KEY', () => {
    const { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: _drop, ...rest } = baseValid;
    const parsed = loadEnv(asEnv({ ...rest, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'legacy-anon' }));
    expect(parsed.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe('legacy-anon');
  });

  it('accepts minimum valid env (dev defaults)', () => {
    const parsed = loadEnv(asEnv(baseValid));
    expect(parsed.NODE_ENV).toBe('development');
    expect(parsed.LOG_LEVEL).toBe('info');
    expect(parsed.DATABASE_URL).toContain('postgres://');
  });

  it('aceita o segredo opcional de bypass da Vercel', () => {
    const parsed = loadEnv(
      asEnv({
        ...baseValid,
        VERCEL_ENV: 'preview',
        VERCEL_AUTOMATION_BYPASS_SECRET: 'segredo-de-preview',
      }),
    );
    expect(parsed.VERCEL_AUTOMATION_BYPASS_SECRET).toBe('segredo-de-preview');
  });

  it('treats empty strings as undefined for optional fields', () => {
    const parsed = loadEnv(
      asEnv({
        ...baseValid,
        DATABASE_URL_PROD: '',
        SUPABASE_SECRET_KEY: '',
      }),
    );
    expect(parsed.DATABASE_URL_PROD).toBeUndefined();
    expect(parsed.SUPABASE_SECRET_KEY).toBeUndefined();
  });

  it('does NOT require DATABASE_URL_PROD at app load — scripts enforce it', () => {
    // env.ts deliberately omits prod-URL validation because the app never reads
    // DATABASE_URL_PROD; only db:migrate:prod / db:backup:prod do, and they call
    // scripts/_env.ts.assertProdContext(). Including a NODE_ENV=production check
    // here would break `next build` whenever DATABASE_URL_PROD is unset (the
    // current state: qoro-prod doesn't exist yet).
    const parsed = loadEnv(asEnv({ ...baseValid, NODE_ENV: 'production' }));
    expect(parsed.NODE_ENV).toBe('production');
    expect(parsed.DATABASE_URL_PROD).toBeUndefined();
  });

  it('accepts NODE_ENV=production with DATABASE_URL_PROD set', () => {
    const parsed = loadEnv(
      asEnv({
        ...baseValid,
        NODE_ENV: 'production',
        DATABASE_URL_PROD: 'postgres://u:p@prod-host:5432/db?sslmode=require',
      }),
    );
    expect(parsed.DATABASE_URL_PROD).toBe('postgres://u:p@prod-host:5432/db?sslmode=require');
  });

  it('maps and prioritizes development aliases outside production only', () => {
    const parsed = loadEnv(
      asEnv({
        ...baseValid,
        DATABASE_URL_DEV: 'postgres://dev:dev@dev-host:5432/dev?sslmode=require',
        SECRET_KEY_DEV: 'sb_secret_dev',
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY_DEV: 'sb_publishable_dev',
        ASAAS_API_KEY: 'old-asaas-key',
        ASAAS_API_KEY_DEV: 'asaas-dev-key',
        ASAAS_BASE_URL_DEV: 'https://sandbox.asaas.com/api/v3',
        ASAAS_WEBHOOK_TOKEN_DEV: 'asaas-webhook-dev',
        RESEND_API_KEY: 'old-resend-key',
        RESEND_API_KEY_DEV: 're_dev_test',
        EMAIL_FROM: 'Qoro <old@qoro.test>',
        EMAIL_FROM_DEV: 'Qoro <dev@qoro.test>',
      }),
    );
    expect(parsed.DATABASE_URL).toContain('dev-host');
    expect(parsed.SUPABASE_SECRET_KEY).toBe('sb_secret_dev');
    expect(parsed.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).toBe('sb_publishable_dev');
    expect(parsed.ASAAS_API_KEY).toBe('asaas-dev-key');
    expect(parsed.ASAAS_WEBHOOK_TOKEN).toBe('asaas-webhook-dev');
    expect(parsed.RESEND_API_KEY).toBe('re_dev_test');
    expect(parsed.EMAIL_FROM).toBe('Qoro <dev@qoro.test>');
  });

  it('Turnstile: _LOCAL vence _DEV, que vence o nome canônico', () => {
    // Hostnames DIFERENTES na Cloudflare: `localhost` e `*.vercel.app` têm
    // chaves próprias. Usar a de homologação em localhost faz o widget recusar,
    // e a recusa aparece como "o desafio não passa" — que não aponta para
    // configuração nenhuma.
    const parsed = loadEnv(
      asEnv({
        ...baseValid,
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'site-prod',
        NEXT_PUBLIC_TURNSTILE_SITE_KEY_DEV: 'site-dev',
        NEXT_PUBLIC_TURNSTILE_SITE_KEY_LOCAL: 'site-local',
        TURNSTILE_SECRET_KEY: 'secret-prod',
        TURNSTILE_SECRET_KEY_DEV: 'secret-dev',
        TURNSTILE_SECRET_KEY_LOCAL: 'secret-local',
      }),
    );
    expect(parsed.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBe('site-local');
    expect(parsed.TURNSTILE_SECRET_KEY).toBe('secret-local');
  });

  it('Turnstile: sem _LOCAL, cai no _DEV', () => {
    const parsed = loadEnv(
      asEnv({
        ...baseValid,
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'site-prod',
        NEXT_PUBLIC_TURNSTILE_SITE_KEY_DEV: 'site-dev',
        TURNSTILE_SECRET_KEY_DEV: 'secret-dev',
      }),
    );
    expect(parsed.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBe('site-dev');
    expect(parsed.TURNSTILE_SECRET_KEY).toBe('secret-dev');
  });

  it('Turnstile: em produção NENHUM alias é lido — nem _DEV, nem _LOCAL', () => {
    // A Vercel constrói o PREVIEW com NODE_ENV=production. Um `*_DEV` no painel
    // para o escopo Preview nunca é lido — foi exatamente o diagnóstico de
    // 13/09, quando a rota recusou com `not_configured`.
    const parsed = loadEnv(
      asEnv({
        ...baseValid,
        NODE_ENV: 'production',
        DATABASE_URL_PROD: 'postgres://u:p@prod-host:5432/db?sslmode=require',
        NEXT_PUBLIC_TURNSTILE_SITE_KEY_DEV: 'site-dev',
        NEXT_PUBLIC_TURNSTILE_SITE_KEY_LOCAL: 'site-local',
        TURNSTILE_SECRET_KEY_LOCAL: 'secret-local',
      }),
    );
    expect(parsed.NEXT_PUBLIC_TURNSTILE_SITE_KEY).toBeUndefined();
    expect(parsed.TURNSTILE_SECRET_KEY).toBeUndefined();
  });

  it('does not map development aliases in production', () => {
    const parsed = loadEnv(
      asEnv({
        ...baseValid,
        NODE_ENV: 'production',
        RESEND_API_KEY_DEV: 're_dev_test',
        EMAIL_FROM_DEV: 'Qoro <dev@qoro.test>',
      }),
    );
    expect(parsed.RESEND_API_KEY).toBeUndefined();
    expect(parsed.EMAIL_FROM).toBeUndefined();
  });

  it.each(['DATABASE_URL', 'DATABASE_URL_RUNTIME'] as const)(
    'rejects Supabase Session Pooler em %s no runtime de deployment',
    (name) => {
      expect(() =>
        loadEnv(
          asEnv({
            ...baseValid,
            NODE_ENV: 'production',
            [name]:
              'postgresql://postgres.ref:secret@aws-1-us-west-1.pooler.supabase.com:5432/postgres?sslmode=require',
          }),
        ),
      ).toThrow(new RegExp(`${name}.*6543`));
    },
  );

  it('rejects Supabase Session Pooler em DATABASE_URL_PARTNER no runtime de deployment', () => {
    expect(() =>
      loadEnv(
        asEnv({
          ...baseValid,
          NODE_ENV: 'production',
          DATABASE_URL_PARTNER:
            'postgresql://qoro_partner.ref@aws-1-us-west-1.pooler.supabase.com:5432/postgres?sslmode=require',
          PARTNER_LOGIN_SECRET: PARTNER_SECRET,
        }),
      ),
    ).toThrow(/DATABASE_URL_PARTNER.*6543/);
  });

  it('accepts Supabase Transaction Pooler no runtime de deployment', () => {
    const parsed = loadEnv(
      asEnv({
        ...baseValid,
        NODE_ENV: 'production',
        DATABASE_URL:
          'postgresql://postgres.ref:secret@aws-1-us-west-1.pooler.supabase.com:6543/postgres?sslmode=require',
        DATABASE_URL_RUNTIME:
          'postgresql://qoro_runtime.ref:secret@aws-1-us-west-1.pooler.supabase.com:6543/postgres?sslmode=require',
      }),
    );

    expect(new URL(parsed.DATABASE_URL).port).toBe('6543');
    expect(new URL(parsed.DATABASE_URL_RUNTIME!).port).toBe('6543');
  });

  describe('DATABASE_URL_PARTNER (C9, um login de banco por conta de parceiro)', () => {
    const partnerUrl =
      'postgresql://qoro_partner.ref@aws-1-us-west-1.pooler.supabase.com:6543/postgres?sslmode=require';
    const adminUrl =
      'postgresql://postgres.ref:secret@aws-1-us-west-1.pooler.supabase.com:6543/postgres?sslmode=require';
    const withPartner = (extra: Record<string, string>) =>
      loadEnv(
        asEnv({
          ...baseValid,
          DATABASE_URL: adminUrl,
          DATABASE_URL_PARTNER: partnerUrl,
          PARTNER_LOGIN_SECRET: PARTNER_SECRET,
          ...extra,
        }),
      );

    it('é opcional: ausente fica indefinida, sem substituto', () => {
      expect(loadEnv(asEnv({ ...baseValid })).DATABASE_URL_PARTNER).toBeUndefined();
      expect(loadEnv(asEnv({ ...baseValid, DATABASE_URL_PARTNER: '' })).DATABASE_URL_PARTNER).toBe(
        undefined,
      );
    });

    it('aceita o molde qoro_partner, com ou sem a forma .ref do pooler', () => {
      expect(withPartner({}).DATABASE_URL_PARTNER).toBe(partnerUrl);
      const direct = 'postgresql://qoro_partner@db.example.test:5432/postgres';
      expect(withPartner({ DATABASE_URL_PARTNER: direct }).DATABASE_URL_PARTNER).toBe(direct);
    });

    it.each([
      [
        'um terceiro usuário (administrador do pooler)',
        'postgresql://postgres.ref@db.example.test:6543/postgres',
      ],
      ['o papel de runtime', 'postgresql://qoro_runtime.ref@db.example.test:6543/postgres'],
      [
        'o login de uma conta específica',
        `postgresql://qoro_p_${'ab'.repeat(16)}@db.example.test:6543/postgres`,
      ],
      [
        'o papel compartilhado antigo',
        'postgresql://qoro_partner_rt.ref@db.example.test:6543/postgres',
      ],
    ])('recusa %s: só o molde qoro_partner vale', (_label, url) => {
      expect(() => withPartner({ DATABASE_URL_PARTNER: url })).toThrow(
        /DATABASE_URL_PARTNER.*qoro_partner/,
      );
    });

    it('recusa senha na URL: cada login deriva a sua', () => {
      expect(() =>
        withPartner({
          DATABASE_URL_PARTNER:
            'postgresql://qoro_partner.ref:secret@db.example.test:6543/postgres',
        }),
      ).toThrow(/must not carry a password/);
    });

    it('exige PARTNER_LOGIN_SECRET com 32 caracteres ou mais', () => {
      const { PARTNER_LOGIN_SECRET: _drop, ...rest } = {
        ...baseValid,
        DATABASE_URL: adminUrl,
        DATABASE_URL_PARTNER: partnerUrl,
        PARTNER_LOGIN_SECRET: PARTNER_SECRET,
      };
      expect(() => loadEnv(asEnv(rest))).toThrow(/PARTNER_LOGIN_SECRET/);
      expect(() => withPartner({ PARTNER_LOGIN_SECRET: 'curto' })).toThrow(/PARTNER_LOGIN_SECRET/);
    });

    it.each(['DATABASE_URL', 'DATABASE_URL_RUNTIME'] as const)(
      'recusa o mesmo usuário de %s: a separação do papel não pode ser só no nome da variável',
      (name) => {
        expect(() =>
          withPartner({
            [name]: 'postgresql://qoro_partner.ref:outra@db.example.test:6543/postgres',
          }),
        ).toThrow(new RegExp(`DATABASE_URL_PARTNER.*${name}`));
      },
    );
  });

  it('rejects invalid NODE_ENV', () => {
    expect(() => loadEnv(asEnv({ ...baseValid, NODE_ENV: 'banana' }))).toThrow(/NODE_ENV/);
  });

  it('rejects invalid LOG_LEVEL', () => {
    expect(() => loadEnv(asEnv({ ...baseValid, LOG_LEVEL: 'verbose' }))).toThrow(/LOG_LEVEL/);
  });

  it('rejects malformed DATABASE_URL', () => {
    expect(() => loadEnv(asEnv({ ...baseValid, DATABASE_URL: 'not-a-url' }))).toThrow(
      /DATABASE_URL/,
    );
  });

  it('accepts SUPABASE_PROJECT_ENV opt-in flag', () => {
    const parsed = loadEnv(asEnv({ ...baseValid, SUPABASE_PROJECT_ENV: 'prod' }));
    expect(parsed.SUPABASE_PROJECT_ENV).toBe('prod');
  });

  it('rejects invalid SUPABASE_PROJECT_ENV', () => {
    expect(() => loadEnv(asEnv({ ...baseValid, SUPABASE_PROJECT_ENV: 'staging' }))).toThrow(
      /SUPABASE_PROJECT_ENV/,
    );
  });
});
