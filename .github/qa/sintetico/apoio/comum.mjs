import {base as segura, permitido} from '../ponte.mjs';
import {capturar as origemServidor} from '../origem.mjs';
import { conexao } from '../conexao.mjs';
import {origem,modo,permitida} from '../origem-local.mjs';
import {capturar} from '../janelas.mjs';
import {entregas} from './entrega.mjs';
import {observacoes,fecharPagina,cancelamento,sair} from '../observacoes.mjs';
import {registrarFilho,atividade} from '../partida.mjs';
import {abrirPonte,portaInterna} from '../proxy-convite.mjs';

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function contexto(worktree, envFile, out, nomeDoRecibo, {tls,vars,stats}={}) {
  const require = createRequire(path.join(worktree, 'package.json'));
  const postgres = require('postgres');
  const { chromium } = require('@playwright/test');
  const env = Object.fromEntries(
    readFileSync(envFile, 'utf8')
      .split('\n')
      .filter((line) => line.includes('='))
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]),
  );
  const prints = path.join(out, 'prints');
  mkdirSync(prints, { recursive: true });
  const git = (...args) =>
    spawnSync('git', ['-C', worktree, ...args], { encoding: 'utf8' }).stdout.trim();
  const receipt = {
    inicio: new Date().toISOString(),
    codigo: {
      sha: git('rev-parse', 'HEAD'),
      alteracoesForaDoCommit: git('status', '--porcelain', '--untracked-files=no')
        .split('\n')
        .filter(Boolean).length,
      buildId: readFileSync(path.join(worktree, '.next', 'BUILD_ID'), 'utf8').trim(),
    },
    passos: [],
    afirmacoes: [],
  };
  assert.equal(receipt.codigo.sha, '18af7e4ee8c1a8f44f0a09ffb9e4745c6b222d61');
  assert.equal(receipt.codigo.alteracoesForaDoCommit, 0);
  assert.equal(receipt.codigo.buildId, process.env.QA_BUILD_ID);
  const seguro = (nome, valor) => {
    if (typeof valor !== 'string') return valor;
    if (
      /(?:@|eyJ[\w-]{12}|[a-z0-9_-]{40}|[?&](?:code|token)|postgres(?:ql)?:\/\/|\b\d{6}\b|otpauth)/i.test(
        valor,
      ) &&
      nome !== 'sha'
    )
      return '[filtrado]';
    if (/^(?:cookie|token|jwt|senha|password|secret|email|authorization)$/i.test(nome))
      return '[omitido]';
    return valor
      .replace(/(?:https?|postgres(?:ql)?):\/\/[^ \x27"]+@/gi, '[origem]@')
      .replace(/\beyJ[\w.-]+|[\w.+-]+@[\w.-]+\.\w+/gi, '[omitido]')
      .replace(/[#?]t=[^ ]+/g, '');
  };
  const save = () =>
    writeFileSync(path.join(out, nomeDoRecibo), `${JSON.stringify(receipt, seguro, 2)}\n`);
  function record(passo, dados = {}) {

    if (['origem local','instancia','contas sintéticas distintas','driver-excecao'].includes(passo))
      receipt.passos.push({ passo, ...dados });
    else receipt.passos.push({passo:'observacao'});
    save();
  }
  /** Afirmação que não interrompe o roteiro: o veredito final é a soma delas. */
  function confere(nome, ok, obtido) {
    receipt.afirmacoes.push({ nome: 'controle', ok: Boolean(ok) });
    save();
  }
  const sql = postgres({
    host: '127.0.0.1',
    port: 55711,
    user: 'postgres',
    password: env.C9_DB_PASSWORD,
    database: 'postgres',
    ssl: false,
    max: 2,
    onnotice: () => {},
  });

  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  function jwt(role) {
    const now = Math.floor(Date.now() / 1000);
    const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role, iss: 'c9-local', iat: now, exp: now + 172800 })}`;
    return `${head}.${createHmac('sha256', env.C9_JWT_SECRET).update(head).digest('base64url')}`;
  }
  const derive = (name) =>
    createHash('sha256').update(`${name}-${env.C9_JWT_SECRET}`).digest('hex');

  const entrega = process.env.QORO_PROVA_ENTREGA === '1' ? entregas(tls ? segura : origem, {
    sql, pepper:derive('pepper'), segredo:env.C9_JWT_SECRET,
    tabela:JSON.parse(readFileSync(path.join(process.env.QORO_LAB_DIR,'acoes.json'),'utf8')).tabela,
  }) : null;
  const instancias = new Map();

  const encerrarFilhos = () => {
    for (const {filho} of instancias.values())
      if (filho.exitCode === null && filho.signalCode === null) filho.kill();
  };
  process.once('exit',encerrarFilhos);
  const mensagens = [];
  function caixa(conta) {
    return mensagens
      .filter((m) => m.address === conta.email.toLowerCase())
      .map(({ subject, text }) => ({ subject, text }));
  }
  function ambienteDaApp(porta, parceiro, extra={}) {
    const base = {
      NEXT_TELEMETRY_DISABLED: '1',
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:55713',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: jwt('anon'),
      SUPABASE_SECRET_KEY: jwt('service_role'),
      NEXT_PUBLIC_SENTRY_DSN: '',
      DATABASE_URL: conexao('postgres', env.C9_DB_PASSWORD),
      DATABASE_URL_RUNTIME: conexao('qoro_runtime', env.C9_RUNTIME_PASSWORD),
      PARTNER_LOGIN_SECRET: env.C9_PARTNER_LOGIN_SECRET,
      LOGIN_HASH_PEPPER: derive('pepper'),
      MAGIC_TOKEN_SECRET: derive('magic'),
      CRON_SECRET: derive('cron'),
      CRYPTO_SECRET_BACKEND: 'env',
      CRYPTO_MASTER_KEY_V1: env.C9_CRYPTO_KEY,
      CRYPTO_LOOKUP_SALT: env.C9_CRYPTO_SALT,
      APP_BASE_URL: tls ? segura : origem,
      NODE_OPTIONS: '--max-old-space-size=768',
      NODE_ENV: 'production',
    };
    if (parceiro !== undefined) base.DATABASE_URL_PARTNER = parceiro;

    const sistema = {};
    for (const chave of [
      'PATH',

      'HOME', 'PLAYWRIGHT_BROWSERS_PATH','TEMP',
      'TMP',

    ])
      if (process.env[chave]) sistema[chave] = process.env[chave];
    assert.ok(
      Object.entries(extra).every(
        ([key, value]) =>
          ['SIGNUP_ENABLED', 'SIGNUP_AUTH_ENABLED', 'SIGNUP_IDENTITY_ENABLED'].includes(key) &&
          ['true', 'false'].includes(value),
      ),
    );
    return {
      ...sistema,
      ...base,
      ...vars,
      ...extra,
      QORO_CAIXA_LOCAL: 'sintetico',
      RESEND_API_KEY: randomBytes(32).toString('hex'),
      EMAIL_FROM: ['lab', 'c9.example.invalid'].join('@'),
    };
  }

  /**
   * `parceiro`: 'correto' (conexão pelo contador da instância), 'ausente', ou o texto da variável.
   * `contador`: porta TCP que conta as conexões que ESTA instância abre para o banco do parceiro.
   */
  async function subir(nome, porta, { parceiro = 'correto', contador, extra = {} } = {}) {
    assert.equal(porta, 3100);
    assert.ok(contador === 55716 || contador === undefined);
    const entrada = { conexoes: [], ativas:0, derrubar: false };
    const comPonte=process.env.QORO_R20==='1'&&nome==='combinada';
    const escuta=comPonte?portaInterna:porta;
    let url = parceiro;
    if (contador) {
      entrada.servidor = net
        .createServer((client) => {
          entrada.conexoes.push(Date.now());
          entrada.ativas++;
          client.once('close',()=>{entrada.ativas--;});
          if (entrada.derrubar) return client.destroy();
          const up = net.connect(55714, '127.0.0.1');
          client.pipe(up);
          up.pipe(client);
          client.on('error', () => up.destroy());
          up.on('error', () => client.destroy());
          // Se o pooler fecha antes, o pipe pausa o cliente e o fechamento dele nunca seria lido.
          up.on('close', () => client.resume());
        })
        .listen(contador, '127.0.0.1');
    }
    if (parceiro === 'correto')
      url = `postgres://qoro_partner.c9local@127.0.0.1:${contador}/postgres`;
    if (parceiro === 'ausente') url = undefined;
    const envFilho=ambienteDaApp(porta,url,extra);
    if (entrega) envFilho.QORO_PROVA_ENTREGA='1';
    if(nome.startsWith('c9-'))envFilho.QORO_PARTIDA_LOCAL=path.join(process.env.QORO_LAB_DIR,nome+'.ndjson');
    const filho = spawn(
      process.execPath,
      [
        '--require',
        fileURLToPath(new URL('./caixa.cjs', import.meta.url)),
        path.join(worktree, 'node_modules', 'next', 'dist', 'bin', 'next'),
        'start',
        '-H',
        '127.0.0.1',
        '-p',
        String(escuta),
      ],
      {
        cwd: worktree,
        env: envFilho,

        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      },
    );
    entrega?.ligar(filho);
    if(envFilho.QORO_PARTIDA_LOCAL)registrarFilho(entrada,envFilho.QORO_PARTIDA_LOCAL,filho);
    if (tls) {
      entrada.trilha=origemServidor(filho,out,stats);
    } else capturar(filho,out);
    filho.on('message', (msg) => {
      if (msg?.tipo === 'correio-local') mensagens.push(msg);
    });
    Object.assign(entrada, { filho, porta, base: tls ? segura : origem });
    instancias.set(nome, entrada);
    let pronto = false;
    for (let i = 0; i < 90 && !pronto; i += 1) {
      assert.equal(filho.exitCode, null, `a instância ${nome} saiu ao iniciar`);
      assert.equal(filho.signalCode,null);
      await sleep(1000);
      pronto = await new Promise((resolve) => {
        const s = net.connect(escuta, '127.0.0.1', () => (s.destroy(), resolve(true)));
        s.on('error', () => resolve(false));
      });
    }
    entrada.portaAberta=pronto;
    if(!pronto)throw new DOMException('a instância não abriu a porta','TimeoutError');
    if(comPonte)entrada.fecharPonte=await abrirPonte(out,diag,porta);
    record('origem local', modo);

    const login = await fetch(`${entrada.base}/login`, {
      redirect: 'error',
      signal: AbortSignal.timeout(180_000),
    });
    entrada.paginaServida=true;
    assert.equal(login.status, 200);
    const html = await login.text();
    const id = receipt.codigo.buildId;
    const noHtml = html.includes(id);
    if (!noHtml) {
      const bytes = readFileSync(path.join(worktree, '.next', 'static', id, '_buildManifest.js'));
      const remote = await fetch(entrada.base + '/_next/static/' + id + '/_buildManifest.js', {
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
      });
      assert.ok(
        remote.ok && bytes.length > 0 && Buffer.from(await remote.arrayBuffer()).equals(bytes),
        'build não comprovado no serviço',
      );
    }
    record('instancia', {
      nome,
      escuta: '127.0.0.1',
      porta,
      pid: filho.pid,
      identidade: noHtml ? 'html' : 'manifesto idêntico',
    });
    return entrada;
  }
  // Encerramento preso vira erro visível, em vez de esperar o limite do trabalho.
  function noPrazo(espera, ms) {
    let relogio;
    const limite = new Promise((_, reject) => {
      relogio = setTimeout(() => reject(new DOMException('a instância não encerrou no prazo', 'TimeoutError')), ms);
    });
    return Promise.race([espera, limite]).finally(() => clearTimeout(relogio));
  }
  async function derrubarInstancia(nome) {
    const entrada = instancias.get(nome);
    if (!entrada) return;
    if (entrada.filho.exitCode === null && entrada.filho.signalCode === null) {
      const fim = new Promise((resolve) => entrada.filho.once('exit', resolve));
      entrada.filho.kill();
      await noPrazo(fim, 30_000);
    }
    if(entrada.servidor)await noPrazo(new Promise((resolve,reject)=>entrada.servidor.close(e=>e?reject(e):resolve())),10_000);
    if(entrada.fecharPonte)await entrada.fecharPonte();
    instancias.delete(nome);
  }

  async function ligarRegistro() {
    await sql.unsafe('alter system set log_parameter_max_length = 0');
    await sql.unsafe('alter system set log_parameter_max_length_on_error = 0');
    await sql.unsafe(`alter system set log_statement = 'all'`);
    await sql.unsafe(`alter system set log_line_prefix = '%m [%p] u=%u '`);
    await sql.unsafe('alter system set log_connections = on');
    await sql`select pg_reload_conf()`;
    await sleep(1000);
    const [ligado]=await sql`select current_setting('log_statement')='all' and
      exists(select 1 from pg_file_settings where name='log_connections' and setting='on' and applied) as ok`;
    assert.equal(ligado.ok,true);
  }
  async function desligarRegistro() {
    for (const nome of [
      'log_statement',
      'log_line_prefix',
      'log_connections',
      'log_parameter_max_length',
      'log_parameter_max_length_on_error',
    ])
      await sql
        .unsafe(`alter system reset ${nome}`)
        .catch((erro) => confere('limpeza da prova', false, { erro: erro.name }));
    await sql`select pg_reload_conf()`.catch((erro) =>
      confere('limpeza da prova', false, { erro: erro.name }),
    );
  }
  function linhasDocker(nome, desde) {
    const logs = spawnSync('docker', ['logs', '--since', new Date(desde).toISOString(), nome], {
      encoding: 'utf8',
      maxBuffer: 512e6,
    });
    assert.equal(logs.status,0);
    assert.equal(logs.signal,null);
    return `${logs.stdout}\n${logs.stderr}`.split('\n');
  }
  const INICIO_DE_ENTRADA = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/;
  function entradas(linhas) {
    const lista = [];
    for (const linha of linhas) {
      if (INICIO_DE_ENTRADA.test(linha)) lista.push(linha);
      else if (lista.length && linha.trim()) lista[lista.length - 1] += ` ${linha.trim()}`;
    }
    return lista;
  }
  /** Executa `acao` e devolve as consultas que o banco recebeu entre as duas marcas, separadas por origem. */
  const comprovados=[];
  async function contarConsultas(rotulo, acao) {
    const marca = `c9-marca-${randomBytes(6).toString('hex')}`;
    const desde = Date.now() - 3000;
    await sql.unsafe(`select '${marca}-ini'`);
    const resultado = await acao();
    await sleep(1500);
    await sql.unsafe(`select '${marca}-fim'`);
    await sleep(500);
    const todas = entradas(linhasDocker('qoro-c9-db', desde));
    const i = todas.findIndex((l) => l.includes(`${marca}-ini`));
    const f = todas.findIndex((l) => l.includes(`${marca}-fim`));
    assert.ok(i >= 0 && f > i, `marcas não encontradas no registro do banco (${rotulo})`);
    const papeis=new Set();
    const contagem = { parceiro: [], app: [], auth: 0, intermediario: 0 };
    for (const linha of todas.slice(i + 1, f)) {
      const m = /u=(\S*) LOG: {2}(?:statement|execute [^:]*): (.*)$/s.exec(linha);
      if (!m) continue;
      const [, usuario, texto] = m;
      if (usuario === 'supabase_auth_admin') contagem.auth += 1;
      else if (texto.includes('pg_authid WHERE rolname=$1') || texto.includes('"_supavisor".'))
        contagem.intermediario += 1; // metadados do próprio intermediário de conexões, não são da aplicação
      else if (texto.includes(marca)) continue;
      else {
        const curto = texto.replace(/\s+/g, ' ').trim().slice(0, 300);
        if (/^qoro_p_/.test(usuario)) { papeis.add(usuario); contagem.parceiro.push(curto); }
        else contagem.app.push(`${usuario}: ${curto}`);
      }
    }
    if (rotulo.startsWith('c9-correta-')) {
      assert.equal(papeis.size,1);
      const [papel]=papeis;
      const [membro]=await sql.unsafe(
        "select m.user_id::text as conta from partner_internal.partner_logins m "+
        "join pg_roles r on r.oid=m.role_oid and r.rolname=m.role_name "+
        "where m.estado='ativo' and r.rolname=$1 and r.rolcanlogin and not r.rolsuper and not r.rolbypassrls "+
        "and not r.rolcreaterole and not r.rolcreatedb and pg_has_role(r.oid,'qoro_partner','member')",[papel]);
      assert.ok(membro && contagem.app.length===0);
      comprovados.push({rotulo,conta:membro.conta,papel,total:contagem.parceiro.length,
        identidade:contagem.parceiro.some(q=>q.includes('partner_api.identidade(')),
        sessao:contagem.parceiro.some(q=>q.includes('current_user')&&q.includes('session_user'))});
    }
    return { resultado, consultas: contagem, banco:atividade(todas.slice(i+1,f),marca) };
  }

  async function authUser(tag, confirmed = true) {
    assert.equal(typeof confirmed, 'boolean');
    const email = `${tag}-${randomBytes(6).toString('hex')}@c9.example.invalid`;
    const password = `Aa1!${randomBytes(18).toString('base64url')}`;
    const response = await fetch('http://127.0.0.1:55712/admin/users', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${jwt('service_role')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ email, password, email_confirm: confirmed }),
    });
    assert.equal(response.status, 200, `GoTrue admin respondeu ${response.status}`);
    return { id: (await response.json()).id, email, password };
  }
  async function clinic(nome) {
    const id = randomUUID();
    await sql`insert into public.clinics (id, slug, nome, status)
      values (${id}::uuid, ${`c9-${id.slice(0, 12)}`}, ${nome}, 'active')`;
    const owner = await authUser('titular');
    await sql`insert into public.profiles (id, clinic_id, nome, role, ativo, invite_accepted_at)
      values (${owner.id}::uuid, ${id}::uuid, 'Titular sintético', 'owner'::role_enum, true, now())`;
    const [catalog] = await sql`select p.id as plan_id, pr.id as price_id
      from public.plans p join public.prices pr on pr.plan_id = p.id
      where p.code = 'clinica_2026_2' and pr.billing_cycle = 'monthly' and pr.active_until is null
        and pr.campaign_code is null limit 1`;
    await sql`insert into public.subscriptions
      (clinic_id, plan_id, price_id, billing_status, current_period_end, billing_provider)
      values (${id}::uuid, ${catalog.plan_id}::uuid, ${catalog.price_id}::uuid, 'active',
        now() + interval '20 days', 'abacatepay')`;
    return { id, nome, owner };
  }
  async function membro(c, role, nome) {
    const user = await authUser(role);
    await sql.unsafe(
      `insert into public.profiles (id, clinic_id, nome, role, ativo, invite_accepted_at)
       values ($1::uuid, $2::uuid, $3, '${role}'::role_enum, true, now())`,
      [user.id, c.id, nome],
    );
    return user;
  }
  /** Pela mesma função do produto, no contexto do titular que a tela usa. */
  async function invite(c, email, kind = 'contabil') {
    assert.ok(['contabil', 'marketing'].includes(kind));
    const token = randomBytes(32).toString('hex');
    const [{ id }] = await sql.begin(async (tx) => {
      await tx`select set_config('app.current_clinic', ${c.id}, true), set_config('app.current_user', ${c.owner.id}, true)`;
      return tx`select public.parceiro_convite_criar(${c.id}::uuid, ${kind}, ${email},
        ${createHash('sha256').update(token).digest()}, ${c.owner.id}::uuid, ${randomUUID()}::uuid, 'tudo') as id`;
    });
    return { token, linkId: id };
  }
  async function pagamentos(c, valores) {
    for (const valor of valores) {
      const lancamento = randomUUID();
      await sql`insert into public.lancamentos (id, clinic_id, tipo, descricao, valor, created_via, due_date)
        values (${lancamento}::uuid, ${c.id}::uuid, 'receber', 'Sintético', ${valor}, 'manual', current_date)`;
      await sql`insert into public.payment_transactions (id, clinic_id, lancamento_id, kind, amount, payment_method, occurred_at)
        values (${randomUUID()}::uuid, ${c.id}::uuid, ${lancamento}::uuid, 'payment', ${valor}, 'pix', now())`;
    }
  }
  async function ligarParceiros() {
    await sql`insert into public.platform_settings (key, value)
      values ('parceiros', 'true'::jsonb), ('parceiros_gestao', 'true'::jsonb)
      on conflict (key) do update set value = excluded.value`;
  }

  function totp(secret, at = Date.now()) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = '';
    for (const char of secret.replace(/[\s=]/g, '').toUpperCase())
      bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
    const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
    const digest = createHmac('sha1', key).update(counter).digest();
    const offset = digest[digest.length - 1] & 15;
    return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
  }

  const browser = await chromium.launch({ headless: true, args:tls?.args });
  const diag=observacoes(out,process.env.QORO_LAB_DIR,entrega);
  const problems = diag.problemas;
  const abertas=new Set();
  async function person(label, opcoes = { viewport: { width: 1100, height: 900 } }) {
    assert.ok(!opcoes.ignoreHTTPSErrors && !opcoes.proxy && !opcoes.clientCertificates);
    const context = await browser.newContext({ locale: 'pt-BR', ...opcoes, ignoreHTTPSErrors: false, serviceWorkers: 'block' });
    await context.route('**/*', async (route) => {
      const u = new URL(route.request().url());
      const ok = tls ? permitido(u,'http://127.0.0.1:55713') : permitida(u);
      if (!ok) return entrega ? entrega.abortar(route) : route.abort();
      if (entrega && route.request().method()==='POST') {
        try { await entrega.janelas.antesDeEnviar(route.request()); }
        catch {
          problems.push('fotografia');
          return entrega.abortar(route);
        }
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(45_000);
    await entrega?.instalar(page,label);
    diag.observar(page);
    abertas.add(page);
    page.once('close',()=>abertas.delete(page));
    page.on('response',r=>{if (r.status()===429) problems.push('limite');});
    return page;
  }
  const shot = async (page, name) =>
    record('observacao-' + name, { destino: new URL(page.url()).pathname });
  const texto = async (page) =>
    (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim();
  async function signIn(page, who, parceiro, comLink=false) {
    await page.locator('#email').fill(who.email);
    await page.locator('#password').fill(who.password);
    const entrar = async () => {
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();
      await page.waitForURL((url) => url.pathname !== '/login');
    };
    if (!entrega) return entrar();
    const tipo = comLink ? 'login-convite' : 'login';
    await entrega.janelas.executar(page,tipo,{login:who,parceiro},()=>sair(page,'clique',entrar));
  }

  async function pedir(page, url) {
    const destino = new URL(url);
    assert.ok(destino.origin === origem && permitida(destino));

    const agora = Date.now() / 1000;
    const contexto = await page.context().cookies();
    const cookies = contexto.filter(({ domain, path, expires }) =>
      domain === destino.hostname && (expires === -1 || expires > agora) && path.startsWith('/') &&
      (destino.pathname === path || destino.pathname.startsWith(path.endsWith('/') ? path : path + '/')),
    );

    const seletor = 'qoro-auth-session';
    const sessao = contexto.filter(({ name }) =>
      name === seletor || /^sb-[a-z0-9-]+-auth-token(?:-v2(?:-[a-f0-9]{32})?)?(?:\.\d+)?$/.test(name),
    );
    const sessaoEnviada = sessao.some(k => k.name !== seletor) &&
      sessao.every(k => k.value.length > 0 && cookies.includes(k));
    assert.ok(!sessao.length || sessaoEnviada,
      'Sessão presente no contexto, mas ausente ou incompleta no pedido local.');
    const cookie = cookies.map((k) => `${k.name}=${k.value}`).join('; ');
    try {
      const r = await fetch(destino, {
        redirect: 'manual',
        headers: cookie ? { cookie, accept: 'text/html' } : { accept: 'text/html' },
        signal: AbortSignal.timeout(60_000),
      });
      const corpo = await r.text();
      receipt.passos.push({ passo: 'pedir', sessaoEnviada });
      return { status: r.status, destino: r.headers.get('location'), corpo, sessaoEnviada };
    } catch (error) {
      return {
        status: 'sem-resposta',
        sessaoEnviada: false,
        destino: null,
        corpo: '',
        erro: String(error.cause?.code ?? error.name),
      };
    }
  }

  async function encerrar() {
    try { await encerrarRecursos(); }
    finally { gravarEventos(); }
  }

  async function encerrarRecursos() {
    for (const p of abertas) {
      fecharPagina(p);
      await p.context().close();
    }
    for (const nome of [...instancias.keys()]) await derrubarInstancia(nome);
    process.removeListener('exit',encerrarFilhos);
    await desligarRegistro();
    await browser.close();
    const falhas = receipt.afirmacoes.filter((a) => !a.ok);
    receipt.fim = new Date().toISOString();
    Object.assign(receipt,diag.eventos);
    receipt.veredito = `${receipt.afirmacoes.length - falhas.length} de ${receipt.afirmacoes.length} afirmações`;
    save();
    console.log(
      'VEREDITO',
      receipt.veredito,
      falhas.length ? `falhas: ${falhas.map((a) => a.nome).join(' | ')}` : '',
    );
    mensagens.length = 0;
    if (falhas.length || receipt.passos.some((p) => p.passo === 'driver-excecao'))
      process.exitCode = 1;
    await sql.end({ timeout: 5 });
  }

  function gravarEventos() {
    const eventos=path.join(out,'ocorrencias.ndjson');
    const linhas=existsSync(eventos)?readFileSync(eventos,'utf8').trim().split('\n').map(x=>JSON.parse(x)):[];
    assert.equal(linhas.length,Object.values(diag.eventos).reduce((a,b)=>a+b,0));
    const pedidos=linhas.filter(x=>x.tipo==='pedidosFalhos');
    const registro={...diag.eventos,limite:problems.filter(x=>x==='limite').length,
      transporte:pedidos.map(e=>({metodo:e.metodo,falha:e.falha,cabecalho:e.cabecalho,saindo:e.saindo,
        auxiliar:e.auxiliar,dispensado:cancelamento(e)!==null})),
      pendentes:pedidos.filter(x=>!cancelamento(x)).length};
    if (entrega) {
      registro.transporte = entrega.fechar(registro.transporte);
      Object.assign(registro, entrega.sinaisSemEvento(), entrega.inventario(registro.transporte));
      registro.pendentes = registro.transporte.filter(t => !t.dispensado && !t.comprovado).length;
    }
    writeFileSync(path.join(out,'eventos.json'),JSON.stringify(registro),{flag:'wx'});
  }

  return {
    env,
    sql,
    out,
    record,
    confere,
    receipt,
    instancias,
    ambienteDaApp,
    subir,
    derrubarInstancia,
    ligarRegistro,
    desligarRegistro,
    comprovados,
    contarConsultas,
    linhasDocker,
    jwt,
    authUser,
    clinic,
    membro,
    invite,
    pagamentos,
    ligarParceiros,
    totp,
    person,
    shot,
    texto,
    signIn,
    pedir,
    encerrar,
    problems,
    durante:diag.durante,
    entrega,
    envFile,
    existsSync,
    caixa,
    async rotinaLocal() {
      const resposta=await fetch(origem + '/api/cron/invites-cleanup',{
        redirect:'error',headers:{authorization:'Bearer '+derive('cron')},
        signal:AbortSignal.timeout(65000)});
      await resposta.arrayBuffer();
      return {http:resposta.status};
    },
  };
}
