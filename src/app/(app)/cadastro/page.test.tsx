import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  questions: vi.fn(),
  user: vi.fn(),
  resume: vi.fn(),
  // Mutável: o portão é lido a cada render, e cada caso precisa de outra
  // combinação sem reimportar a página.
  env: { SIGNUP_ENABLED: true, SIGNUP_IDENTITY_ENABLED: true },
}));

vi.mock('@/lib/env', () => ({ env: mocks.env }));
vi.mock('@/lib/auth/supabase-server', () => ({
  createServerClient: async () => ({ auth: { getUser: mocks.user } }),
}));
vi.mock('@/lib/auth/partner-resume', () => ({
  lookupPartnerResume: mocks.resume,
}));
vi.mock('./signup-questions', () => ({
  SignupQuestions: (props: { identityEnabled: boolean }) => {
    mocks.questions(props);
    return <div data-testid="signup-questions" />;
  },
}));

import CadastroPage from './page';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({
    data: { user: null },
    error: { name: 'AuthSessionMissingError' },
  });
  mocks.resume.mockResolvedValue('none');
  mocks.env.SIGNUP_ENABLED = true;
  mocks.env.SIGNUP_IDENTITY_ENABLED = true;
});

describe('/cadastro — portão de entrada do funil (§21.20)', () => {
  it('abre o funil quando os dois portões estão ligados', async () => {
    const html = renderToStaticMarkup(await CadastroPage());

    expect(html).toContain('data-testid="signup-questions"');
    expect(mocks.questions).toHaveBeenCalledWith({ identityEnabled: true });
    expect(html).not.toContain('Cadastro indisponível');
  });

  it.each([
    ['sessão inexistente', 'session_not_found', 401],
    ['sessão expirada', 'session_expired', 401],
    ['renovação inexistente', 'refresh_token_not_found', 400],
    ['renovação já consumida', 'refresh_token_already_used', 400],
  ] as const)('trata como visitante sem usuário após %s', async (_motivo, code, status) => {
    mocks.user.mockResolvedValue({
      data: { user: null },
      error: { name: 'AuthApiError', code, status },
    });

    const html = renderToStaticMarkup(await CadastroPage());

    expect(html).toContain('data-testid="signup-questions"');
    expect(mocks.resume).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'AuthRetryableFetchError', status: 0 },
    { name: 'AuthRetryableFetchError', status: 503, code: 'session_expired' },
    { name: 'AuthApiError', status: 500, code: 'refresh_token_not_found' },
    { name: 'AuthApiError', status: 429, code: 'over_request_rate_limit' },
    { name: 'AuthApiError', status: 401, code: 'bad_jwt' },
    { name: 'AuthApiError', status: 400, message: 'session_not_found' },
  ])('mantém o cadastro fechado sem usuário em $name ($status)', async (error) => {
    mocks.user.mockResolvedValue({ data: { user: null }, error });

    expect(renderToStaticMarkup(await CadastroPage())).toContain('Cadastro indisponível');
    expect(mocks.questions).not.toHaveBeenCalled();
    expect(mocks.resume).not.toHaveBeenCalled();
  });

  it('não trata um usuário identificado como visitante mesmo com erro de sessão', async () => {
    mocks.user.mockResolvedValue({
      data: { user: { id: 'alvo', email: 'p@example.invalid' } },
      error: { name: 'AuthApiError', status: 401, code: 'session_not_found' },
    });

    expect(renderToStaticMarkup(await CadastroPage())).toContain('Cadastro indisponível');
    expect(mocks.questions).not.toHaveBeenCalled();
    expect(mocks.resume).not.toHaveBeenCalled();
  });

  it.each(['marcado', 'pending', 'unavailable', 'falha no Auth'])(
    'não inicia cadastro indevido com %s',
    async (status) => {
      mocks.user.mockResolvedValue({
        data: {
          user: {
            id: 'alvo',
            email: 'p@example.invalid',
            app_metadata: status === 'marcado' ? { qoro_partner: {} } : {},
          },
        },
        error: status === 'falha no Auth' ? { name: 'AuthApiError' } : null,
      });
      mocks.resume.mockResolvedValue(status);
      expect(renderToStaticMarkup(await CadastroPage())).toContain('Cadastro indisponível');
      expect(mocks.questions).not.toHaveBeenCalled();
      if (status === 'marcado') expect(mocks.resume).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['kill switch da operação', { SIGNUP_ENABLED: false, SIGNUP_IDENTITY_ENABLED: true }],
    // O caso de produção hoje: identidade desligada por default. Sem o portão,
    // é exatamente aqui que o visitante responderia quatro perguntas para
    // terminar em "a etapa de criação da conta não está disponível".
    ['identidade desligada', { SIGNUP_ENABLED: true, SIGNUP_IDENTITY_ENABLED: false }],
    ['os dois desligados', { SIGNUP_ENABLED: false, SIGNUP_IDENTITY_ENABLED: false }],
  ])('fecha a entrada e não monta o funil — %s', async (_label, flags) => {
    Object.assign(mocks.env, flags);

    const html = renderToStaticMarkup(await CadastroPage());

    expect(html).toContain('Cadastro indisponível no momento');
    // O que prova que nada é criado: o componente que faz o bootstrap da sessão
    // nem chega a ser montado, então não há `POST /api/signup/sessions`.
    expect(mocks.questions).not.toHaveBeenCalled();
    expect(html).not.toContain('data-testid="signup-questions"');
  });

  it('mantém o login alcançável e não revela qual portão fechou', async () => {
    mocks.env.SIGNUP_IDENTITY_ENABLED = false;

    const html = renderToStaticMarkup(await CadastroPage());

    expect(html).toContain('href="/login"');
    for (const leak of ['SIGNUP_ENABLED', 'SIGNUP_IDENTITY_ENABLED', 'env.', 'flag']) {
      expect(html).not.toContain(leak);
    }
  });
});
