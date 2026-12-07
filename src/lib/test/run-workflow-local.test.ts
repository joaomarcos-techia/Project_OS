import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/** Prova pelo executor real: cada passo abre um `node` que conta o que recebeu. */
const windows = process.platform === 'win32';
const OS_KEYS = ['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'HOME', 'USERPROFILE'];

/** No PowerShell, `bash` pode ser o do WSL, que não enxerga este `node`. Usa o bash que acompanha o Git. */
function shellPath(): string {
  const current = process.env.PATH ?? '';
  if (!windows) return current;
  const gitCore = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim();
  return [path.resolve(gitCore, '../../../usr/bin'), current].join(path.delimiter);
}

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'qoro-run-workflow-'));
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

type Received = Record<'node' | 'vercel' | 'kept' | 'similar' | 'workflow', string | null>;

function runWith(shell: Record<string, string>) {
  const probe = path.join(directory, 'probe.mjs');
  const workflow = path.join(directory, 'workflow.yml');
  const out = path.join(directory, 'out');
  writeFileSync(
    probe,
    `const e = process.env;
console.log(JSON.stringify({ node: e.NODE_ENV ?? null, vercel: e.VERCEL_ENV ?? null, kept: e.QA_KEPT ?? null,
  similar: e.NODE_ENV_NOTE ?? null, workflow: e.QA_WORKFLOW ?? null }));`,
  );
  const run = `node "${probe.replaceAll('\\', '/')}"`;
  writeFileSync(
    workflow,
    JSON.stringify({
      env: { QA_WORKFLOW: 'yaml' },
      jobs: {
        plain: { steps: [{ name: 'plain', run }] },
        declared: {
          env: { NODE_ENV: 'test' },
          steps: [
            { name: 'from job', run },
            { name: 'from step', env: { NODE_ENV: 'production', VERCEL_ENV: 'preview' }, run },
            { name: 'after step', run },
          ],
        },
      },
    }),
  );
  const env: Record<string, string> = { PATH: shellPath() };
  for (const key of OS_KEYS) if (process.env[key]) env[key] = process.env[key];
  const result = spawnSync(
    process.execPath,
    [path.resolve('scripts/ci/run-workflow-local.mjs'), workflow, '--out', out],
    {
      // Sem NODE_ENV de propósito: o passo não pode herdá-lo. Daí a conversão via unknown.
      env: {
        ...env,
        ...shell,
        QA_KEPT: 'shell',
        NODE_ENV_NOTE: 'shell',
      } as unknown as NodeJS.ProcessEnv,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 60_000,
    },
  );
  expect(result.status, `${result.stdout}${result.stderr}`).toBe(0);
  const summary = JSON.parse(readFileSync(path.join(out, 'resumo.json'), 'utf8')) as {
    results: { step: string; nodeEnv: string | null; log: string }[];
  };
  return summary.results.map(({ step, nodeEnv, log }) => {
    const line = readFileSync(path.join(out, log), 'utf8')
      .split('\n')
      .find((text) => text.startsWith('{'));
    return { step, nodeEnv, received: JSON.parse(line ?? 'null') as Received };
  });
}

const same = { kept: 'shell', similar: 'shell', workflow: 'yaml' };
const expected = [
  { step: 'plain', nodeEnv: null, received: { node: null, vercel: null, ...same } },
  { step: 'from job', nodeEnv: 'test', received: { node: 'test', vercel: null, ...same } },
  {
    step: 'from step',
    nodeEnv: 'production',
    received: { node: 'production', vercel: 'preview', ...same },
  },
  { step: 'after step', nodeEnv: 'test', received: { node: 'test', vercel: null, ...same } },
];

describe('run-workflow-local: ambiente de cada passo', () => {
  it('descarta NODE_ENV e VERCEL_ENV do shell, mantém o YAML e o resto do shell', () => {
    const shell = { NODE_ENV: 'development', VERCEL_ENV: 'shell', QA_WORKFLOW: 'shell' };
    expect(runWith(shell)).toEqual(expected);
  }, 60_000);

  // No Windows o nome da variável não distingue caixa: `Node_Env` do shell É o `NODE_ENV` do passo.
  // Fora do Windows a regra não existe (a caixa distingue nomes), então o caso nem é registrado, em vez
  // de aparecer como pulado: o CI no Linux não aceita teste pulado. No Windows ele roda normalmente.
  if (windows) {
    it.each([
      { Node_Env: 'development', Vercel_Env: 'shell', Qa_Workflow: 'shell' },
      { node_env: 'development', vercel_env: 'shell', qa_workflow: 'shell' },
    ])(
      'no Windows, vale para qualquer caixa: %j',
      (shell) => {
        expect(runWith(shell)).toEqual(expected);
      },
      60_000,
    );
  }
});
