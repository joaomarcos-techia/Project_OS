import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { assertTestEnvironment } from './vitest-environment';

const REFUSED = 'Ambiente de teste recusado';
const OS_KEYS = ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE'];

/** Abre um Vitest de verdade, sem rodar teste nenhum, só com o ambiente do SO e o que o caso pede. */
function listWith(config: string, extra: Record<string, string>) {
  const env: Record<string, string> = { ...extra };
  for (const key of OS_KEYS) if (process.env[key]) env[key] = process.env[key];
  const result = spawnSync(
    process.execPath,
    [
      path.resolve('node_modules/vitest/vitest.mjs'),
      'list',
      '--filesOnly',
      '--config',
      config,
      ...(config.startsWith('vitest') ? ['src/lib/test/vitest-environment.test.ts'] : []),
    ],
    // O tipo do Next exige NODE_ENV em ProcessEnv; a ausência dela é justamente um dos casos.
    { env: env as NodeJS.ProcessEnv, encoding: 'utf8', windowsHide: true, timeout: 60_000 },
  );
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

describe('trava do ambiente de teste', () => {
  it.each([{}, { NODE_ENV: 'test' }, { NODE_ENV: 'test', VERCEL_ENV: '' }])('aceita %j', (env) => {
    expect(() => assertTestEnvironment(env)).not.toThrow();
  });

  it.each([
    [{ NODE_ENV: 'production' }, 'NODE_ENV veio'],
    [{ NODE_ENV: 'development' }, 'NODE_ENV veio'],
    [{ NODE_ENV: '' }, 'NODE_ENV veio'],
    [{ NODE_ENV: 'test', VERCEL_ENV: 'preview' }, 'VERCEL_ENV veio'],
    [{ NODE_ENV: 'production', VERCEL_ENV: 'production' }, 'NODE_ENV e VERCEL_ENV veio'],
  ])('recusa %j e diz qual variável', (env, message) => {
    expect(() => assertTestEnvironment(env)).toThrow(message);
  });

  it('a mensagem não repete o valor herdado', () => {
    const run = () => assertTestEnvironment({ NODE_ENV: 'valor-privado' });
    expect(run).toThrow(REFUSED);
    expect(run).not.toThrow('valor-privado');
  });
});

describe('configurações do Vitest ligadas à trava', () => {
  it.each([
    'vitest.config.ts',
    'vitest.coverage-db.config.ts',
    'scripts/security/signup-local.config.ts',
  ])(
    '%s recusa NODE_ENV=production e abre em ambiente limpo',
    (config) => {
      const contaminated = listWith(config, { NODE_ENV: 'production' });
      expect(contaminated.output).toContain(REFUSED);
      expect(contaminated.status).not.toBe(0);

      const clean = listWith(config, {});
      expect(clean.output).not.toContain(REFUSED);
      expect(clean.status).toBe(0);
    },
    120_000,
  );
});
