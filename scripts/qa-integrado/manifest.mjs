import assert from 'node:assert/strict';
import { databaseTarget } from '../../e2e/database-target.ts';

// A identidade esperada vem do supervisor, separada da declaração do candidato.
export function expectedManifest(runId, port) {
  if (!/^[a-f0-9]{32}$/.test(runId) || !Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error('Identidade de execução ou porta inválida.');
  }
  const project = 'qa-' + runId;
  return {
    version: 1,
    runId,
    project,
    network: project + '-internal',
    volume: project + '-data',
    app: 'http://127.0.0.1:' + port,
    database: 'postgresql://runtime@' + project + '-db:5432/qa_' + runId,
    authIssuer: 'http://' + project + '-auth:9999',
    storage: 'http://' + project + '-storage:5000',
    dataApi: 'http://' + project + '-api:3000',
    smtp: 'smtp://' + project + '-smtp:1025',
    provider: 'http://' + project + '-simulator:8080',
  };
}

export function validateManifest(actual, runId, port) {
  const expected = expectedManifest(runId, port);
  try {
    // O classificador compartilhado também rejeita as referências conhecidas.
    // "other" sozinho nunca autoriza: o objeto inteiro deve coincidir.
    assert.equal(databaseTarget(actual.database), 'other');
    assert.deepStrictEqual(actual, expected);
  } catch {
    // Erros de asserção podem carregar o manifesto, inclusive valores recusados.
    throw new Error('Manifesto incompatível com a execução.');
  }
}
