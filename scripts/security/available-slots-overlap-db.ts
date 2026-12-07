/**
 * QORO-1202-07 A1 — disponibilidade com o código REAL (`getAvailableSlots` → `withTenant` → driver postgres-js)
 * sobre o schema real, num PostgreSQL 17 descartável. Fecha o D1 do QA1: o filtro de sobreposição precisa chegar ao
 * banco (nenhum `ERR_INVALID_ARG_TYPE` no Bind) e devolver os horários certos. Dados fictícios; três clínicas.
 *
 * Casos (horas locais da clínica):
 *   1. Orion A1-1: ocupação 08h45–09h15; busca 09h–10h → só 09h30 (e o primeiro com piso de oferta é 09h30).
 *   2. Fronteira: ocupação 08h30–09h00 não bloqueia 09h00 (termina no início da busca).
 *   3. Fronteira: ocupação 08h45–09h30; o horário que começa às 09h30 segue livre.
 *   4. Orion A1-2: ocupação dom 23h45–seg 00h15; busca dom 23h–seg 01h → só 00h30.
 *   5. Busca que começa na segunda acha a ocupação iniciada no domingo → só 00h30.
 *   6. Preservação: ocupação de outro profissional, de outra clínica e cancelada (slot_occupies_instant falso) não
 *      bloqueiam; controle positivo: na outra clínica, a ocupação dela bloqueia.
 *   7. Horário de verão em America/Santiago (a virada é à meia-noite): ocupação que atravessa o salto (sáb 04/09/2027
 *      23h30, 120 min → dom 02h30) e a volta (sáb 03/04/2027 23h30, 120 min → dom 00h30). Nenhum intervalo negativo.
 *   Em todas as respostas: término depois do início e duração anunciada igual à real.
 *
 * Modo controle (`A1_PG_MODE=controle`, com o `queries.ts` de 13c1069d transplantado pelo lançador): a primeira
 * busca precisa falhar com ERR_INVALID_ARG_TYPE (o `Date` cru no Bind). Não toca DEV nem produção. Uso:
 *   A1_PG_MODE=corrigido TSX_TSCONFIG_PATH=tsconfig.scripts.json \
 *     NODE_OPTIONS="--import ./scripts/security/server-only-hook.mjs" node --import tsx scripts/security/available-slots-overlap-db.ts
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';

import { startScratchSchema } from './scratch-schema';

const MODE = process.env.A1_PG_MODE ?? 'corrigido';
assert.ok(MODE === 'corrigido' || MODE === 'controle', `modo inválido: ${MODE}`);

/** Porta efêmera livre em 127.0.0.1 (nunca as reservadas de outros agentes). */
const port = await new Promise<number>((resolve, reject) => {
  const probe = createServer();
  probe.once('error', reject);
  probe.listen(0, '127.0.0.1', () => {
    const address = probe.address();
    probe.close(() => (typeof address === 'object' && address ? resolve(address.port) : reject()));
  });
});
assert.ok(port !== 39276 && port !== 39277);

const cluster = await startScratchSchema({ port, maxConnections: 4 });
const { sql } = cluster;
for (const key of Object.keys(process.env)) {
  if (key.startsWith('DATABASE_URL')) delete process.env[key];
}
Object.assign(process.env, {
  DATABASE_URL: cluster.url,
  NEXT_PUBLIC_SUPABASE_URL: 'https://ci.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ci',
  LOG_LEVEL: 'error',
});

let passed = 0;
const pass = (message: string) => {
  passed += 1;
  console.log(`PASS: ${message}`);
};
const record = (label: string, value: unknown) =>
  console.log(`REG ${label}: ${JSON.stringify(value)}`);
/** Códigos de erro em toda a cadeia de `cause` (o Drizzle embrulha o erro do driver). */
const errorCodes = (error: unknown): string[] => {
  const codes: string[] = [];
  for (let e = error as { code?: string; cause?: unknown } | undefined; e; ) {
    if (e.code) codes.push(e.code);
    e = e.cause as typeof e;
  }
  return codes;
};

try {
  const { getAvailableSlots } = await import('../../src/contexts/scheduling/queries');

  async function clinic(label: string, timezone: string) {
    const clinicId = randomUUID();
    await sql`insert into public.clinics (id, slug, nome, status, timezone)
      values (${clinicId}::uuid, ${`a1-${clinicId.slice(0, 8)}`}, ${`Clínica ${label} Fictícia`}, 'active', ${timezone})`;
    const patientId = randomUUID();
    await sql`insert into public.patients (id, clinic_id, nome, cpf_encrypted, cpf_hash)
      values (${patientId}::uuid, ${clinicId}::uuid, 'Paciente Fictício', 'synthetic-ciphertext', ${randomUUID()})`;
    const [procedure] = await sql`insert into public.procedures
        (clinic_id, codigo, descricao, valor_padrao, duracao_padrao_min, ativo)
      values (${clinicId}::uuid, 'A1', 'Consulta Fictícia', 150, 30, true) returning id`;
    return { clinicId, patientId, procedureId: procedure!.id as string };
  }
  async function doctor(
    c: { clinicId: string },
    label: string,
    windows: [number, string, string][],
  ) {
    const id = randomUUID();
    await sql`insert into auth.users (id, email) values (${id}::uuid, ${`${id}@example.invalid`})`;
    await sql`insert into public.profiles (id, clinic_id, nome, role, ativo, invite_accepted_at)
      values (${id}::uuid, ${c.clinicId}::uuid, ${`Profissional Fictício ${label}`}, 'doctor', true, now())`;
    for (const [weekday, start, end] of windows)
      await sql`insert into public.doctor_availability (clinic_id, doctor_id, weekday, start_time, end_time)
        values (${c.clinicId}::uuid, ${id}::uuid, ${weekday}, ${start}, ${end})`;
    return id;
  }
  async function occupy(
    c: { clinicId: string; patientId: string; procedureId: string },
    doctorId: string,
    at: string,
    durationMin: number,
    status = 'agendado',
    patientId = c.patientId,
  ) {
    await sql`insert into public.appointments (clinic_id, doctor_id, patient_id, procedure_id, scheduled_at,
        duration_min, status, valor, snapshot_procedure_name, snapshot_procedure_valor,
        snapshot_procedure_duracao_min, snapshot_doctor_nome, created_via)
      values (${c.clinicId}::uuid, ${doctorId}::uuid, ${patientId}::uuid, ${c.procedureId}::uuid,
        ${at}::timestamptz, ${durationMin}, ${status}, 150, 'Consulta Fictícia', 150, ${durationMin},
        'Profissional Fictício', 'attendant')`;
  }

  // São Paulo (UTC-3). 06/12/2026 = domingo (0); 07/12/2026 = segunda (1).
  const alfa = await clinic('Alfa', 'America/Sao_Paulo');
  const beta = await clinic('Beta', 'America/Sao_Paulo');
  const gama = await clinic('Gama', 'America/Santiago');
  const morning: [number, string, string] = [1, '08:00', '12:00'];
  const night: [number, string, string] = [1, '00:00', '02:00'];
  const d1 = await doctor(alfa, 'D1', [morning, night]);
  const d2 = await doctor(alfa, 'D2', [morning]);
  const d3 = await doctor(alfa, 'D3', [morning]);
  const d4 = await doctor(alfa, 'D4', [morning]);
  const b1 = await doctor(beta, 'B1', [morning]);
  const spring = await doctor(gama, 'Salto', [[0, '01:00', '04:00']]);
  const fall = await doctor(gama, 'Volta', [[0, '00:00', '02:00']]);

  await occupy(alfa, d1, '2026-12-07T08:45:00-03:00', 30); // caso 1
  await occupy(alfa, d2, '2026-12-07T08:30:00-03:00', 30); // caso 2
  // Caso 3 com um segundo paciente fictício da Alfa: o caso 1 já ocupa paciente+instante 08h45 e o índice único
  // appointments_patient_slot_uniq (0053) recusaria a semeadura (H1 da janela A1, correção validada pela Íris).
  const alfaP2 = randomUUID();
  await sql`insert into public.patients (id, clinic_id, nome, cpf_encrypted, cpf_hash)
    values (${alfaP2}::uuid, ${alfa.clinicId}::uuid, 'Paciente Fictício 2', 'synthetic-ciphertext', ${randomUUID()})`;
  await occupy(alfa, d3, '2026-12-07T08:45:00-03:00', 45, 'agendado', alfaP2); // caso 3
  await occupy(alfa, d1, '2026-12-06T23:45:00-03:00', 30); // casos 4 e 5
  await occupy(alfa, d4, '2026-12-07T08:45:00-03:00', 30, 'cancelado'); // caso 6
  await occupy(beta, b1, '2026-12-07T08:45:00-03:00', 30); // caso 6, controle positivo na Beta
  // Caso 6, outra clínica (QA3 B1): ocupação REAL gravada na Beta com o profissional D4 da Alfa, sobrepondo 09h.
  // 08h50 e não 08h45: o paciente fictício da Beta já ocupa 08h45 (índice único por paciente e instante).
  await occupy(beta, d4, '2026-12-07T08:50:00-03:00', 30);
  await occupy(gama, spring, '2027-09-05T03:30:00Z', 120); // sáb 04/09 23h30 (GMT-4) → dom 02h30 (GMT-3)
  await occupy(gama, fall, '2027-04-04T02:30:00Z', 120); // sáb 03/04 23h30 (GMT-3) → dom 00h30 (GMT-4)

  const seen: { startAt: string; endAt: string; durationMin: number }[] = [];
  /** Inícios oferecidos em [from, to) pelo código real. */
  async function offered(
    clinicId: string,
    from: string,
    to: string,
    opts: { doctorId?: string; notBefore?: string } = {},
  ) {
    const fromAt = new Date(from);
    const toAt = new Date(to);
    const slots = await getAvailableSlots({
      clinicId,
      from: fromAt,
      to: toAt,
      ...(opts.doctorId ? { doctorId: opts.doctorId } : {}),
      ...(opts.notBefore ? { notBefore: new Date(opts.notBefore) } : {}),
    });
    seen.push(...slots);
    return slots
      .filter((s) => s.startAt >= fromAt.toISOString() && s.startAt < toAt.toISOString())
      .map((s) => ({ doctorId: s.doctorId, startAt: s.startAt }));
  }
  const starts = (rows: { startAt: string }[]) => rows.map((r) => r.startAt);
  const z = (local: string) => new Date(local).toISOString();

  if (MODE === 'controle') {
    let codes: string[] = [];
    let message = '';
    try {
      await offered(alfa.clinicId, '2026-12-07T09:00:00-03:00', '2026-12-07T10:00:00-03:00', {
        doctorId: d1,
      });
    } catch (error) {
      codes = errorCodes(error);
      message = error instanceof Error ? error.message : String(error);
    }
    record('controle', { codes, message: message.slice(0, 300) });
    assert.ok(codes.includes('ERR_INVALID_ARG_TYPE'), 'o controle precisava falhar no Bind');
    pass(
      'controle 13c1069d: getAvailableSlots falha no Bind com ERR_INVALID_ARG_TYPE (D1 reproduzido)',
    );
  } else {
    const window = ['2026-12-07T09:00:00-03:00', '2026-12-07T10:00:00-03:00'] as const;

    assert.deepEqual(starts(await offered(alfa.clinicId, ...window, { doctorId: d1 })), [
      z('2026-12-07T09:30:00-03:00'),
    ]);
    const first = await getAvailableSlots({
      clinicId: alfa.clinicId,
      from: new Date(window[0]),
      to: new Date(window[1]),
      doctorId: d1,
      notBefore: new Date(window[0]),
    });
    assert.equal(first[0]?.startAt, z('2026-12-07T09:30:00-03:00'));
    pass('1. ocupação 08h45–09h15 bloqueia 09h e libera 09h30 (também como primeiro com piso)');

    assert.deepEqual(starts(await offered(alfa.clinicId, ...window, { doctorId: d2 })), [
      z('2026-12-07T09:00:00-03:00'),
      z('2026-12-07T09:30:00-03:00'),
    ]);
    pass('2. ocupação que termina exatamente às 09h não bloqueia 09h');

    assert.deepEqual(starts(await offered(alfa.clinicId, ...window, { doctorId: d3 })), [
      z('2026-12-07T09:30:00-03:00'),
    ]);
    pass('3. o horário que começa exatamente no fim da ocupação (09h30) segue livre');

    assert.deepEqual(
      starts(
        await offered(alfa.clinicId, '2026-12-06T23:00:00-03:00', '2026-12-07T01:00:00-03:00', {
          doctorId: d1,
        }),
      ),
      [z('2026-12-07T00:30:00-03:00')],
    );
    pass('4. ocupação de domingo 23h45 a segunda 00h15 bloqueia 00h; só 00h30');

    assert.deepEqual(
      starts(
        await offered(alfa.clinicId, '2026-12-07T00:00:00-03:00', '2026-12-07T01:00:00-03:00', {
          doctorId: d1,
        }),
      ),
      [z('2026-12-07T00:30:00-03:00')],
    );
    pass('5. a busca que começa na segunda acha a ocupação iniciada no domingo');

    const alfaAll = await offered(alfa.clinicId, ...window);
    assert.deepEqual(
      alfaAll.filter((s) => s.doctorId === d4).map((s) => s.startAt),
      [z('2026-12-07T09:00:00-03:00'), z('2026-12-07T09:30:00-03:00')],
    );
    // D4 segue livre às 09h na Alfa apesar da ocupação dele gravada na Beta (08h50–09h20): o filtro de clínica
    // e o RLS de withTenant atuam juntos; esta prova não separa um do outro.
    const [crossClinic] = await sql`select count(*)::int n from public.appointments
      where doctor_id = ${d4}::uuid and clinic_id = ${beta.clinicId}::uuid and slot_occupies_instant`;
    assert.equal(crossClinic!.n, 1, 'a ocupação de D4 na Beta precisa existir para o caso valer');
    assert.deepEqual(starts(await offered(alfa.clinicId, ...window, { doctorId: d4 })), [
      z('2026-12-07T09:00:00-03:00'),
      z('2026-12-07T09:30:00-03:00'),
    ]);
    assert.ok(alfaAll.every((s) => s.doctorId !== b1));
    assert.deepEqual(starts(await offered(beta.clinicId, ...window, { doctorId: b1 })), [
      z('2026-12-07T09:30:00-03:00'),
    ]);
    pass(
      '6. outro profissional, outra clínica e ocupação cancelada não bloqueiam; na outra clínica a ocupação dela bloqueia',
    );

    assert.deepEqual(
      starts(
        await offered(gama.clinicId, '2027-09-05T03:00:00Z', '2027-09-05T07:00:00Z', {
          doctorId: spring,
        }),
      ),
      ['2027-09-05T05:30:00.000Z', '2027-09-05T06:00:00.000Z', '2027-09-05T06:30:00.000Z'],
    );
    assert.deepEqual(
      starts(
        await offered(gama.clinicId, '2027-04-04T02:00:00Z', '2027-04-04T06:00:00Z', {
          doctorId: fall,
        }),
      ),
      ['2027-04-04T04:30:00.000Z', '2027-04-04T05:00:00.000Z', '2027-04-04T05:30:00.000Z'],
    );
    pass(
      '7. Santiago: ocupação atravessando o salto libera 02h30 de domingo; atravessando a volta libera 00h30',
    );

    record('respostas conferidas', seen.length);
    const wrong = seen.filter(
      (s) =>
        !(s.endAt > s.startAt) ||
        new Date(s.endAt).getTime() - new Date(s.startAt).getTime() !== s.durationMin * 60_000,
    );
    assert.deepEqual(wrong, []);
    pass('nenhum intervalo negativo; duração anunciada igual à real em todas as respostas');
  }
  console.log(`\n${passed} provas aprovadas`);
} catch (error) {
  console.error('FALHOU:', error);
  process.exitCode = 1;
} finally {
  // Fecha os pools do app antes de parar o cluster (como agent-insurance-tools-db.ts).
  const { dbAdmin, db, dbWorker } = await import('../../src/lib/db');
  await Promise.allSettled([
    dbAdmin.$client.end({ timeout: 5 }),
    db.$client.end({ timeout: 5 }),
    dbWorker.$client.end({ timeout: 5 }),
  ]);
  await cluster.stop();
}
