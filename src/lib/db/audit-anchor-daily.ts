/**
 * S5 — selo DIÁRIO das trilhas de auditoria (decisão do fundador de 28/11/2026: diário, server-side, sem custo novo).
 * Lógica pura, com as dependências injetadas (banco só de leitura, armazenamento, cópia, autoridade de carimbo), para
 * ser provada sem rede e ligada pelo cron (`/api/cron/audit-anchor-seal`).
 *
 * A cada execução:
 *   1. REFAZ os últimos dias já selados (padrão 7) a partir do banco e compara com o guardado: linha apagada, alterada
 *      ou inserida com data antiga num dia selado vira DIVERGÊNCIA (alerta), sem esperar a verificação semanal;
 *   2. encadeia os dias NOVOS de cada trilha a partir do último resumo guardado (o primeiro selo começa da gênese no
 *      dia de ontem; dias anteriores ao primeiro selo não são ancorados, ficam só com a barreira append-only);
 *   3. sela os resumos de cabeça com carimbo RFC 3161 de autoridades de terceiro e CONFERE cada token (assinatura,
 *      cadeia, uso "timeStamping", hash e nonce); sem nenhum token válido, nada é guardado;
 *   4. guarda o arquivo do dia (cópia principal, sem sobrescrever) e envia a segunda cópia (destino de outra
 *      administração). A cópia só dá disponibilidade: a integridade vem da assinatura da autoridade.
 * Nada de dado pessoal: só resumos SHA-256, contagens e os tokens.
 */
import {
  ANCHOR_GENESIS,
  ANCHOR_TRAILS,
  computeAnchors,
  type AnchorQuery,
  type AnchorTrailSpec,
  type DayAnchor,
} from './audit-anchor';
import {
  buildSeal,
  checkAnchorFile,
  sealDigest,
  sealStatement,
  sealHeads,
  type SealRecord,
} from './audit-anchor-seal';
import type { VerifiedTimeStamp } from './audit-anchor-tsp';

export const DAILY_SEAL_VERSION = 'qoro/audit-daily-seal/v1';
/** Dias novos por execução, no máximo (um atraso longo é recuperado em várias execuções, sem estourar o tempo). */
export const MAX_NEW_DAYS = 31;

type TrailId = AnchorTrailSpec['id'];

export interface DailySealFile {
  version: typeof DAILY_SEAL_VERSION;
  /** Último dia coberto (o arquivo se chama por ele). */
  day: string;
  anchors: Partial<Record<TrailId, DayAnchor[]>>;
  seal: SealRecord;
  verified: Array<VerifiedTimeStamp & { tsa: string }>;
}

export interface Divergence {
  trail: TrailId;
  day: string;
  storedDigest: string;
  currentDigest: string;
  storedCount: number;
  currentCount: number;
}

export interface DailySealDeps {
  /** Consulta SÓ DE LEITURA ao banco (o chamador abre a transação `read only`). */
  query: AnchorQuery;
  /** Arquivos guardados, do mais recente para o mais antigo, no máximo `limit`. */
  recent(limit: number): Promise<DailySealFile[]>;
  /** Grava o arquivo do dia; recusa sobrescrever (lança `AlreadySealedError`). */
  store(file: DailySealFile): Promise<void>;
  /** Segunda cópia (outra administração). Falha não desfaz a principal, mas é relatada. */
  copy(file: DailySealFile): Promise<void>;
  timestamp(
    url: string,
    digestHex: string,
  ): Promise<{ response: Buffer; verified: VerifiedTimeStamp }>;
  tsaUrls: readonly string[];
  now: Date;
  trails?: readonly AnchorTrailSpec[];
  recheckFiles?: number;
}

export class AlreadySealedError extends Error {
  constructor(day: string) {
    super(`o selo de ${day} já existe`);
    this.name = 'AlreadySealedError';
  }
}

export type DailySealOutcome =
  | {
      status: 'sealed';
      day: string;
      days: number;
      tokens: number;
      tsaFailures: string[];
      copyFailed: boolean;
      divergences: Divergence[];
    }
  | { status: 'already_sealed'; day: string; divergences: Divergence[] }
  | {
      status: 'failed';
      reason: 'no_token' | 'anchor_file' | 'store';
      tsaFailures: string[];
      divergences: Divergence[];
    };

const DAY_MS = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => isoDay(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS);

/** Refaz os dias dos arquivos dados e devolve o que não bate com o guardado. */
export async function recheckSealedDays(
  query: AnchorQuery,
  files: readonly DailySealFile[],
  trails: readonly AnchorTrailSpec[] = ANCHOR_TRAILS,
): Promise<Divergence[]> {
  const out: Divergence[] = [];
  for (const file of files) {
    for (const spec of trails) {
      for (const stored of file.anchors[spec.id] ?? []) {
        const [current] = await computeAnchors(query, spec, stored.day, stored.day, stored.prev);
        if (!current || current.digest !== stored.digest) {
          out.push({
            trail: spec.id,
            day: stored.day,
            storedDigest: stored.digest,
            currentDigest: current?.digest ?? '',
            storedCount: stored.count,
            currentCount: current?.count ?? 0,
          });
        }
      }
    }
  }
  return out;
}

export async function runDailySeal(deps: DailySealDeps): Promise<DailySealOutcome> {
  const trails = deps.trails ?? ANCHOR_TRAILS;
  const yesterday = isoDay(
    Date.UTC(deps.now.getUTCFullYear(), deps.now.getUTCMonth(), deps.now.getUTCDate()) - DAY_MS,
  );
  const recent = await deps.recent(Math.max(1, deps.recheckFiles ?? 7));
  const divergences = await recheckSealedDays(deps.query, recent, trails);
  const latest = recent[0] ?? null;
  if (latest && latest.day >= yesterday)
    return { status: 'already_sealed', day: latest.day, divergences };

  const files: DayAnchor[][] = [];
  const anchors: DailySealFile['anchors'] = {};
  for (const spec of trails) {
    const last = latest?.anchors[spec.id]?.at(-1);
    const from = last ? addDays(last.day, 1) : yesterday;
    const prev = last ? last.digest : ANCHOR_GENESIS;
    const capped = addDays(from, MAX_NEW_DAYS - 1);
    const to = capped < yesterday ? capped : yesterday;
    const chain = await computeAnchors(deps.query, spec, from, to, prev);
    if (checkAnchorFile(chain, prev).length > 0) {
      return { status: 'failed', reason: 'anchor_file', tsaFailures: [], divergences };
    }
    anchors[spec.id] = chain;
    files.push(chain);
  }

  const digest = sealDigest(sealStatement(sealHeads(files)));
  const tokens: SealRecord['tokens'] = [];
  const verified: DailySealFile['verified'] = [];
  const tsaFailures: string[] = [];
  for (const url of deps.tsaUrls) {
    try {
      const r = await deps.timestamp(url, digest);
      tokens.push({ tsa: url, response: r.response.toString('base64') });
      verified.push({ tsa: url, ...r.verified });
    } catch (err) {
      tsaFailures.push(
        `${url}: ${err instanceof Error ? ((err as { code?: string }).code ?? err.name) : 'erro'}`,
      );
    }
  }
  if (tokens.length === 0)
    return { status: 'failed', reason: 'no_token', tsaFailures, divergences };

  const day = files.map((f) => f.at(-1)!.day).sort()[0]!;
  const file: DailySealFile = {
    version: DAILY_SEAL_VERSION,
    day,
    anchors,
    seal: buildSeal(files, tokens),
    verified,
  };
  try {
    await deps.store(file);
  } catch (err) {
    if (err instanceof AlreadySealedError) return { status: 'already_sealed', day, divergences };
    return { status: 'failed', reason: 'store', tsaFailures, divergences };
  }
  let copyFailed = false;
  try {
    await deps.copy(file);
  } catch {
    copyFailed = true;
  }
  return {
    status: 'sealed',
    day,
    days: Math.max(...files.map((f) => f.length)),
    tokens: tokens.length,
    tsaFailures,
    copyFailed,
    divergences,
  };
}

/** Texto da segunda cópia (e-mail): só resumos e tokens, com o comando para conferir offline. */
export function dailySealCopyText(file: DailySealFile): string {
  return [
    `Selo diário da trilha de auditoria do Qoro — até ${file.day}`,
    '',
    'Guarde este e-mail: ele é a segunda cópia do selo, fora da administração da plataforma.',
    'Os carimbos de tempo (RFC 3161) são assinados por autoridades de terceiro; qualquer alteração',
    'posterior da trilha deixa de bater com eles. Não há dado pessoal aqui, só resumos SHA-256.',
    '',
    `Resumo selado: ${file.seal.digest}`,
    ...file.seal.heads.map((h) => `${h.trail}: ${h.from} a ${h.to}, cabeça ${h.head}`),
    ...file.verified.map((v) => `Carimbo: ${v.genTime} por ${v.signer}`),
    '',
    'Conferir offline: cada item de seal.tokens é uma TimeStampResp em base64; grave-a em resp.tsr e rode',
    '`openssl ts -verify -digest <resumo selado> -in resp.tsr -CAfile <raiz da autoridade>`.',
    '',
    JSON.stringify(file),
  ].join('\n');
}
