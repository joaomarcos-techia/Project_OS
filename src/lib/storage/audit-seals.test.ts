import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth/supabase-admin', () => ({ createAdminClient: vi.fn() }));

import {
  AlreadySealedError,
  DAILY_SEAL_VERSION,
  type DailySealFile,
} from '@/lib/db/audit-anchor-daily';

import { AUDIT_SEALS_BUCKET, supabaseAuditSealStore } from './audit-seals';

const file = (day: string): DailySealFile =>
  ({
    version: DAILY_SEAL_VERSION,
    day,
    anchors: {},
    seal: {},
    verified: [],
  }) as unknown as DailySealFile;

/** Storage em memória com a mesma forma das respostas do supabase-js (upload sem sobrescrever). */
function fakeStorage() {
  const objects = new Map<string, string>();
  const calls: Array<{ bucket: string; op: string; path: string }> = [];
  const client = () =>
    ({
      storage: {
        from: (bucket: string) => ({
          list: async (prefix: string) => {
            calls.push({ bucket, op: 'list', path: prefix });
            const names = [...objects.keys()]
              .filter((k) => k.startsWith(`${bucket}:${prefix}/`))
              .map((k) => k.slice(`${bucket}:${prefix}/`.length))
              .sort()
              .reverse();
            return { data: names.map((name) => ({ name })), error: null };
          },
          download: async (path: string) => {
            calls.push({ bucket, op: 'download', path });
            const v = objects.get(`${bucket}:${path}`);
            return v
              ? { data: new Blob([v]), error: null }
              : { data: null, error: { message: 'Object not found' } };
          },
          upload: async (path: string, body: string) => {
            calls.push({ bucket, op: 'upload', path });
            if (objects.has(`${bucket}:${path}`))
              return { data: null, error: { message: 'The resource already exists' } };
            objects.set(`${bucket}:${path}`, body);
            return { data: { path }, error: null };
          },
        }),
      },
    }) as never;
  return { client, objects, calls };
}

describe('supabaseAuditSealStore (S5)', () => {
  it('por padrão grava em daily/ do bucket audit-seals e recusa sobrescrever', async () => {
    const s = fakeStorage();
    const store = supabaseAuditSealStore(s.client);
    await store.store(file('2026-11-28'));
    expect(s.objects.has(`${AUDIT_SEALS_BUCKET}:daily/2026-11-28.json`)).toBe(true);
    await expect(store.store(file('2026-11-28'))).rejects.toBeInstanceOf(AlreadySealedError);
    const [latest] = await store.recent(1);
    expect(latest?.day).toBe('2026-11-28');
  });

  it('prefixo e bucket da prova do DEV ficam separados de daily/', async () => {
    const s = fakeStorage();
    const proof = supabaseAuditSealStore(s.client, { prefix: 'proof/run-1/concorrencia' });
    await proof.store(file('2026-11-28'));
    expect(s.objects.has(`${AUDIT_SEALS_BUCKET}:proof/run-1/concorrencia/2026-11-28.json`)).toBe(
      true,
    );
    expect(await supabaseAuditSealStore(s.client).recent(5)).toEqual([]);
    const other = supabaseAuditSealStore(s.client, { bucket: 'outro-bucket' });
    await other.store(file('2026-11-27'));
    expect(s.calls.at(-1)).toEqual({
      bucket: 'outro-bucket',
      op: 'upload',
      path: 'daily/2026-11-27.json',
    });
  });

  it('recusa prefixo fora do formato (barra final, subida de pasta, maiúsculas)', () => {
    const s = fakeStorage();
    for (const prefix of ['proof/', '../daily', 'Proof/x', '', '/abs'])
      expect(() => supabaseAuditSealStore(s.client, { prefix })).toThrow(
        'prefixo de selo inválido',
      );
  });

  it('ignora objetos que não são selos diários e recusa versão desconhecida', async () => {
    const s = fakeStorage();
    s.objects.set(`${AUDIT_SEALS_BUCKET}:daily/leia-me.txt`, 'x');
    const store = supabaseAuditSealStore(s.client);
    expect(await store.recent(5)).toEqual([]);
    s.objects.set(
      `${AUDIT_SEALS_BUCKET}:daily/2026-11-20.json`,
      JSON.stringify({ version: 'v0', day: '2026-11-20' }),
    );
    await expect(store.recent(5)).rejects.toThrow('versão desconhecida');
  });

  it('falha de gravação que não é conflito vira erro genérico (sem detalhe do Storage)', async () => {
    const client = () =>
      ({
        storage: {
          from: () => ({
            upload: async () => ({ data: null, error: { message: 'Bucket not found' } }),
          }),
        },
      }) as never;
    await expect(supabaseAuditSealStore(client).store(file('2026-11-28'))).rejects.toThrow(
      'não foi possível guardar o selo',
    );
  });
});
