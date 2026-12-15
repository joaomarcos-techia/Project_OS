// Esta função é instalada antes dos scripts de cada página local. Não lê nem
// duplica o corpo. Só acompanha as operações que o consumidor já faria.
export function acompanharLeitor({ origem, canal }, mundo = globalThis) {
  if (mundo.top !== mundo || mundo.location.origin !== origem) return;
  const buscar = mundo.fetch;
  const avisar = mundo[canal];
  const documento = mundo.crypto.randomUUID();
  void avisar({ estado: 'documento', documento }).catch(() => {});
  mundo.fetch = async function (entrada, opcoes) {
    const r = await Reflect.apply(buscar, this, arguments);
    const id = r.headers.get('x-qa-pedido');
    if (!id || new URL(r.url).origin !== origem) return r;
    const enviar = (estado, bytes = 0) => {
      void avisar({ documento, id, estado, bytes, status: r.status }).catch(() => {});
    };
    enviar('inicio');
    let usado = false, concluido = false, invalido = false;
    function recusar(motivo) {
      if (!invalido) enviar(motivo);
      invalido = true;
    }
    const cancelar = () => recusar('cancelada');
    const paralelo = () => recusar('paralela');
    const erro = () => recusar('erro');
    const sinal = opcoes?.signal ?? entrada?.signal;
    if (sinal?.aborted) cancelar();
    sinal?.addEventListener('abort', cancelar, { once: true });
    if (r.redirected || !r.body || r.bodyUsed || r.body.locked) {
      recusar('ambigua');
      return r;
    }
    function observar(objeto, nome, antes, depois) {
      const original = objeto[nome];
      if (typeof original !== 'function') return;
      objeto[nome] = function (...args) {
        antes();
        try {
          const resultado = Reflect.apply(original, this, args);
          if (depois) depois(resultado);
          return resultado;
        } catch (e) {
          erro();
          throw e;
        }
      };
    }
    function exclusivo() {
      if (usado) paralelo();
      usado = true;
    }
    function fim(bytes) {
      if (concluido || sinal?.aborted) cancelar();
      concluido = true;
      if (!invalido) enviar('fim', bytes);
    }
    observar(r, 'clone', paralelo);
    const corpo = r.body;
    observar(corpo, 'cancel', cancelar);
    for (const nome of ['tee', 'pipeTo', 'pipeThrough', 'values', Symbol.asyncIterator])
      observar(corpo, nome, paralelo);
    observar(corpo, 'getReader', exclusivo, leitor => {
      let pendente = false, bytes = 0;
      observar(leitor, 'cancel', cancelar);
      observar(leitor, 'releaseLock', () => { if (!concluido) cancelar(); });
      observar(leitor, 'read', () => {
        if (pendente) paralelo();
        pendente = true;
      }, leitura => {
        void leitura.then(({ done, value }) => {
          pendente = false;
          if (done) fim(bytes);
          else bytes += value.byteLength;
        }, erro);
      });
    });
    // Métodos nativos que consomem o corpo inteiro. Não reserializar JSON
    // nem tentar medir um método cujo tamanho não é observável.
    for (const nome of ['arrayBuffer', 'bytes', 'blob', 'text']) {
      observar(r, nome, exclusivo, resultado => {
        void resultado.then(v => fim(nome === 'text' ? new TextEncoder().encode(v).length :
          nome === 'blob' ? v.size : v.byteLength), erro);
      });
    }
    for (const nome of ['json', 'formData']) observar(r, nome, () => recusar('ambigua'));
    return r;
  };
}
