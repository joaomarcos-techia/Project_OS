import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const sha = '18af7e4ee8c1a8f44f0a09ffb9e4745c6b222d61';
const seedHash = '167ce6b261031bee65e52543ff93cceb91358e4480ab03e78e53afd596cb57cb';
const out = path.resolve(process.argv[2]);
const name = process.argv[3];
const port = Number(process.argv[4]);
assert.equal(name,'pura');
assert.equal(os.platform(),'linux');
assert.equal(port,55831);
const etapa=valor=>writeFile(path.join(out,'etapa'),valor);

assert.ok(Number.isInteger(port) && port > 55000 && port < 65000);
const digest = b => createHash('sha256').update(b).digest('hex');
const git = (...args) => execFileSync('git', args, {maxBuffer: 16 * 1024 * 1024});
const gitText = (...args) => git(...args).toString().trim();
assert.equal(gitText('rev-parse', 'HEAD'), sha);
const migrationTree = gitText('rev-parse', sha + ':drizzle/migrations');
const helper = 'scripts/security/scratch-schema.ts';
assert.deepEqual(await readFile(helper), git('show', sha + ':' + helper));
const { startScratchSchema } = await import(pathToFileURL(path.resolve(helper)));
const postgres = createRequire(path.resolve('package.json'))('postgres');
const migrations=[];
for (const row of gitText('ls-tree','-r',sha,'drizzle/migrations').split('\n')) {
  const [entry,file]=row.split('\t');
  if (!/^drizzle\/migrations\/\d{4}.*\.sql$/.test(file)) continue;
  const bytes=await readFile(file);
  const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
  const expected=entry.split(' ')[2];
  const data=blob(bytes)===expected ? bytes : Buffer.from(bytes.toString('utf8').replaceAll('\r\n','\n'));
  assert.equal(blob(data),expected,file);
  migrations.push({file:path.basename(file),body:data.toString()});
}
assert.equal(migrations.length,181);
assert.equal(migrations.at(-1).file,'0180_revoke_public_plan_claims.sql');
assert.equal(gitText('diff','--name-only',sha,'--','src','scripts/security','drizzle'),'');
const moduleAt = rel=>import(pathToFileURL(path.resolve(rel)));
const {derivePartnerPassword,scramVerifier,partnerLoginUrl,isPartnerLoginRole}=await moduleAt('src/lib/db/partner-credentials.ts');
const seed = await readFile(new URL('./ms-evol-2.sql', import.meta.url));
assert.equal(digest(seed),seedHash);
const clinics = [
  {name:'CV',id:'00000000-0000-4000-8000-000000000777',expected:[12000,12000,12000,1,1200000]},
  {name:'CT',id:'00000000-0000-4000-8000-000000000778',expected:[1,1,1,1,7]}
];
const [start,end] = ['2026-11-01','2026-12-01'];
const teamQuery = `SELECT (SELECT count(*)::int FROM public.lancamentos WHERE due_date >= $1::date AND due_date < $2::date) AS lancamentos,
 count(*)::int AS pagamentos, count(DISTINCT lancamento_id)::int AS vinculados, count(DISTINCT clinic_id)::int AS clinicas,
 sum(amount) AS total FROM public.payment_transactions WHERE occurred_at >= $1::date AND occurred_at < $2::date`;
const partnerQuery="SELECT lancamentos,pagamentos,vinculados,clinicas,total::text AS total FROM partner_api.financeiro_mes($1::uuid,'aal2',$2::date,$3::date)";
const accesses='SELECT id,"clinicName",kind,status FROM partner_api.acessos()';
const profile='SELECT partner_api.perfil_de_equipe() AS equipe';
const month=new Date('2026-11-15T12:00:00Z');
const toFinancial = r => [r.lancamentos,r.pagamentos,r.vinculados,r.clinicas,Number(r.total)];
const write = async (suffix, data) => {
  const bytes = JSON.stringify(data,null,2)+'\n';
  await writeFile(path.join(out,name+'-'+suffix+'.json'), bytes, {flag:'wx'});
  return digest(bytes);
};
function stats(samples) {
  const sorted = [...samples].sort((a,b) => a-b);
  const q = p => sorted[Math.ceil(sorted.length*p)-1];
  return {n:samples.length,min:sorted[0],p50:q(.5),p95:q(.95),p99:q(.99),max:sorted.at(-1),iqr:q(.75)-q(.25)};
}
let ordinal=0;
let sondaDoBanco = null, partes = null;
function ocupacao() {
  let ocupado = 0, total = 0;
  for (const cpu of os.cpus()) {
    for (const [k, v] of Object.entries(cpu.times)) { total += v; if (k !== 'idle') ocupado += v; }
  }
  return {ocupado, total};
}
function sondaCpu() {
  const t = performance.now();
  let x = 0;
  for (let i = 0; i < 2_000_000; i++) x = (x + i * 31) % 1_000_003;
  return {ms: performance.now() - t, x};
}
async function measure(run, check) {
  const warmupsMs = [], samplesMs = [], detalhe = [];
  for (let i=0; i<35; i++) {
    partes = null;
    const antes = ocupacao();
    const inicio = new Date().toISOString();
    const before = performance.now();
    const rows = await run();
    const elapsed = performance.now()-before;
    check(rows);
    (i<5? warmupsMs : samplesMs).push(elapsed);
    const cpuMs = sondaCpu().ms;
    const b = performance.now();
    await sondaDoBanco.unsafe('select count(*) from generate_series(1,20000)');
    const bancoMs = performance.now()-b;
    const depois = ocupacao();
    detalhe.push({ordinal:++ordinal,ok:true,ram:os.freemem(),i, aquecimento: i<5, inicio, ms: elapsed, partes, sondaCpuMs: cpuMs, sondaBancoMs: bancoMs,
      ocupacaoDoComputador: (depois.ocupado-antes.ocupado)/Math.max(1, depois.total-antes.total)});
  }
  return {warmupsMs,samplesMs,stats:stats(samplesMs),detalhe};
}
const amostras=[];
await etapa('recursos');
for(let i=0;i<12;i++){
  const a=ocupacao();
  await new Promise(r=>setTimeout(r,5000));
  const b=ocupacao();
  assert.ok(b.total>a.total);
  amostras.push({cpu:(b.ocupado-a.ocupado)/(b.total-a.total),ram:os.freemem()});
}
assert.ok(amostras.every(x=>x.ram>=1.5*1024**3) && amostras.reduce((a,x)=>a+x.cpu,0)/amostras.length<=.7);
await etapa('banco');
const pg = await startScratchSchema({port,migrations,maxConnections:1,passwordAuth:true});
const { sql } = pg;
const clients = [];
const open = (url, onnotice = () => {}) => {
  assert.equal(new URL(url).hostname,'127.0.0.1');
  assert.equal(Number(new URL(url).port),port);
  const conn = postgres(url,{ssl:'require',max:1,prepare:false,onnotice});
  clients.push(conn);
  return conn;
};
try {
  const db = (await sql`select version(), current_setting('server_version') as version_short,
    pg_postmaster_start_time()::text as started, current_setting('enable_seqscan') as enable_seqscan,
    current_setting('plan_cache_mode') as plan_cache_mode`)[0];
  await etapa('massa');
  const setup = await sql.begin(async tx => {
    await tx.unsafe(seed.toString()).simple();
    return await tx`select sigla,count(*)::int as linhas from massa_respostas group by sigla order by sigla`;
  });
  for (const c of clinics) {
    c.email = 'contador-'+c.name+'@example.invalid';
    const [user] = await sql`insert into auth.users(id,email) values(gen_random_uuid(),${c.email}) returning id`;
    c.user = user.id;
    await sql.begin(async tx => {
      await tx`set local session_replication_role=replica`;
      const [row] = await tx`insert into public.clinic_partner_links
        (id,clinic_id,kind,status,user_id,convidado_email,convite_token_sha256,convite_expira_em,convidado_por,capabilities,acesso_desde,aceito_em)
        values(gen_random_uuid(),${c.id}::uuid,'contabil','ativo',${c.user}::uuid,${c.email},decode(repeat('00',31)||${c.name==='CV'?'01':'02'},'hex'),
        now()+interval '7 days',gen_random_uuid(),array['con:painel','con:lancamentos'],date '1900-01-01',now()) returning id`;
      c.link = row.id;
    });
  }
  await sql`insert into public.platform_settings(key,value) values('parceiros','true'::jsonb) on conflict(key) do update set value=excluded.value`;

  for (const t of ['payment_transactions','lancamentos','clinic_partner_links','clinics']) {
    await sql.unsafe('VACUUM (ANALYZE) public.'+t);
  }
  const counts = (await sql`select (select count(*)::int from public.clinics) as clinics,
     (select count(*)::int from public.clinic_partner_links) as links, count(*)::int as payments
     from public.payment_transactions`)[0];
  assert.deepEqual([counts.clinics,counts.links,counts.payments],[2,2,12001]);
  async function conferirMassa(){
    for(const c of clinics){
      const [r]=await sql`select
        (select count(*)::int from public.lancamentos where clinic_id=${c.id}::uuid and due_date>=${start} and due_date<${end}) as lancamentos,
        (select sum(valor) from public.lancamentos where clinic_id=${c.id}::uuid) as valor,
        count(*)::int as pagamentos,count(distinct lancamento_id)::int as vinculados,
        count(distinct clinic_id)::int as clinicas,sum(amount) as total
        from public.payment_transactions where clinic_id=${c.id}::uuid
        and occurred_at>=${start}::date::timestamp at time zone 'America/Sao_Paulo'
        and occurred_at<${end}::date::timestamp at time zone 'America/Sao_Paulo'`;
      assert.deepEqual(toFinancial(r),c.expected);
      assert.equal(Number(r.valor),c.expected[4]);
    }
  }
  await conferirMassa();
  const secret=randomBytes(32).toString('hex');
  const template=new URL(pg.url);
  template.username='qoro_partner';
  for (const c of clinics) {
    const [reserved]=await sql.unsafe('SELECT partner_internal.login_provisiona($1::uuid,null) as role',[c.user]);
    c.role=reserved.role;
    assert.ok(isPartnerLoginRole(c.role));
    const password=derivePartnerPassword(secret,c.role);
    const [confirmed]=await sql.unsafe('SELECT partner_internal.login_provisiona($1::uuid,$2) as role',[c.user,scramVerifier(password)]);
    assert.equal(confirmed.role,c.role);
    c.url=partnerLoginUrl(template.href,c.role,password);
  }
  assert.notEqual(clinics[0].role,clinics[1].role);
  const unavailable=new URL(pg.url);
  unavailable.username='equipe_fixture_inativa';
  Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:unavailable.href,DATABASE_URL_RUNTIME:unavailable.href,
    DATABASE_URL_PARTNER:template.href,PARTNER_LOGIN_SECRET:secret,NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:1',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'publica-ficticia-ensaio'});
  const portal=await moduleAt('src/contexts/identity/internal/partner-portal.ts');
  assert.deepEqual(portal.currentMonthRangeSaoPaulo(month),{de:start,ate:end});
  const team = open(pg.url);
  await team`set role authenticated`;
  const configure = async conn => {
    await conn`set time zone 'America/Sao_Paulo'`;
    return (await conn`select current_user as role, current_setting('TimeZone') as timezone, current_setting('row_security') as rls, pg_backend_pid() as pid`)[0];
  };
  const meta = {sha,run:name,seedHash, migrationTree,migrations:migrations.length,
    executorHash:digest(await readFile(fileURLToPath(import.meta.url))),
    amostras,node:process.version,pg:db.version_short.split(' ')[0],planCache:db.plan_cache_mode,seqscan:db.enable_seqscan,
    timeZone:'America/Sao_Paulo',equipe:'authenticated',parceiro:'individual',factor:1.5,window:[start,end],
    massa:clinics.map(c=>c.expected),contagens:[counts.clinics,counts.links,counts.payments],
    respostas:setup.map(s=>s.linhas),sql:[teamQuery,partnerQuery,accesses,profile].map(digest)};
  assert.ok(/^17[.]/.test(meta.pg)&&meta.seqscan==='on'&&meta.planCache==='auto');
  await etapa('equipe');
  const {role,timezone,rls}=await configure(team);
  meta.teamSession={role,timezone,rls};
  assert.equal(meta.teamSession.role,'authenticated');
  sondaDoBanco = open(pg.url);
  await sondaDoBanco`select 1`;
  for (const [p,v] of [['log_checkpoints','on'],['log_autovacuum_min_duration','0']]) await sql.unsafe(`alter system set ${p} = '${v}'`);
  await sql`select pg_reload_conf()`;
  const atividade = async () => (await sql`select now() as agora,
    (select num_timed + num_requested from pg_stat_checkpointer)::int as checkpoints,
    (select coalesce(sum(autovacuum_count + autoanalyze_count),0)::int from pg_stat_user_tables) as autovacuum`)[0];
  const atividadeAntes = await atividade();
  const teamSeries={}, ceilings={};
  for (const c of clinics) {
    await team`select set_config('app.current_clinic',${c.id},false)`;
    teamSeries[c.name] = await measure(()=>team.unsafe(teamQuery,[start,end]),rows=>assert.deepEqual(toFinancial(rows[0]),c.expected));
    ceilings[c.name] = teamSeries[c.name].stats.p95*meta.factor;
  }
  const frozenAt = new Date().toISOString();
  const frozenHash = await write('tetos',{meta,frozenAt,teamSeries,ceilings});
  await etapa('parceiro');
  const partnerStart=new Date().toISOString(),partnerSeries={},connectionEvidence={};
  function checkFinancial(c,r){assert.ok(r);assert.deepEqual(toFinancial(r),c.expected);}
  function checkLinks(c,rs){assert.equal(rs.length,1);assert.equal(rs[0].id,c.link);assert.equal(rs[0].status,'ativo');assert.equal(rs[0].kind,'contabil');}
  function calls(c){return [
    ['financeiro_mes',partnerQuery,[c.link,start,end],rs=>checkFinancial(c,rs[0])],
    ['acessos',accesses,[],rs=>checkLinks(c,rs)],
    ['perfil_de_equipe',profile,[],rs=>assert.equal(rs[0].equipe,false)]
  ];}
  for (const c of clinics) {
    const conn=open(c.url);
    const [r]=await conn.unsafe(`select current_user=session_user as mesmo_login, current_user::text as role,
      partner_api.identidade() as conta, not rolbypassrls and not rolsuper as restrito,rolconnlimit as limite,
      current_setting('statement_timeout') as statement,current_setting('lock_timeout') as lock,
      current_setting('idle_in_transaction_session_timeout') as idle,current_setting('transaction_timeout') as tx
      from pg_catalog.pg_roles where rolname=session_user`);
    assert.ok(r.mesmo_login && r.restrito);assert.equal(r.role,c.role);assert.equal(r.conta,c.user);assert.equal(r.limite,2);
    connectionEvidence[c.name]={loginDaConta:true,semBypass:true,limite:r.limite,statement:r.statement,lock:r.lock,idle:r.idle,transacao:r.tx};
    await conn.end({timeout:5});
    partnerSeries[c.name]={};
  }
  for(const fase of ['financeiro_mes','painel_banco','acessos','perfil_de_equipe']) for(const c of clinics){
    const session={login:c.role,userId:c.user,grant:c.link};
    const financeiro=()=>portal.readMonthFinance(session,c.link,month);
    const perfil=()=>portal.isTeamProfile(session);
    const acessos=()=>portal.listPartnerAccess(session);
    const painel=async()=>{
      const t0=performance.now();
      assert.equal(await perfil(),false);
      const t1=performance.now();
      const links=await acessos();
      const t2=performance.now();
      const allowed=links.find(l=>l.id===c.link && l.kind==='contabil' && l.status==='ativo');
      assert.ok(allowed);
      const r=await portal.readMonthFinance(session,allowed.id,month);
      partes={perfil:t1-t0,acessos:t2-t1,financeiro:performance.now()-t2};
      return r;
    };
    for(const [label,fn,check] of [
      ['financeiro_mes',financeiro,r=>checkFinancial(c,r)],['painel_banco',painel,r=>checkFinancial(c,r)],
      ['acessos',acessos,rs=>checkLinks(c,rs)],['perfil_de_equipe',perfil,v=>assert.equal(v,false)]
    ]) if(label===fase) partnerSeries[c.name][label]=await measure(fn,check);
  }
  const equipeDepois={};
  for (const c of clinics) {
    await team`select set_config('app.current_clinic',${c.id},false)`;
    equipeDepois[c.name] = await measure(()=>team.unsafe(teamQuery,[start,end]),rows=>assert.deepEqual(toFinancial(rows[0]),c.expected));
  }
  const atividadeDepois = await atividade();
  await conferirMassa();
  assert.equal(ordinal,420);
  const comparacoes=[];
  for(const c of clinics) for(const label of ['financeiro_mes','painel_banco']){
    const teto=ceilings[c.name],p95=partnerSeries[c.name][label].stats.p95;
    comparacoes.push({clinica:c.name,serie:label,p95,teto,ok:p95<=teto});
  }
  const series={meta,frozenAt,frozenHash,teamSeries,ceilings,partnerStart,partnerSeries,
    equipeDepois,connectionEvidence,atividadeAntes,atividadeDepois,comparacoes};
  await write('tempos',series);
  await etapa('planos');
  await sql.unsafe("ALTER DATABASE postgres SET session_preload_libraries TO 'auto_explain'");
  for (const [param,val] of Object.entries({log_format:'json',log_level:'notice',log_nested_statements:'on',log_analyze:'on',log_buffers:'on',log_min_duration:'0'})) {
    await sql.unsafe("ALTER DATABASE postgres SET auto_explain."+param+" TO '"+val+"'");
  }
  let notices = [];
  const capture = notice => {
    const marker = 'plan:\n';
    const message = notice.message ?? '';
    const i=message.indexOf(marker);
    if (i>=0) {
      const p=JSON.parse(message.slice(i+marker.length));
      notices.push(Array.isArray(p)?p[0]:p);
    }
  };
  const planos=[];
  function avaliar(massa,c,rotulo,frio){
    const nos=[];
    const visitar=n=>{
      if(n['Relation Name'])nos.push({rel:n['Relation Name'],tipo:n['Node Type'],
        indice:n['Index Name']??null,linhas:n['Actual Rows'],filtradas:n['Rows Removed by Filter']??0,
        repeticoes:n['Actual Loops']});
      for(const child of n.Plans??[])visitar(child);
    };
    for(const n of notices)if(n.Plan)visitar(n.Plan);
    assert.ok(nos.length>0);
    const acesso=nome=>nos.some(x=>x.rel===nome&&/Index|Bitmap Heap/.test(x.tipo));
    const sequencial=nome=>nos.some(x=>x.rel===nome&&x.tipo.includes('Seq Scan'));
    const excecao=massa==='pura'&&rotulo==='financeiro_mes'&&frio&&c.expected[1]/counts.payments>=.99;
    const recusa=nos.some(x=>x.tipo.includes('Seq Scan')&&
      !(massa==='pura'&&['clinics','clinic_partner_links'].includes(x.rel))&&
      !(excecao&&x.rel==='payment_transactions'));
    let ok=!recusa;
    if(rotulo==='financeiro_mes'){
      ok=ok&&acesso('lancamentos')&&(acesso('payment_transactions')||
          (excecao&&sequencial('payment_transactions')));
    }
    if(rotulo==='acessos'&&massa==='vinculos')ok=ok&&acesso('clinics')&&acesso('clinic_partner_links');
    planos.push({massa,clinica:c.name,rotulo,frio,nos,ok});
    return ok;
  }
  async function planosDaMassa(massa,selecionar) {
    for(const c of clinics){
      const conn=open(c.url,capture);
      try{
        await configure(conn);
        for(const [rotulo,q,args,check] of calls(c).filter(([r])=>selecionar.includes(r))){
          for(let i=0;i<6;i++){
            notices=[];
            check(await conn.unsafe(q,args));
            if(i===0||i===5)avaliar(massa,c,rotulo,i===0);
          }
        }
      }finally{await conn.end({timeout:5});}
    }
  }
  const atualizar=async()=> {
    for(const t of ['payment_transactions','lancamentos','clinic_partner_links','clinics']){
      await sql.unsafe('VACUUM (ANALYZE) public.'+t);
    }
    await conferirMassa();
  };
  await planosDaMassa('pura',['financeiro_mes','acessos','perfil_de_equipe']);
  await etapa('controle');
    await sql`insert into public.clinics (id, slug, nome, status)
      select md5('V-' || g)::uuid, 'e0-v' || g, 'Clínica vínculo ' || g, 'active' from generate_series(1, 2000) g`;
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`insert into public.clinic_partner_links
        (id, clinic_id, kind, status, user_id, convidado_email, convite_token_sha256, convite_expira_em,
         convidado_por, capabilities, acesso_desde, aceito_em)
        select gen_random_uuid(), md5('V-' || g)::uuid, 'contabil', 'ativo', gen_random_uuid(), 'v' || g || '@example.invalid',
               decode(md5('V-' || g) || md5('W-' || g), 'hex'), now() + interval '7 days', gen_random_uuid(),
               array['con:painel','con:lancamentos'], date '1900-01-01', now()
          from generate_series(1, 2000) g`;
    });

  await atualizar();
  const [v]=await sql`select count(*)::int as vinculos,(select count(*)::int from public.clinics) as clinicas
    from public.clinic_partner_links`;
  assert.equal(v.vinculos,2002);
  assert.equal(v.clinicas,2002);
  series.ampliada={vinculos:v.vinculos,clinicas:v.clinicas};
  await planosDaMassa('vinculos',['acessos']);
    await sql`insert into public.clinics (id, slug, nome, status)
      select md5('N-' || g)::uuid, 'e0-n' || g, 'Clínica ruído ' || g, 'active' from generate_series(1, 100) g`;
    await sql`insert into public.lancamentos (id, clinic_id, tipo, descricao, valor, created_via, due_date)
      select md5('N-' || g || '-l-' || i)::uuid, md5('N-' || g)::uuid, 'receber', 'Sintético', 50, 'manual',
             date '2026-11-01' + ((i - 1) % 30)
        from generate_series(1, 100) g cross join generate_series(1, 1000) i`;
    await sql`insert into public.payment_transactions (id, clinic_id, lancamento_id, kind, amount, payment_method, occurred_at)
      select md5('N-' || g || '-p-' || i)::uuid, md5('N-' || g)::uuid, md5('N-' || g || '-l-' || i)::uuid,
             'payment', 50, 'pix', timestamptz '2026-11-01 00:00:00-03' + (i - 1) * interval '3 minutes'
        from generate_series(1, 100) g cross join generate_series(1, 1000) i`;

  await atualizar();
  const [r]=await sql`select count(*)::int as pagamentos from public.payment_transactions`;
  assert.equal(r.pagamentos,112001);
  series.ampliada.pagamentos=r.pagamentos;
  await planosDaMassa('distribuida',['financeiro_mes']);
  // Contraprova final só no cluster efêmero criado acima, após as medições.
  assert.equal(new URL(pg.url).hostname,'127.0.0.1');
  assert.equal(new URL(pg.url).port,'55831');
  await sql`drop index public.payment_transactions_clinic_occurred_idx,public.payment_transactions_clinic_lancamento_idx`;
  const conn=open(clinics[1].url,capture);
  let recusa=false;
  try{
    await configure(conn);
    const [label,q,args,check]=calls(clinics[1])[0];
    notices=[];
    check(await conn.unsafe(q,args));
    recusa=!avaliar('semIndice',clinics[1],label,true)&&planos.at(-1).nos.some(x=>
      x.rel==='payment_transactions'&&x.tipo.includes('Seq Scan'));
  }finally{await conn.end({timeout:5});}
  const ok=recusa&&planos.length===21&&planos.slice(0,-1).every(x=>x.ok)&&
    comparacoes.length===4&&comparacoes.every(x=>x.ok);
  await write('resultado',{...series,planos,recusa,ok});
  assert.ok(ok);
} finally {
  try {await Promise.all(clients.map(c=>c.end({timeout:5})));} finally {await pg.stop();}
}
