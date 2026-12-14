
export const origem = 'http://127.0.0.1:3100';
const auth = 'http://127.0.0.1:55713';
export function permitida(u) {
  return u instanceof URL && !u.username && !u.password &&
    u.protocol === 'http:' && (u.origin === origem || u.origin === auth);
}
export const fora = Object.freeze([
  'S2-20.escrita-plano', 'S2-20.escrita-rascunho', 'recusa-origem-http',
  'S2-09.link-redefinicao', 'S2-09.confirmacao', 'S2-05.convite-por-email',
  'envio-e-reenvio-de-link-pela-operacao', 'checkout-e-cobranca',
]);
export const modo = Object.freeze({origem, tls:false, fora, aceiteDoProduto:false});
