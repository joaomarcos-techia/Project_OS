import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { ANCHOR_GENESIS, type AnchorQuery } from './audit-anchor';
import {
  AlreadySealedError,
  dailySealCopyText,
  MAX_NEW_DAYS,
  runDailySeal,
  type DailySealDeps,
  type DailySealFile,
} from './audit-anchor-daily';

const h = (s: string) => createHash('sha256').update(s).digest('hex');

/** Banco falso: tabela → dia → hashes das linhas (a consulta real é `FROM <tabela> … $1 = dia`). */
function world() {
  const rows = new Map<string, string[]>();
  const put = (table: string, day: string, ...values: string[]) =>
    rows.set(`${table}|${day}`, values.map(h));
  const query: AnchorQuery = async (text, params) => {
    const table = /FROM\s+(\S+)/u.exec(text)![1]!;
    return (rows.get(`${table}|${String(params[0])}`) ?? []).map((x) => ({ h: x }));
  };
  const stored: DailySealFile[] = [];
  const copies: DailySealFile[] = [];
  const tsaCalls: string[] = [];
  const deps = (now: string, over: Partial<DailySealDeps> = {}): DailySealDeps => ({
    query,
    recent: async (limit) => [...stored].reverse().slice(0, limit),
    store: async (file) => {
      if (stored.some((f) => f.day === file.day)) throw new AlreadySealedError(file.day);
      stored.push(JSON.parse(JSON.stringify(file)) as DailySealFile);
    },
    copy: async (file) => {
      copies.push(file);
    },
    timestamp: async (url, digest) => {
      tsaCalls.push(`${url}|${digest}`);
      return {
        response: Buffer.from(`resp:${digest}`),
        verified: {
          genTime: now,
          signer: `CN=${url}`,
          signerFingerprint: 'AA',
          serialNumber: '01',
          policy: '1.2',
        },
      };
    },
    tsaUrls: ['tsa-a', 'tsa-b'],
    now: new Date(now),
    ...over,
  });
  return { rows, put, stored, copies, tsaCalls, deps };
}

describe('selo diário das trilhas (S5)', () => {
  it('primeira execução: sela ontem nas duas trilhas, a partir da gênese, com dois carimbos e as duas cópias', async () => {
    const w = world();
    w.put('public.audit_events', '2026-11-27', 'linha-sigilosa-1', 'linha-sigilosa-2');
    w.put('public.super_admin_actions', '2026-11-27', 'linha-sigilosa-3');
    const r = await runDailySeal(w.deps('2026-11-28T03:30:00Z'));
    expect(r).toMatchObject({
      status: 'sealed',
      day: '2026-11-27',
      tokens: 2,
      copyFailed: false,
      divergences: [],
    });
    const file = w.stored[0]!;
    expect(file.anchors.clinic_audit![0]).toMatchObject({
      day: '2026-11-27',
      count: 2,
      prev: ANCHOR_GENESIS,
    });
    expect(file.anchors.platform_audit![0]).toMatchObject({ count: 1, prev: ANCHOR_GENESIS });
    expect(file.seal.tokens.map((t) => t.tsa)).toEqual(['tsa-a', 'tsa-b']);
    expect(w.tsaCalls.every((c) => c.endsWith(`|${file.seal.digest}`))).toBe(true);
    expect(w.copies).toHaveLength(1);
    expect(dailySealCopyText(file)).toContain(file.seal.digest);
    expect(dailySealCopyText(file)).not.toContain('sigilosa');
  });

  it('dia seguinte: continua do resumo guardado; mesma execução de novo = já selado (nada sobrescrito)', async () => {
    const w = world();
    w.put('public.audit_events', '2026-11-27', 'e1');
    await runDailySeal(w.deps('2026-11-28T03:30:00Z'));
    w.put('public.audit_events', '2026-11-28', 'e2', 'e3');
    const r = await runDailySeal(w.deps('2026-11-29T03:30:00Z'));
    expect(r.status).toBe('sealed');
    const [first, second] = w.stored;
    expect(second!.anchors.clinic_audit![0]!.prev).toBe(first!.anchors.clinic_audit![0]!.digest);
    expect(second!.anchors.clinic_audit![0]!.count).toBe(2);
    expect((await runDailySeal(w.deps('2026-11-29T09:00:00Z'))).status).toBe('already_sealed');
    expect(w.stored).toHaveLength(2);
  });

  it('alteração retroativa num dia selado vira divergência na execução seguinte', async () => {
    const w = world();
    w.put('public.audit_events', '2026-11-27', 'e1', 'e2');
    await runDailySeal(w.deps('2026-11-28T03:30:00Z'));
    w.put('public.audit_events', '2026-11-27', 'e1'); // alguém apagou uma linha de 27/11
    const r = await runDailySeal(w.deps('2026-11-29T03:30:00Z'));
    expect(r.divergences).toEqual([
      expect.objectContaining({
        trail: 'clinic_audit',
        day: '2026-11-27',
        storedCount: 2,
        currentCount: 1,
      }),
    ]);
  });

  it('autoridade fora do ar: um carimbo basta; nenhuma = nada guardado nem copiado', async () => {
    const w = world();
    const half = await runDailySeal(
      w.deps('2026-11-28T03:30:00Z', {
        timestamp: async (url, digest) => {
          if (url === 'tsa-b') throw Object.assign(new Error('fora'), { code: 'http' });
          return world().deps('2026-11-28T03:30:00Z').timestamp(url, digest);
        },
      }),
    );
    expect(half).toMatchObject({ status: 'sealed', tokens: 1, tsaFailures: ['tsa-b: http'] });
    const w2 = world();
    const none = await runDailySeal(
      w2.deps('2026-11-28T03:30:00Z', {
        timestamp: async () => {
          throw new Error('fora');
        },
      }),
    );
    expect(none).toMatchObject({ status: 'failed', reason: 'no_token' });
    expect(w2.stored).toHaveLength(0);
    expect(w2.copies).toHaveLength(0);
  });

  it('segunda cópia falhou: a principal fica, e a falha é relatada', async () => {
    const w = world();
    const r = await runDailySeal(
      w.deps('2026-11-28T03:30:00Z', {
        copy: async () => {
          throw new Error('e-mail fora');
        },
      }),
    );
    expect(r).toMatchObject({ status: 'sealed', copyFailed: true });
    expect(w.stored).toHaveLength(1);
  });

  it(`atraso longo: recupera no máximo ${MAX_NEW_DAYS} dias por execução e continua na seguinte`, async () => {
    const w = world();
    await runDailySeal(w.deps('2026-09-02T03:30:00Z')); // sela 01/09
    const r = await runDailySeal(w.deps('2026-11-28T03:30:00Z'));
    expect(r.status).toBe('sealed');
    expect(w.stored[1]!.anchors.clinic_audit).toHaveLength(MAX_NEW_DAYS);
    expect(w.stored[1]!.anchors.clinic_audit![0]!.day).toBe('2026-09-02');
    const next = await runDailySeal(w.deps('2026-11-28T04:30:00Z'));
    expect(next.status).toBe('sealed');
    expect(w.stored[2]!.anchors.clinic_audit![0]!.prev).toBe(
      w.stored[1]!.anchors.clinic_audit!.at(-1)!.digest,
    );
  });

  it('duas execuções ao mesmo tempo (redeploy, retry do agendador): um arquivo só; a outra vê "já selado"', async () => {
    const w = world();
    w.put('public.audit_events', '2026-11-27', 'e1');
    const [a, b] = await Promise.all([
      runDailySeal(w.deps('2026-11-28T03:30:00Z')),
      runDailySeal(w.deps('2026-11-28T03:30:01Z')),
    ]);
    expect([a.status, b.status].sort()).toEqual(['already_sealed', 'sealed']);
    expect(w.stored).toHaveLength(1);
  });

  it('armazenamento fora do ar: falha relatada, nada copiado; a execução seguinte recupera o dia', async () => {
    const w = world();
    w.put('public.audit_events', '2026-11-27', 'e1');
    const down = await runDailySeal(
      w.deps('2026-11-28T03:30:00Z', {
        store: async () => {
          throw new Error('storage 503');
        },
      }),
    );
    expect(down).toMatchObject({ status: 'failed', reason: 'store' });
    expect(w.stored).toHaveLength(0);
    expect(w.copies).toHaveLength(0);
    const again = await runDailySeal(w.deps('2026-11-28T04:30:00Z'));
    expect(again).toMatchObject({ status: 'sealed', day: '2026-11-27' });
    expect(w.stored[0]!.anchors.clinic_audit![0]).toMatchObject({
      day: '2026-11-27',
      prev: ANCHOR_GENESIS,
    });
  });
});
