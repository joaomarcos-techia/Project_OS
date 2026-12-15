import assert from 'node:assert/strict';
import { login, compararLogin, docs, compararDocs, parceiro, compararParceiro, escopoIgual } from './fotos.mjs';

// Uma única ação disparada por vez. As consultas periódicas são separadas
// pela tabela de ações e nunca fecham a janela de uma escrita.
export function janelasPost({sql, pepper, segredo, origem, tabela, agora, pagina}) {
  const janelas = [], saidas = [];
  const ultima = new WeakMap();
  const porId = new Map(tabela.map(x => [x.id,x.operacao]));
  const op = req => req.method()==='POST' ? porId.get(req.headers()['next-action']) : undefined;
  let atual;
  function numero(page) {
    return atual?.page===page ? atual.registro.ordem : 0;
  }
  async function antesDeEnviar(req) {
    if (!atual?.dados.parceiro || op(req)!=='convite' || req.frame()!==atual.page.mainFrame()) return;
    const janela = atual;
    janela.consultas++;
    janela.antesDaLeitura = await parceiro(sql,janela.dados.parceiro);
    janela.pedido = req;
  }
  async function executar(page,tipo,dados,acao) {
    assert.ok(!atual);
    const registro = {ordem:janelas.length+1,pagina:pagina(page),tipo,inicio:agora(),fim:0,concluida:false};
    janelas.push(registro);
    const janela = atual = {page,dados,registro,consultas:0};
    const escopo = dados.parceiro;
    try {
      const a = escopo && await parceiro(sql,escopo);
      const l = dados.login && await login(sql,dados.login,pepper);
      const d = dados.docs && await docs(sql,dados.docs,dados.clinica);
      const alvo = {abrir:'convite',reabrir:'convite','login-convite':'convite',
        verificar:'convite',aceitar:'convite',interromper:'convite',docs:'docs',inscrever:'inscrever'}[tipo];
      // O leitor original continua sendo o único consumidor da resposta.
      const [r,resultado] = await Promise.all([
        alvo ? page.waitForResponse(res => op(res.request())===alvo) : null,
        acao(),
      ]);
      if (r) {
        registro.resposta = r.status();
        if (alvo==='convite') registro.mesmoPedido = janela.consultas===1 && janela.pedido===r.request();
      }
      if (l) {
        const b = await login(sql,dados.login,pepper);
        const destino = new URL(page.url());
        registro.login = compararLogin(l,b,await page.context().cookies(),segredo,dados.login.id,
          destino.origin===origem ? destino.pathname : '');
      }
      if (d) registro.docs = compararDocs(d,await docs(sql,dados.docs,dados.clinica));
      if (a) {
        const b = await parceiro(sql,escopo);
        registro.parceiro = compararParceiro(a,b);
        if (alvo==='convite') {
          registro.leituraEstavel = escopoIgual(janela.antesDaLeitura,b);
          ultima.set(page,{escopo,registro,foto:b});
        } else ultima.delete(page);
      }
      registro.concluida = true;
      return resultado;
    } finally {
      registro.fim = agora();
      atual = undefined;
    }
  }
  // A foto é anterior à navegação. Uma janela posterior no mesmo escopo
  // não pode emprestar a uma leitura antiga a prova de saída.
  async function prepararSaida(page) {
    const anterior = ultima.get(page);
    if (!anterior) return {janela:0,estavel:false};
    ultima.delete(page);
    const foto = await parceiro(sql,anterior.escopo);
    return {janela:anterior.registro.ordem,estavel:escopoIgual(anterior.foto,foto)};
  }
  function registrarSaida(page,documento,tipo,prova={janela:0,estavel:false}) {
    const s = {pagina:pagina(page),documento,tipo,ms:agora(),...prova,confirmada:false};
    saidas.push(s);
    return () => { s.confirmada=true; };
  }
  return {janelas,saidas,executar,numero,antesDeEnviar,prepararSaida,registrarSaida};
}
