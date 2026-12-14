
'use strict';
const { randomUUID } = require('node:crypto');
function validarContador(url, token) {
  const porta = typeof url === 'string' && /^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})$/.exec(url)?.[1];
  if (!porta || Number(porta) < 1024 || Number(porta) > 65535 ||
      [3100, 3101, 55451, 55452].includes(Number(porta)) ||
      typeof token !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(token))
    throw new Error('Contador local inválido');
}
function transporte(local, guardar, env = process.env) {
  const { UPSTASH_REDIS_REST_URL: origem, UPSTASH_REDIS_REST_TOKEN: token } = env;
  if (origem !== undefined || token !== undefined) validarContador(origem,token);
  const ids = new Map();
  return async function caixa(input, init) {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin === origem && url.protocol === 'http:' && !url.username && !url.password) {
      const req = new Request(input, init);
      if (
        req.method !== 'POST' ||
        !['/', '/pipeline'].includes(url.pathname) ||
        url.search || url.hash || req.headers.get('authorization') !== 'Bearer ' + token
      )
        throw new Error('Operação de contador inválida');
      return local(input, { ...init, redirect: 'error' });
    }
    if (
      url.protocol === 'http:' &&
      url.hostname === '127.0.0.1' &&
      ['3100', '55713'].includes(url.port)
    ) {
      return local(input, { ...init, redirect: 'error' });
    }
    if (url.href !== 'https://api.resend.com/emails') throw new Error('Fora do laboratório');
    const req = new Request(input, init);
    const key = req.headers.get('idempotency-key');
    if (req.method !== 'POST' || !key) throw new Error('Envio inválido');
    const { to, text, subject } = await req.json();
    if (
      !Array.isArray(to) ||
      to.length !== 1 ||
      typeof to[0] !== 'string' ||
      !/^[a-z0-9._+-]+@c9\.example\.invalid$/i.test(to[0]) ||
      typeof text !== 'string' ||
      !text ||
      typeof subject !== 'string'
    )
      throw new Error('Caixa inválida');
    const address = to[0].toLowerCase();
    if (ids.has(key)) {
      const previous = ids.get(key);
      if (previous.address !== address) throw new Error('Destinatário divergente');
      return Response.json({ id: previous.id });
    }
    const id = randomUUID();
    await guardar({ tipo: 'correio-local', address, text, subject });
    ids.set(key, { id, address });
    return Response.json({ id });
  };
}
module.exports = { transporte, validarContador };
if (process.env.QORO_CAIXA_LOCAL === 'sintetico') {
  if (!process.send || !process.connected) throw new Error('Canal local ausente');
  if(process.env.QORO_PARTIDA_LOCAL){
    const fechar=require('./partida.cjs').instrumentar(process.env.QORO_PARTIDA_LOCAL);
    process.once('exit',fechar);
  }
  globalThis.fetch = transporte(
    globalThis.fetch,
    (item) =>
      new Promise((resolve, reject) =>
        process.send(item, (error) => (error ? reject(error) : resolve())),
      ),
  );
}
