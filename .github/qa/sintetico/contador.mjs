import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import caixa from './apoio/caixa.cjs';

// node --import tsx, a partir da raiz do checkout do produto.
export async function carregarInfra() {
  const fonte = join(process.cwd(), 'scripts/security/abacatepay-operational-infra.ts');
  const { startOperationalRedis } = await import(pathToFileURL(fonte).href);
  assert.equal(typeof startOperationalRedis, 'function');
  return startOperationalRedis;
}

export async function comContador(startOperationalRedis, executar, marcar, enviar = fetch) {
  const redis = await startOperationalRedis({ rateLimitScripts: true });
  assert.ok(redis && typeof redis.stop === 'function');
  try {
    caixa.validarContador(redis.url, redis.token);
    const vars = {
      UPSTASH_REDIS_REST_URL: redis.url,
      UPSTASH_REDIS_REST_TOKEN: redis.token,
    };
    // Confere o mesmo transporte usado pelo Next, antes de criar as contas e o navegador.
    const pedir = caixa.transporte(enviar, () => { throw new Error('Destino inesperado'); }, vars);
    const resposta = await pedir(redis.url + '/pipeline', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + redis.token, 'content-type': 'application/json' },
      body: JSON.stringify([['EVAL', 'return 1', 0]]),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(resposta.status, 200);
    assert.deepEqual(await resposta.json(), [{ result: 1 }]);
    assert.deepEqual(redis.stats(), { commands: 1, rejected: 0 });
    await executar(vars);
    const fim = redis.stats();
    if (fim.commands <= 1 || fim.rejected !== 0) {
      marcar('contador');
      throw new Error('Contador sem uso confirmado');
    }
  } finally {
    try {
      await redis.stop();
    } catch (error) {
      marcar('encerramento');
      throw error;
    }
  }
}
