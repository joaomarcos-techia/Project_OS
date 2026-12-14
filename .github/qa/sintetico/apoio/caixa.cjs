
'use strict';
const { randomUUID } = require('node:crypto');
function transporte(local, guardar) {
  const ids = new Map();
  return async function caixa(input, init) {
    const url = new URL(input instanceof Request ? input.url : input);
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
module.exports = { transporte };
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
