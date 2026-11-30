// SOMENTE LEITURA (BEGIN READ ONLY, sem SET de sessão) no DEV e na Production: pré-voo da 0173/0174.
// Só números: grupos de registro de conselho repetido na mesma clínica (pela mesma normalização da 0173), linhas do
// perfil TISS, respostas de recurso com data futura no calendário da clínica e a última migration do ledger.
// Nenhum número de conselho, nome, CPF ou id sai daqui.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire('C:/dev/Qoro_convenios_tiss_20261110/package.json');
const postgres = require('postgres');
const env = readFileSync('C:/dev/ClinicaOS_V2/.env.local', 'utf8').split(/\r?\n/);
const pick = (key) => {
  const line = env.find((l) => new RegExp(`^\\s*${key}\\s*=`).test(l));
  if (!line) throw new Error(`${key} ausente`);
  return new URL(line.replace(new RegExp(`^\\s*${key}\\s*=\\s*`), '').replace(/^['"]|['"]$/g, ''));
};
const targets = [
  ['DEV', pick('DATABASE_URL_DEV'), 'pqhkirrszzpwezdaqrai'],
  ['PRODUCTION', pick('DATABASE_URL_PROD'), 'shlcbxawrxuaebazuiue'],
];
const out = {};
for (const [name, u, ref] of targets) {
  if (!(u.hostname + ' ' + decodeURIComponent(u.username)).includes(ref)) throw new Error(`${name}: alvo inesperado`);
  if (!u.searchParams.has('sslmode')) u.searchParams.set('sslmode', 'require');
  const sql = postgres(u.toString(), { connect_timeout: 45, max: 1, prepare: false, idle_timeout: 5, onnotice: () => {} });
  try {
    out[name] = await sql.begin('READ ONLY', async (tx) => {
      const [dup] = await tx`
        select count(*)::int grupos_repetidos, coalesce(sum(n), 0)::int linhas_nos_grupos from (
          select count(*) n from public.hi_professional_profiles
           group by clinic_id, council, council_uf,
                    coalesce(nullif(ltrim(upper(regexp_replace(coalesce(council_number, ''), '[^0-9A-Za-z]', '', 'g')), '0'), ''), '0')
          having count(*) > 1) d`;
      const [pp] = await tx`select count(*)::int linhas, count(distinct clinic_id)::int clinicas from public.hi_professional_profiles`;
      const [ap] = await tx`
        select count(*)::int respondidos,
               count(*) filter (where a.answered_on > (now() at time zone coalesce(c.timezone, 'America/Sao_Paulo'))::date)::int resposta_futura,
               count(*) filter (where a.answered_on < a.filed_on)::int resposta_antes_do_envio
          from public.hi_gloss_appeals a join public.clinics c on c.id = a.clinic_id
         where a.answered_on is not null`;
      const [led] = await tx`select count(*)::int linhas from drizzle.__drizzle_migrations`;
      const [obj] = await tx`select to_regclass('public.user_identity_documents') is not null as tabela_0173,
          exists (select 1 from pg_trigger where tgname = 'hi_gloss_appeals_answer_date_guard') as gatilho_0174`;
      const [v] = await tx`select current_setting('server_version') v`;
      return { postgres: v.v, ledger: led.linhas, perfil_tiss: pp, duplicidade_conselho: dup, recursos: ap, objetos: obj };
    });
  } finally {
    await sql.end();
  }
}
console.log(JSON.stringify({ lido_em: new Date().toISOString(), ...out }, null, 1));
