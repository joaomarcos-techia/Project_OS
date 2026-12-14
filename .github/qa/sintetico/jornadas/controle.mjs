
import { AsyncLocalStorage } from 'node:async_hooks';
import { setTimeout as dormir } from 'node:timers/promises';

const contexto = new AsyncLocalStorage();
const MINUTO = 60000;
export const VIGIA = 5 * MINUTO,
  JANELA = 15 * MINUTO + 5000;
const verificar = (ok) => {
  if (!ok) throw Error('precondicao');
};
const erroTempo = (tipo) => Object.assign(Error(tipo), { name: 'TimeoutError' });
export function atual() {
  return contexto.getStore();
}
export function ativo() {
  atual()?.sinal.throwIfAborted();
}
export function aoSair(fn) {
  const caso = atual();
  verificar(caso && typeof fn === 'function');
  ativo();
  caso.fins.push(fn);
}
export const pausa = (ms) => dormir(ms, undefined, { signal: atual()?.sinal });
export async function limitar(fn, ms, sinal = atual()?.sinal) {
  sinal?.throwIfAborted();
  let timer, parar;
  try {
    const teto = new Promise((_, falhou) => {
      timer = setTimeout(() => falhou(erroTempo('limite')), ms);
      parar = () => falhou(sinal.reason);
      sinal?.addEventListener('abort', parar, { once: true });
    });
    return await Promise.race([teto, Promise.resolve().then(fn)]);
  } finally {
    clearTimeout(timer);
    sinal?.removeEventListener('abort', parar);
  }
}

export async function executar(
  id,
  fn,
  diario,
  { vigia = VIGIA, prazo = 6 * MINUTO, limpeza = 50000 } = {},
) {
  const ac = new AbortController(),
    inicio = Date.now();
  let limite = inicio + prazo,
    ultimo = inicio,
    timer,
    pausado = false,
    final = false;
  const dado = { sinal: ac.signal, fins: [], id };
  const emitir = (estado, detalhe = {}) =>
    diario({ id, hora: new Date().toISOString(), estado, ...detalhe });
  function agendar() {
    clearTimeout(timer);
    if (pausado || final || ac.signal.aborted) return;
    const corte = ultimo + vigia;
    timer = setTimeout(
      () => ac.abort(erroTempo(corte <= limite ? 'vigia' : 'prazo')),
      Math.max(0, Math.min(corte, limite) - Date.now()),
    );
  }
  dado.passo = (rotulo) => {
    ac.signal.throwIfAborted();
    verificar(!pausado && !final);
    emitir('progresso', { rotulo });
    ultimo = Date.now();
    agendar();
  };

  dado.aguardar = async (ms) => {
    ac.signal.throwIfAborted();
    verificar(!pausado && Number.isFinite(ms) && ms > 0 && ms <= JANELA);
    const fim = Date.now() + ms;
    emitir('espera-entrada', { ate: new Date(fim).toISOString() });
    pausado = true;
    clearTimeout(timer);
    timer = setTimeout(() => ac.abort(erroTempo('janela')), ms + 5000);
    try {
      await pausa(ms);
    } finally {
      pausado = false;
      limite += ms;
      ultimo = Date.now();
      emitir('fim-espera');
      agendar();
    }
  };
  let resultado,
    erro = null,
    limpo = true;
  emitir('inicio');
  agendar();
  try {
    const parar = new Promise((_, falhou) =>
      ac.signal.addEventListener('abort', () => falhou(ac.signal.reason), { once: true }),
    );
    resultado = await Promise.race([parar, contexto.run(dado, fn)]);
  } catch (e) {
    erro = ac.signal.reason ?? e;
  } finally {
    final = true;
    clearTimeout(timer);
    if (!ac.signal.aborted) ac.abort(Error('fim'));
    for (const fechar of dado.fins.reverse()) {
      try {
        await limitar(() => fechar(Boolean(erro) || resultado?.[0] !== true), limpeza);
      } catch {
        limpo = false;
      }
    }
    emitir('limpeza', { ok: limpo, ms: Date.now() - inicio });
  }
  if (erro?.message === 'piso') throw erro;
  if (!limpo) return [null, 'Limpeza sem comprovação.'];
  if (erro) throw erro;
  return resultado;
}

export function intervalo(fila, quem, agora, janela = JANELA) {
  const vivas = fila.filter((x) => x.t > agora - janela);
  const conta = vivas.filter((x) => x.quem === null || x.quem === quem);
  return Math.max(
    0,
    (vivas.at(-10)?.t ?? -Infinity) + janela - agora,
    (conta.at(-5)?.t ?? -Infinity) + janela - agora,
  );
}
export function limitador(passadas, anotar, janela = JANELA) {
  verificar(passadas.every((t) => Number.isSafeInteger(t) && t >= 0 && t <= Date.now()));
  const fila = passadas.map((t) => ({ t, quem: null }));
  return async (quem) => {
    const c = atual();
    verificar(c && typeof quem === 'object' && quem);
    for (;;) {
      ativo();
      const agora = Date.now();

      const ms = intervalo(fila, quem, agora, janela);
      if (!ms) {
        anotar(agora);
        fila.push({ t: agora, quem });
        return;
      }
      await c.aguardar(ms);
    }
  };
}
export function identidadeIgual(a, b) {
  return ['produto', 'arvore', 'build', 'reciboBuild', 'base', 'origem', 'fontes'].every(
    (k) => typeof a?.[k] === 'string' && a[k].length > 0 && a[k] === b?.[k],
  );
}
export const estados = ['PASS', 'FAIL', 'INCONCLUSIVO'];
export function retomar(contextoAtual, recibos, casos) {
  const mapa = new Map();
  for (const r of recibos) {
    if (!identidadeIgual(contextoAtual, r.contexto)) continue;
    verificar(Object.hasOwn(casos, r.id) && estados.includes(r.estado) && !mapa.has(r.id));
    mapa.set(r.id, r);
  }
  return mapa;
}
export async function bloco(q, ids, fn) {
  if (ids.every((id) => q.ids.has(id))) return;
  let erro;
  try {
    await fn();
  } catch (e) {
    if (e?.message === 'piso') throw e;
    erro = e;
  }
  for (const id of ids)
    if (!q.ids.has(id))
      await q.caso(id, undefined, async () => {
        if (erro) throw erro;
        return [null, 'Dependência local não demonstrada.'];
      });
}
