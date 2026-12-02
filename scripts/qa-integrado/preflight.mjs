import path from 'node:path';
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { validateManifest } from './manifest.mjs';

async function preflight() {
  const [runId, portText] = process.argv.slice(2);
  if (process.argv.length !== 4 || !/^\d{4,5}$/.test(portText)) {
    throw new Error('Informe a identidade e a porta reservadas.');
  }
  if (
    Object.keys(process.env).some(
      (name) => !(process.platform === 'win32' && name.toUpperCase() === 'SYSTEMROOT'),
    )
  ) {
    throw new Error('Ambiente herdado recusado.');
  }
  const cwd = realpathSync('.');
  if (path.basename(cwd) !== runId || path.basename(path.dirname(cwd)) !== 'qoro-qa-integrado') {
    throw new Error('Diretório de execução inválido.');
  }
  for (let dir = cwd; ; dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, '.git'))) throw new Error('Diretório dentro de uma worktree.');
    if (dir === path.dirname(dir)) break;
  }
  if (readdirSync(cwd).some((name) => /^\.env(?:\.|$)/i.test(name))) {
    throw new Error('Configuração local herdada.');
  }
  let json = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    json += chunk;
    if (json.length > 8192) throw new Error('Manifesto grande demais.');
  }
  let manifest;
  try {
    manifest = JSON.parse(json);
  } catch {
    throw new Error('JSON inválido.');
  }
  validateManifest(manifest, runId, Number(portText));
  console.log('QA-1 OK: contrato offline verificado.');
}

preflight().catch((error) => {
  // Não imprimir conteúdo de stdin, valores de ambiente, caminhos ou stack.
  const safe = new Set([
    'Informe a identidade e a porta reservadas.',
    'Ambiente herdado recusado.',
    'Diretório de execução inválido.',
    'Diretório dentro de uma worktree.',
    'Configuração local herdada.',
    'Manifesto grande demais.',
    'JSON inválido.',
    'Identidade de execução ou porta inválida.',
    'Manifesto incompatível com a execução.',
  ]);
  console.error(safe.has(error.message) ? error.message : 'Pré-voo recusado.');
  process.exitCode = 1;
});
