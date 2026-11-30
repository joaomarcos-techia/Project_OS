/**
 * Convênios — "hoje" é a data CIVIL da clínica (resíduo da regressão de 30/11): vigência de contrato, de
 * credenciamento e de termo da terminologia comparadas com a data no fuso de `clinics.timezone`, não com
 * `current_date` (UTC no Supabase). Postgres DESCARTÁVEL, schema real, consultas reais (`withTenant`, RLS).
 *
 *  1. O fragmento `clinicTodaySql` em instantes fixos: virada de dia e de mês (01/12 01:30Z = 30/11 em Brasília),
 *     virada de ano (01/01 02:30Z = 31/12), horário de verão antigo (15/01/2019 02:30Z: São Paulo em -02 já é dia 15,
 *     Fortaleza em -03 ainda é dia 14) e um instante de controle em que as datas coincidem.
 *  2. As consultas do app, AGORA, em duas clínicas de fuso extremo (Kiritimati +14 e Pago Pago -11): a qualquer hora,
 *     ao menos uma delas está num dia civil diferente do UTC. Para cada uma: contrato que começa hoje e que termina
 *     hoje contam como vigentes; o que terminou ontem e o que começa amanhã não (resumo, exigência de autorização e
 *     termos da agenda); credenciamento idem; termo TUSS que vence hoje aparece na busca, o vencido ontem não.
 *     E a contraprova: na clínica cujo dia difere do UTC, a regra antiga (`current_date`) erraria.
 *
 * Não toca DEV nem produção. Uso:
 *   SECURITY_PG_BIN=... NODE_OPTIONS="--import ./scripts/security/server-only-hook.mjs" npx tsx --tsconfig tsconfig.scripts.json scripts/security/health-insurance-clinic-date-db.ts
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { sql as sqlTag } from 'drizzle-orm';

import { startScratchSchema } from './scratch-schema';

const PORT = Number(process.env.PORT ?? 55651);
const cluster = await startScratchSchema({ port: PORT, maxConnections: 12 });
const { sql } = cluster;
if (!new RegExp(`@(?:127\\.0\\.0\\.1|localhost):${PORT}/`, 'u').test(cluster.url))
  throw new Error('não é o cluster local');
process.env.DATABASE_URL = cluster.url;
delete process.env.DATABASE_URL_RUNTIME;
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://ci.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ci';
process.env.CRYPTO_SECRET_BACKEND = 'env';
process.env.CRYPTO_MASTER_KEY_V1 = Buffer.alloc(32, 7).toString('base64');
process.env.CRYPTO_LOOKUP_SALT = Buffer.alloc(32, 9).toString('base64');

const { withTenant } = await import('../../src/lib/db/tenant');
const { clinicTodaySql, isAfterClinicToday } = await import(
  '../../src/contexts/health-insurance/internal/clinic-date'
);
const q = await import('../../src/contexts/health-insurance/config-queries');
const { loadHiFixtures, SYS_ACTOR } = await import('./hi-fixtures');

const fx = await loadHiFixtures(sql, {
  store: {
    put: async () => undefined,
    get: async () => new Uint8Array(),
    remove: async () => undefined,
  },
  validateXsd: null,
});
await fx.seedTerminology();
const [tv] = await sql`select id from public.tiss_terminology_versions where version = '202609'`;

let passed = 0;
const ok = (name: string) => {
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};

async function clinicIn(timezone: string) {
  const c = await fx.setupClinic(`fuso ${timezone}`);
  await sql`update public.clinics set timezone = ${timezone} where id = ${c.clinicId}::uuid`;
  return c;
}
const dateAt = (clinicId: string, iso: string) =>
  withTenant(clinicId, async (tx) => {
    const r = (await tx.execute(
      sqlTag`SELECT ${clinicTodaySql(clinicId, sqlTag`${iso}::timestamptz`)}::text AS d`,
    )) as unknown as Array<{ d: string }>;
    return r[0]!.d;
  });

// ── 1. instantes fixos ──────────────────────────────────────────────────────────────────────────────────────
const sp = await clinicIn('America/Sao_Paulo');
const fortaleza = await clinicIn('America/Fortaleza');
const cases: Array<[string, string, string, string]> = [
  ['2026-12-01T01:30:00Z', '2026-11-30', '2026-11-30', 'virada de dia e de mês (UTC já em 01/12)'],
  ['2027-01-01T02:30:00Z', '2026-12-31', '2026-12-31', 'virada de ano (UTC já em 2027)'],
  [
    '2019-01-15T02:30:00Z',
    '2019-01-15',
    '2019-01-14',
    'horário de verão de 2019: SP em -02, Fortaleza em -03',
  ],
  ['2026-11-30T15:00:00Z', '2026-11-30', '2026-11-30', 'controle: datas iguais'],
];
for (const [iso, spDate, fortalezaDate, label] of cases) {
  assert.equal(await dateAt(sp.clinicId, iso), spDate, `SP ${iso}`);
  assert.equal(await dateAt(fortaleza.clinicId, iso), fortalezaDate, `Fortaleza ${iso}`);
  ok(`${label}: ${iso} → SP ${spDate}, Fortaleza ${fortalezaDate}`);
}
// Clínica de outra clínica: o fragmento só lê a própria (RLS); com o id de outra, não há linha e a data é nula.
const crossRead = await withTenant(sp.clinicId, async (tx) => {
  const r = (await tx.execute(
    sqlTag`SELECT ${clinicTodaySql(fortaleza.clinicId)}::text AS d`,
  )) as unknown as Array<{ d: string | null }>;
  return r[0]!.d;
});
assert.equal(crossRead, null, 'a sessão de uma clínica não lê o fuso de outra');
ok('o fuso de outra clínica não é lido pela sessão desta (RLS): data nula, nada vigente');

// ── 2. consultas reais, agora, em fusos extremos ────────────────────────────────────────────────────────────
const [{ utc }] = (await sql`select (now() at time zone 'UTC')::date::text as utc`) as unknown as [
  { utc: string },
];
let exercised = 0;
let ansSeq = 0;
for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
  const c = await clinicIn(tz);
  const [{ today, yesterday, tomorrow }] = (await withTenant(c.clinicId, (tx) =>
    tx.execute(sqlTag`SELECT ${clinicTodaySql(c.clinicId)}::text AS today,
                             (${clinicTodaySql(c.clinicId)} - 1)::text AS yesterday,
                             (${clinicTodaySql(c.clinicId)} + 1)::text AS tomorrow`),
  )) as unknown as [{ today: string; yesterday: string; tomorrow: string }];
  const differs = today !== utc;
  if (differs) exercised += 1;

  const [proc] =
    await sql`select id from public.procedures where clinic_id = ${c.clinicId}::uuid limit 1`;
  const insurer = async (label: string, from: string, until: string | null) => {
    const [ins] = await sql`insert into public.hi_insurers
        (clinic_id, name, registro_ans, provider_id_kind, provider_id_value, status, created_by)
      values (${c.clinicId}::uuid, ${`Operadora ${label}`}, ${String(400000 + (ansSeq += 1))},
              'codigoPrestadorNaOperadora', 'TESTE001', 'active', ${SYS_ACTOR}::uuid) returning id`;
    await sql`insert into public.hi_procedure_contracts
        (clinic_id, insurer_id, guide_type, table_code, procedure_code, description, procedure_id, unit_value_cents,
         valid_from, valid_until, requires_authorization, created_by)
      values (${c.clinicId}::uuid, ${ins!.id}::uuid, 'consulta', '22', '10101012', 'Consulta em consultório',
              ${proc!.id}::uuid, 15000, ${from}::date, ${until}::date, true, ${SYS_ACTOR}::uuid)`;
    await sql`insert into public.hi_credentials (clinic_id, insurer_id, plan_id, professional_id, valid_from, valid_until, status, created_by)
      values (${c.clinicId}::uuid, ${ins!.id}::uuid, null, null, ${from}::date, ${until}::date, 'active', ${SYS_ACTOR}::uuid)`;
    return ins!.id as string;
  };
  const starts = await insurer('começa hoje', today, null);
  const ends = await insurer('termina hoje', '2020-01-01', today);
  const ended = await insurer('terminou ontem', '2020-01-01', yesterday);
  const future = await insurer('começa amanhã', tomorrow, null);
  const live = { [starts]: true, [ends]: true, [ended]: false, [future]: false };

  const setup = await q.getInsuranceSetup(c.clinicId);
  for (const [id, expected] of Object.entries(live)) {
    const row = setup.insurers.find((i) => i.id === id)!;
    assert.equal(row.liveLinesToday, expected ? 1 : 0, `${tz} contrato ${id}`);
    assert.equal(row.clinicCredentialsToday, expected ? 1 : 0, `${tz} credenciamento ${id}`);
    const auth = await q.procedureRequiresAuthorization(c.clinicId, {
      insurerId: id,
      planId: null,
      procedureId: proc!.id as string,
      guideType: 'consulta',
    });
    assert.equal(auth, expected, `${tz} exigência de autorização ${id}`);
    const terms = await q.schedulingTermsForProcedure(c.clinicId, {
      insurerId: id,
      planId: null,
      procedureId: proc!.id as string,
    });
    assert.equal(terms.requiresAuthorization, expected, `${tz} termos da agenda ${id}`);
    const detail = await q.getInsurerDetail(c.clinicId, id, { prices: false });
    assert.equal(
      detail?.credentials[0]?.inForceToday,
      expected,
      `${tz} credenciamento no detalhe ${id}`,
    );
  }
  ok(
    `${tz} (hoje ${today}, UTC ${utc}): começa hoje e termina hoje vigentes; terminou ontem e começa amanhã não — resumo, autorização, agenda e credenciamento`,
  );

  const live22 = tz === 'Pacific/Kiritimati' ? '99001010' : '99002010';
  const dead22 = tz === 'Pacific/Kiritimati' ? '99001020' : '99002020';
  await sql`insert into public.tiss_terms (version_id, table_code, code, term, starts_on, ends_on)
    values (${tv!.id}::uuid, '22', ${live22}, ${`Termo que vence hoje ${tz}`}, '2010-01-01', ${today}::date),
           (${tv!.id}::uuid, '22', ${dead22}, ${`Termo vencido ontem ${tz}`}, '2010-01-01', ${yesterday}::date)`;
  assert.equal(
    (await q.searchOfficialTerms(c.clinicId, '22', live22)).length,
    1,
    `${tz} termo de hoje`,
  );
  assert.equal(
    (await q.searchOfficialTerms(c.clinicId, '22', dead22)).length,
    0,
    `${tz} termo de ontem`,
  );
  ok(`${tz}: termo TUSS que vence hoje aparece na busca; o vencido ontem não`);

  if (differs) {
    // Contraprova: com `current_date` (o dia UTC), a regra antiga erraria nesta clínica.
    const [{ oldStarts, oldEnds }] = (await sql`select
        (${today}::date <= (now() at time zone 'UTC')::date) as "oldStarts",
        (${today}::date >= (now() at time zone 'UTC')::date) as "oldEnds"`) as unknown as [
      { oldStarts: boolean; oldEnds: boolean },
    ];
    assert.ok(
      !oldStarts || !oldEnds,
      `${tz}: a regra UTC trataria um dos dois contratos de hoje como fora de vigência`,
    );
    ok(
      `${tz}: contraprova — o dia UTC (${utc}) difere do civil (${today}) e a regra antiga erraria`,
    );
  }
}
assert.ok(exercised >= 1, 'ao menos uma clínica precisa estar num dia civil diferente do UTC');
ok(
  `${exercised} de 2 clínicas em dia civil diferente do UTC neste instante (a prova não depende da hora da execução)`,
);

// ── 3. datas administrativas que não podem estar no futuro (recurso, recebimento, pedido e recibo de cancelamento) ──
// As guardas do banco (0152, 0165) usam `current_date` (UTC); o app confere no calendário da clínica antes de gravar.
const futureAt = (clinicId: string, day: string, iso: string) =>
  withTenant(clinicId, (tx) => isAfterClinicToday(tx, clinicId, day, sqlTag`${iso}::timestamptz`));
const utcGuardAccepts = async (day: string, iso: string) => {
  const [{ ok: accepted }] = (await sql`select not (${day}::date > (${iso}::timestamptz at time zone 'UTC')::date) as ok`) as unknown as [
    { ok: boolean },
  ];
  return accepted;
};
for (const [label, iso, tomorrowLocal, todayLocal] of [
  ['30/11 às 22h30 em Brasília', '2026-12-01T01:30:00Z', '2026-12-01', '2026-11-30'],
  ['31/12 às 23h30 em Brasília (virada de ano)', '2027-01-01T02:30:00Z', '2027-01-01', '2026-12-31'],
] as const) {
  for (const c of [sp, fortaleza]) {
    assert.equal(await futureAt(c.clinicId, tomorrowLocal, iso), true, `${label}: amanhã local recusado`);
    assert.equal(await futureAt(c.clinicId, todayLocal, iso), false, `${label}: hoje local aceito`);
  }
  assert.equal(await utcGuardAccepts(tomorrowLocal, iso), true, `${label}: a guarda UTC aceitaria`);
  ok(
    `${label}: ${tomorrowLocal} recusado no calendário da clínica (SP e Fortaleza), ${todayLocal} aceito; ` +
      `a guarda UTC do banco aceitaria ${tomorrowLocal}`,
  );
}
// Agora (now()), sob RLS no contexto do tenant, nas clínicas de fuso extremo: amanhã local recusado, hoje aceito.
for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
  const c = await clinicIn(tz);
  const [{ today, tomorrow }] = (await withTenant(c.clinicId, (tx) =>
    tx.execute(
      sqlTag`SELECT ${clinicTodaySql(c.clinicId)}::text AS today, (${clinicTodaySql(c.clinicId)} + 1)::text AS tomorrow`,
    ),
  )) as unknown as [{ today: string; tomorrow: string }];
  assert.equal(await withTenant(c.clinicId, (tx) => isAfterClinicToday(tx, c.clinicId, tomorrow)), true);
  assert.equal(await withTenant(c.clinicId, (tx) => isAfterClinicToday(tx, c.clinicId, today)), false);
  ok(`${tz} agora: ${tomorrow} recusado, ${today} aceito, sob RLS no contexto da clínica`);
}

console.log(`\n${passed} provas, 0 falhas (cluster descartável ${randomUUID().slice(0, 8)})`);
await cluster.stop();
