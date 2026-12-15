import {
  readFileSync as read,
  writeFileSync as write,
  mkdirSync,
  statfsSync,
  existsSync,
  realpathSync,
  appendFileSync,
} from 'node:fs';
import { join, dirname, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { executar, atual, ativo, pausa, limitador, retomar, identidadeIgual } from './controle.mjs';
export const raiz = dirname(fileURLToPath(import.meta.url));
export const P = '18af7e4ee8c1a8f44f0a09ffb9e4745c6b222d61',
  arvore = '4de2fbbb1a4d5c92ecd008f808628555ae4938cc';
export const escopo = JSON.parse(read(join(raiz, 'escopo.json'), 'utf8'));
export const lib = JSON.parse(read(join(raiz, 'liberacao.json'), 'utf8'));
export const build = lib.build,
  casos = escopo.esperados;
export const esperar = pausa;
export let origem;
export function conferirBase(base, transporte) {
  const u = new URL(base);
  exigir(
    u.origin === base && u.protocol === 'http:' && u.hostname === '127.0.0.1' && u.port === '3100',
  );
  exigir(
    transporte?.origem === base && transporte.tls === false && transporte.aceiteDoProduto === false,
  );
  exigir(JSON.stringify(transporte.fora) === JSON.stringify(escopo.transporte.fora));
  return base;
}

export const hash = (x) => createHash('sha256').update(x).digest('hex');

export const ler = (p) => JSON.parse(read(p, 'utf8').replace(/^\uFEFF/, ''));
export const caminho = (p) => decodeURI(new URL(p.url()).pathname);
export const unico = (p, n) => p.getByRole('button', { name: n, exact: true });
export const local = (url) => {
  const u = new URL(url, origem);
  if (u.origin !== origem || u.username || u.password) throw Error('fora');
  return u.href;
};
export const visivel = async (loc, ms = 9500) => {
  try {
    await loc.first().waitFor({ state: 'visible', timeout: ms });
    return true;
  } catch (err) {
    if (err.name !== 'TimeoutError') throw err;
    return false;
  }
};
export const titulo = (p) =>
  p
    .locator('body')
    .innerText({ timeout: 10000 })
    .then((x) => x.replace(/\s+/g, ' ').trim());
export function exigir(ok) {
  if (!ok) throw Error('precondicao');
}
export async function ir(p, rota) {
  ativo();
  const r = await p.goto(local(rota), { waitUntil: 'domcontentloaded', timeout: 45000 });
  local(p.url());
  if (!r || r.status() >= 500 || r.status() === 429) throw Error('infra');
  return r.status();
}
export function piso() {
  const v = statfsSync(raiz);
  if (existsSync(join(raiz, 'parada.json'))) throw Error('piso');
  if (v.bavail * v.bsize < 3 * 1024 ** 3) throw Error('piso');
}
export function seguro(o) {
  if (o === null || typeof o === 'boolean' || Number.isSafeInteger(o)) return o;
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw Error('metrica');
  const r = {};
  for (const [k, v] of Object.entries(o)) {
    if (
      !/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(k) ||
      /token|cookie|senha|password|email|secret|userId|sessionId|jwt/i.test(k)
    )
      throw Error('campo');
    r[k] = seguro(v);
  }
  return r;
}
const validarRotulo = (x) => {
  exigir(
    typeof x === 'string' &&
      x.length < 480 &&
      !/https?:|@|[0-9]{6}|[A-Fa-f0-9]{25}|[?&]t=|eyJ[\w-]{10}/.test(x),
  );
  return x;
};
export function podeMedir(id) {
  exigir(Object.hasOwn(casos, id));
}
export function rotulos(id) {
  const itens = id.split('.');
  const passo =
    id === 'S2-12.motivo' || id === 'S2-15.intermediario'
      ? id
      : id.endsWith('.leitura') || id === 'S2-13.falha'
        ? 'S2-13.falha'
        : itens[0] === 'S2-08'
          ? 'confirmar'
          : itens[0];
  const papel =
    id === 'P01'
      ? 'ambiente'
      : id === 'AJ.anonimo'
        ? 'anonimo'
        : itens[0] === 'S2-20'
          ? 'semVinculo'
          : itens[0] === 'S2-06'
            ? 'naoConfirmada'
            : itens[0] === 'S2-12'
              ? 'contador'
              : itens[0] === 'S2-15'
                ? 'bloqueio'
                : itens[1] === 'titularA'
                  ? 'titular'
                  : ['agencia', 'contador', 'gestor', 'medico'].includes(itens[1])
                    ? itens[1]
                    : 'parceiro';
  return [passo, papel];
}
export function conferirInicio(ini, lab, base, observador, conf = lib) {
  exigir(escopo.produto === P && escopo.arvore === arvore && Object.keys(casos).length === 18);
  exigir(typeof conf.build === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(conf.build));
  for (const k of ['reciboBuild', 'versao', 'lancador', 'escopoHttp', 'contrato'])
    exigir(/^[a-f0-9]{64}$/.test(conf[k]));
  for (const r of [ini, lab])
    exigir(
      r.sha === P &&
        r.tree === arvore &&
        r.build === conf.build &&
        r.artifacts === 8 &&
        r.receipt === conf.reciboBuild,
    );
  exigir(
    ini.mode === 'combinada-http' && ini.observer === observador && /^[a-f0-9]{64}$/.test(observador),
  );
  conferirBase(base, ini);
}
const fontes = [
  'apoio-qa',
  'cadastro',
  'controle',
  'jornadas',
  'observadorJornadas',
  'provas',
  'regras',
  'variantes',
]
  .map((x) => x + '.mjs')
  .concat('escopo.json');
export function registros({ out, lab, base }) {
  piso();
  origem = conferirBase(base, lab.v2.transporte);
  exigir(typeof lab.v2.passo === 'function' && typeof lab.v2.janela === 'function');
  const { laboratorio: laboratorioLocal, rodada } = lib;
  exigir(
    typeof laboratorioLocal === 'string' &&
      typeof lib.produtoLocal === 'string' &&
      isAbsolute(laboratorioLocal) &&
      isAbsolute(lib.produtoLocal) &&
      /^rodada-\d+[a-z0-9-]*$/.test(rodada),
  );
  exigir(realpathSync(process.cwd()) === realpathSync(lib.produtoLocal));
  const pasta = join(laboratorioLocal, rodada);
  exigir(
    resolve(out) === join(pasta, 'combinada') &&
      realpathSync(out) === realpathSync(join(pasta, 'combinada')),
  );
  const ini = ler(join(pasta, 'combinada-inicio.json')),
    inicio = ler(join(pasta, 'inicio.json'));
  conferirInicio(ini, inicio, base, hash(read(join(raiz, 'observadorJornadas.mjs'))));
  for (const [arq, chave] of [
    ['v2.json', 'versao'],
    ['lab.py', 'lancador'],
    ['escopo.json', 'escopoHttp'],
    ['plano.json', 'contrato'],
  ])
    exigir(hash(read(join(laboratorioLocal, arq))) === lib[chave]);
  const instancias = hash(read(join(pasta, 'instancias.json')));
  exigir(ler(join(pasta, 'rede.json')).instances === instancias);
  const fontesAtuais = Object.fromEntries(fontes.map((n) => [n, hash(read(join(raiz, n)))]));
  const contexto = {
    produto: P,
    arvore,
    build,
    reciboBuild: lib.reciboBuild,
    base: instancias,
    origem: base,
    fontes: hash(JSON.stringify([fontesAtuais, lib.versao, lib.lancador, lib.escopoHttp])),
  };
  return abrirDiario(
    join(raiz, 'coleta', hash(JSON.stringify(contexto))),
    contexto,
    lab.v2.passo,
    fontesAtuais,
  );
}
export function abrirDiario(dest, contexto, passar, fontesAtuais = {}, tempos) {
  mkdirSync(dest, { recursive: true });
  const put = (nome, v) => {
    const b = JSON.stringify(v, null, 2) + '\n';
    write(join(dest, nome), b, { flag: 'wx' });
    return hash(b);
  };
  const ctx = join(dest, 'contexto.json');
  if (!existsSync(ctx)) put('contexto.json', { contexto, fontes: fontesAtuais });
  exigir(identidadeIgual(ler(ctx).contexto, contexto));
  const arq = join(dest, 'andamento.ndjson');
  const diario = (r) =>
    appendFileSync(arq, JSON.stringify(r.id ? { ...r, papel: rotulos(r.id)[1] } : r) + '\n');
  const anteriores = existsSync(arq)
    ? read(arq, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((x) => JSON.parse(x))
    : [];
  const conclusoes = anteriores.filter((r) => r.estado === 'recibo');
  const mapa = retomar(
    contexto,
    conclusoes.map((r) => {
      podeMedir(r.id);
      exigir(r.nome === r.id + '.json' || r.nome === r.id + '.interrompido.json');
      const arquivo = join(dest, r.nome);
      exigir(hash(read(arquivo)) === r.sha256);
      const rec = ler(arquivo);
      exigir(rec.id === r.id && identidadeIgual(rec.contexto, contexto));
      return { id: r.id, estado: rec.estado, contexto: rec.contexto, sha256: r.sha256, nome: r.nome };
    }),
    casos,
  );
  const entrada = limitador(
    anteriores.filter((r) => r.estado === 'entrada').map((r) => r.t),
    (t) => diario({ hora: new Date(t).toISOString(), estado: 'entrada', id: atual().id, t }),
  );
  function emitir(id, estado, observado, medidas, desde, fase='preparo', classe=null, limpeza=true) {
    exigir(!mapa.has(id));
    podeMedir(id);
    const fim = new Date().toISOString();
    const nome = existsSync(join(dest, id + '.json')) ? id + '.interrompido.json' : id + '.json';
    const sha256 = put(nome, {
      id,
      contexto,
      desde,
      fim,
      estado,
      esperado: validarRotulo(casos[id]),
      observado: validarRotulo(observado),
      fase, classe, limpeza,
      medidas: seguro(medidas),
    });
    diario({ hora: fim, id, estado: 'recibo', sha256, nome });
    mapa.set(id, { id, estado, sha256, nome });
    if (['vazamento', 'alheio', 'outraClinica', 'conteudoAlheio', 'vazou'].some(k=>medidas[k]===true))
      throw Error('isolamento');
    return estado === 'PASS';
  }
  for (const r of anteriores.filter((r) => r.estado === 'inicio'))
    if (!mapa.has(r.id))
      emitir(
        r.id,
        'INCONCLUSIVO',
        'Interrompido antes de concluir a limpeza e lacrar o recibo.',
        {},
        r.hora,
      );
  async function caso(id, _esperado, fn) {
    ativo();
    podeMedir(id);
    piso();
    if (mapa.has(id)) return false;
    const dados = {},
      desde = new Date().toISOString();
    let z,
      passo = 'preparo', classe = null, limpo = false;
    try {
      z = await executar(
        id,
        async () => {
          const [nome, papel] = rotulos(id);
          return passar(nome, papel, () =>
            fn(dados, (n) => {
              piso();
              passo = validarRotulo(n);
              atual().passo(passo);
            }),
          );
        },
        (evento) => {
          if (evento.estado === 'limpeza') limpo = evento.ok === true;
          diario(evento);
        },
        tempos,
      );
      exigir(Array.isArray(z) && [true, false, null].includes(z[0]));
      validarRotulo(z[1]);
      seguro(dados);
    } catch (e) {
      if (e?.message === 'piso') throw e;
      const anterior = dados.caixa?.semPropria === false;
      const risco = ['vazamento','alheio','outraClinica','conteudoAlheio','vazou'].some(k=>dados[k]===true);
      for (const k of Object.keys(dados)) delete dados[k];
      if (risco) dados.vazamento = true;
      if (anterior) dados.caixa = { semPropria:false };
      const erro = ['vigia', 'prazo', 'limite', 'infra', 'precondicao', 'janela'].includes(e?.message)
        ? e.message
        : e?.name === 'TimeoutError'
          ? 'tempo'
          : 'coleta interrompida';
      diario({ hora: new Date().toISOString(), id, estado: 'parada', passo, classe: erro });
      classe = erro === 'coleta interrompida' ? 'interrompido' : erro;
      z = [risco || anterior ? false : null, passo + ' • ' + erro];
    }
    if (dados.caixa?.semPropria === false) z = [false, 'Uma credencial anterior abriu sessão.'];
    return emitir(
      id,
      z[0] === true ? 'PASS' : z[0] === false ? 'FAIL' : 'INCONCLUSIVO',
      z[1],
      dados,
      desde,
      limpo ? passo : 'limpeza', classe, limpo,
    );
  }
  function concluir() {
    const fim = new Date().toISOString();
    put('indice-' + Date.now() + '.json', {
      contexto,
      fim,
      total: mapa.size,
      casos: [...mapa.values()].map(({ id, estado, sha256, nome }) => ({
        id,
        estado,
        sha256,
        nome: nome ?? id + '.json',
      })),
    });
  }
  return { caso, ids: mapa, concluir, entrada, diario };
}
export function resultado(ok, bom, ruim) {
  return [Boolean(ok), ok ? bom : ruim];
}
