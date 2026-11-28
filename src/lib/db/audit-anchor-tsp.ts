/**
 * S5 — carimbo de tempo RFC 3161 em JavaScript puro (sem o binário `openssl`), para o selo diário das âncoras rodar
 * no servidor (função da Vercel). Faz três coisas:
 *   1. monta o pedido (`TimeStampReq`, DER) com o SHA-256 do enunciado do selo, um nonce e `certReq`;
 *   2. lê a resposta (`TimeStampResp`): status concedido e o token (`ContentInfo` → `SignedData` CMS);
 *   3. VERIFICA o token: o `TSTInfo` assinado tem o MESMO hash e o MESMO nonce; o atributo `messageDigest` confere com
 *      o `TSTInfo`; a assinatura do `SignerInfo` confere com a chave do certificado do signatário; esse certificado
 *      tem uso estendido `timeStamping`, valia no instante carimbado e sobe, pelos certificados do próprio token, até
 *      uma raiz CONFIÁVEL (as raízes embutidas no Node, ou as passadas pelo chamador).
 * A integridade vem da assinatura da autoridade de terceiro: quem reescreve a trilha depois não consegue um token com
 * data antiga. Nada de dado pessoal entra no pedido: só o hash.
 */
import { createHash, randomBytes, verify as verifySignature, X509Certificate } from 'node:crypto';
import { rootCertificates } from 'node:tls';

// ── DER mínimo ─────────────────────────────────────────────────────────────────────
interface Der {
  tag: number;
  /** Bytes do elemento inteiro (cabeçalho + conteúdo). */
  raw: Buffer;
  /** Só o conteúdo. */
  value: Buffer;
}

export class TspError extends Error {
  constructor(
    readonly code:
      | 'malformed'
      | 'not_granted'
      | 'imprint_mismatch'
      | 'nonce_mismatch'
      | 'digest_mismatch'
      | 'bad_signature'
      | 'unsupported_algorithm'
      | 'signer_not_found'
      | 'untrusted_chain'
      | 'not_timestamping'
      | 'cert_expired'
      | 'http',
    message: string,
  ) {
    super(message);
    this.name = 'TspError';
  }
}

function readDer(buf: Buffer, offset = 0): Der {
  if (offset + 2 > buf.length) throw new TspError('malformed', 'DER truncado');
  const tag = buf[offset]!;
  let len = buf[offset + 1]!;
  let header = 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n === 0 || n > 4) throw new TspError('malformed', 'comprimento DER não suportado');
    if (offset + 2 + n > buf.length) throw new TspError('malformed', 'DER truncado');
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + buf[offset + 2 + i]!;
    header += n;
  }
  const end = offset + header + len;
  if (end > buf.length) throw new TspError('malformed', 'DER truncado');
  return { tag, raw: buf.subarray(offset, end), value: buf.subarray(offset + header, end) };
}

function children(el: Der): Der[] {
  const out: Der[] = [];
  let at = 0;
  while (at < el.value.length) {
    const c = readDer(el.value, at);
    out.push(c);
    at += c.raw.length;
  }
  return out;
}

function expectTag(el: Der | undefined, tag: number, what: string): Der {
  if (!el || el.tag !== tag) throw new TspError('malformed', `esperado ${what}`);
  return el;
}

function oid(el: Der): string {
  expectTag(el, 0x06, 'OID');
  const b = el.value;
  const parts: number[] = [Math.floor(b[0]! / 40), b[0]! % 40];
  let v = 0;
  for (let i = 1; i < b.length; i++) {
    v = v * 128 + (b[i]! & 0x7f);
    if (!(b[i]! & 0x80)) {
      parts.push(v);
      v = 0;
    }
  }
  return parts.join('.');
}

function encode(tag: number, content: Buffer): Buffer {
  const n = content.length;
  let len: Buffer;
  if (n < 0x80) len = Buffer.from([n]);
  else if (n < 0x100) len = Buffer.from([0x81, n]);
  else if (n < 0x10000) len = Buffer.from([0x82, n >> 8, n & 0xff]);
  else len = Buffer.from([0x83, n >> 16, (n >> 8) & 0xff, n & 0xff]);
  return Buffer.concat([Buffer.from([tag]), len, content]);
}

const OID = {
  sha256: '2.16.840.1.101.3.4.2.1',
  sha384: '2.16.840.1.101.3.4.2.2',
  sha512: '2.16.840.1.101.3.4.2.3',
  signedData: '1.2.840.113549.1.7.2',
  tstInfo: '1.2.840.113549.1.9.16.1.4',
  contentTypeAttr: '1.2.840.113549.1.9.3',
  messageDigestAttr: '1.2.840.113549.1.9.4',
  timeStamping: '1.3.6.1.5.5.7.3.8',
} as const;
const DIGEST_BY_OID: Record<string, 'sha256' | 'sha384' | 'sha512'> = {
  [OID.sha256]: 'sha256',
  [OID.sha384]: 'sha384',
  [OID.sha512]: 'sha512',
};
/** Algoritmos de assinatura aceitos (RSA PKCS#1 v1.5 e ECDSA); RSA-PSS é recusado explicitamente. */
const SIGNATURE_HASH: Record<string, 'sha256' | 'sha384' | 'sha512' | null> = {
  '1.2.840.113549.1.1.1': null, // rsaEncryption: o hash é o do digestAlgorithm do SignerInfo
  '1.2.840.113549.1.1.11': 'sha256',
  '1.2.840.113549.1.1.12': 'sha384',
  '1.2.840.113549.1.1.13': 'sha512',
  '1.2.840.10045.4.3.2': 'sha256',
  '1.2.840.10045.4.3.3': 'sha384',
  '1.2.840.10045.4.3.4': 'sha512',
};

// ── pedido ─────────────────────────────────────────────────────────────────────────
export interface TimeStampQuery {
  der: Buffer;
  nonce: Buffer;
}

/** `TimeStampReq` v1 com SHA-256, nonce de 8 bytes (positivo) e `certReq` (o token traz a cadeia). */
export function timeStampQuery(digestHex: string, nonce: Buffer = randomBytes(8)): TimeStampQuery {
  const digest = Buffer.from(digestHex, 'hex');
  if (digest.length !== 32)
    throw new TspError('malformed', 'o hash do selo tem de ser SHA-256 (32 bytes)');
  const n = Buffer.from(nonce);
  n[0] = n[0]! & 0x7f;
  if (n[0] === 0) n[0] = 1;
  const algId = encode(
    0x30,
    Buffer.concat([
      encode(0x06, Buffer.from('608648016503040201', 'hex')),
      Buffer.from([0x05, 0x00]),
    ]),
  );
  const imprint = encode(0x30, Buffer.concat([algId, encode(0x04, digest)]));
  const der = encode(
    0x30,
    Buffer.concat([
      encode(0x02, Buffer.from([1])),
      imprint,
      encode(0x02, n),
      encode(0x01, Buffer.from([0xff])),
    ]),
  );
  return { der, nonce: n };
}

// ── resposta e verificação ─────────────────────────────────────────────────────────
export interface VerifiedTimeStamp {
  /** Instante assinado pela autoridade (ISO 8601, UTC). */
  genTime: string;
  /** Nome (subject) do certificado que assinou. */
  signer: string;
  /** SHA-256 do certificado do signatário. */
  signerFingerprint: string;
  serialNumber: string;
  policy: string;
}

/** Extrai o token (DER do `ContentInfo`) de uma `TimeStampResp`; recusa status diferente de concedido. */
export function tokenFromResponse(response: Buffer): Buffer {
  const resp = expectTag(readDer(response), 0x30, 'TimeStampResp');
  const [status, token] = children(resp);
  const statusInt = children(expectTag(status, 0x30, 'PKIStatusInfo'))[0];
  const code = expectTag(statusInt, 0x02, 'status').value.readUIntBE(
    0,
    expectTag(statusInt, 0x02, 'status').value.length,
  );
  if (code !== 0 && code !== 1)
    throw new TspError('not_granted', `a autoridade recusou o carimbo (status ${code})`);
  if (!token) throw new TspError('malformed', 'resposta concedida sem token');
  return Buffer.from(token.raw);
}

function generalizedTime(el: Der): string {
  expectTag(el, 0x18, 'GeneralizedTime');
  const s = el.value.toString('latin1');
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\.\d+)?Z$/u.exec(s);
  if (!m) throw new TspError('malformed', `genTime fora do formato: ${s}`);
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${m[7] ? m[7].slice(0, 4) : ''}Z`;
}

function trustedRoots(extraPem: readonly string[] | undefined): X509Certificate[] {
  const pems = extraPem && extraPem.length > 0 ? extraPem : rootCertificates;
  const out: X509Certificate[] = [];
  for (const pem of pems) {
    try {
      out.push(new X509Certificate(pem));
    } catch {
      // certificado ilegível na lista de raízes: ignorado
    }
  }
  return out;
}

/**
 * Verifica o token contra o hash esperado (e o nonce do pedido, quando dado). `roots`: PEMs confiáveis; sem eles,
 * as raízes embutidas no Node (Mozilla). Lança `TspError` com o motivo; devolve o instante e o signatário.
 */
export function verifyTimeStampToken(
  token: Buffer,
  digestHex: string,
  opts: { nonce?: Buffer; roots?: readonly string[] } = {},
): VerifiedTimeStamp {
  const contentInfo = children(expectTag(readDer(token), 0x30, 'ContentInfo'));
  if (oid(contentInfo[0]!) !== OID.signedData)
    throw new TspError('malformed', 'token não é SignedData');
  const signedData = children(
    expectTag(children(expectTag(contentInfo[1], 0xa0, '[0] content'))[0], 0x30, 'SignedData'),
  );
  // version, digestAlgorithms, encapContentInfo, [0] certificates?, [1] crls?, signerInfos
  const encap = children(expectTag(signedData[2], 0x30, 'EncapsulatedContentInfo'));
  if (oid(encap[0]!) !== OID.tstInfo) throw new TspError('malformed', 'conteúdo não é TSTInfo');
  const eContent = expectTag(
    children(expectTag(encap[1], 0xa0, '[0] eContent'))[0],
    0x04,
    'eContent',
  ).value;
  const certsEl = signedData.find((e, i) => i > 2 && e.tag === 0xa0);
  const signerInfos = expectTag(signedData[signedData.length - 1], 0x31, 'signerInfos');

  // TSTInfo: version, policy, messageImprint, serialNumber, genTime, accuracy?, ordering?, nonce?, tsa?, ext?
  const tst = children(expectTag(readDer(eContent), 0x30, 'TSTInfo'));
  const policy = oid(tst[1]!);
  const imprint = children(expectTag(tst[2], 0x30, 'messageImprint'));
  const imprintAlg = oid(children(expectTag(imprint[0], 0x30, 'hashAlgorithm'))[0]!);
  const hashed = expectTag(imprint[1], 0x04, 'hashedMessage').value;
  if (imprintAlg !== OID.sha256 || hashed.toString('hex') !== digestHex.toLowerCase()) {
    throw new TspError('imprint_mismatch', 'o token carimba outro hash');
  }
  const serialNumber = expectTag(tst[3], 0x02, 'serialNumber').value.toString('hex');
  const genTime = generalizedTime(tst[4]!);
  if (opts.nonce) {
    const nonceEl = tst.slice(5).find((e) => e.tag === 0x02);
    const strip = (b: Buffer) => b.subarray(b.findIndex((x) => x !== 0));
    if (!nonceEl || !strip(nonceEl.value).equals(strip(opts.nonce))) {
      throw new TspError('nonce_mismatch', 'o nonce do token não é o do pedido');
    }
  }

  // Certificados embutidos e o signatário.
  const certs = certsEl
    ? children(certsEl)
        .filter((c) => c.tag === 0x30)
        .map((c) => new X509Certificate(c.raw))
    : [];
  const signerInfo = children(expectTag(children(signerInfos)[0], 0x30, 'SignerInfo'));
  const sid = signerInfo[1]!;
  const digestAlg =
    DIGEST_BY_OID[oid(children(expectTag(signerInfo[2], 0x30, 'digestAlgorithm'))[0]!)];
  if (!digestAlg)
    throw new TspError('unsupported_algorithm', 'algoritmo de resumo do signatário não suportado');
  const signedAttrsEl = expectTag(signerInfo[3], 0xa0, 'signedAttrs');
  const sigAlgOid = oid(children(expectTag(signerInfo[4], 0x30, 'signatureAlgorithm'))[0]!);
  if (!(sigAlgOid in SIGNATURE_HASH)) {
    throw new TspError(
      'unsupported_algorithm',
      `algoritmo de assinatura não suportado: ${sigAlgOid}`,
    );
  }
  const signature = expectTag(signerInfo[5], 0x04, 'signature').value;

  // Candidatos: pelo número de série quando o `sid` é emissor + série; com `subjectKeyIdentifier`, todos. O signatário
  // é o candidato cuja chave confere a assinatura (abaixo); nenhum = não veio no token.
  let candidates = certs;
  if (sid.tag === 0x30) {
    const serial = expectTag(children(sid)[1], 0x02, 'serial').value.toString('hex').toUpperCase();
    const norm = (s: string) => s.replace(/^0+/u, '');
    candidates = certs.filter((c) => norm(c.serialNumber.toUpperCase()) === norm(serial));
  }
  if (candidates.length === 0)
    throw new TspError('signer_not_found', 'o certificado do signatário não veio no token');

  // Atributos assinados: contentType = TSTInfo e messageDigest = resumo do TSTInfo.
  let messageDigest: Buffer | null = null;
  let contentTypeOk = false;
  for (const attr of children(signedAttrsEl)) {
    const [type, values] = children(attr);
    const t = oid(type!);
    const first = children(expectTag(values, 0x31, 'valores do atributo'))[0]!;
    if (t === OID.messageDigestAttr) messageDigest = expectTag(first, 0x04, 'messageDigest').value;
    if (t === OID.contentTypeAttr) contentTypeOk = oid(first) === OID.tstInfo;
  }
  if (!contentTypeOk)
    throw new TspError('malformed', 'atributo contentType ausente ou diferente de TSTInfo');
  if (!messageDigest || !createHash(digestAlg).update(eContent).digest().equals(messageDigest)) {
    throw new TspError('digest_mismatch', 'o TSTInfo não confere com o resumo assinado');
  }
  // A assinatura cobre os atributos com a etiqueta de SET (0x31), não a [0] implícita.
  const signedBytes = Buffer.concat([Buffer.from([0x31]), signedAttrsEl.raw.subarray(1)]);
  const sigHash = SIGNATURE_HASH[sigAlgOid] ?? digestAlg;
  const signer = candidates.find((c) => {
    try {
      return verifySignature(sigHash, signedBytes, c.publicKey, signature);
    } catch {
      return false;
    }
  });
  if (!signer) throw new TspError('bad_signature', 'a assinatura do token não confere');

  // Uso estendido, validade no instante carimbado e cadeia até uma raiz confiável.
  if (!(signer.keyUsage ?? []).includes(OID.timeStamping)) {
    throw new TspError('not_timestamping', 'o certificado do signatário não é de carimbo de tempo');
  }
  const at = new Date(genTime).getTime();
  const roots = trustedRoots(opts.roots);
  const isRoot = (c: X509Certificate) => roots.some((r) => r.fingerprint256 === c.fingerprint256);
  let current = signer;
  for (let depth = 0; depth < 6; depth++) {
    if (at < new Date(current.validFrom).getTime() || at > new Date(current.validTo).getTime()) {
      throw new TspError(
        'cert_expired',
        `certificado fora da validade no instante carimbado: ${current.subject}`,
      );
    }
    if (isRoot(current)) {
      return {
        genTime,
        signer: signer.subject.replace(/\n/gu, ', '),
        signerFingerprint: signer.fingerprint256,
        serialNumber,
        policy,
      };
    }
    const issuedByRoot = roots.find((r) => current.checkIssued(r) && current.verify(r.publicKey));
    if (issuedByRoot) {
      current = issuedByRoot;
      continue;
    }
    const parent = certs.find(
      (c) =>
        c !== current &&
        c.fingerprint256 !== current.fingerprint256 &&
        current.checkIssued(c) &&
        current.verify(c.publicKey),
    );
    if (!parent) break;
    current = parent;
  }
  throw new TspError('untrusted_chain', 'a cadeia do signatário não chega a uma raiz confiável');
}

/** Pede o carimbo a uma autoridade (HTTP POST `application/timestamp-query`) e já devolve o token verificado. */
export async function requestVerifiedTimeStamp(
  url: string,
  digestHex: string,
  opts: { roots?: readonly string[]; timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<{ response: Buffer; token: Buffer; verified: VerifiedTimeStamp }> {
  const q = timeStampQuery(digestHex);
  const res = await (opts.fetchImpl ?? fetch)(url, {
    method: 'POST',
    headers: { 'content-type': 'application/timestamp-query' },
    body: new Uint8Array(q.der),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
  });
  if (!res.ok) throw new TspError('http', `a autoridade respondeu HTTP ${res.status}`);
  // A resposta inteira é o que o selo guarda: continua verificável também pelo `openssl ts -verify`.
  const response = Buffer.from(await res.arrayBuffer());
  const token = tokenFromResponse(response);
  return {
    response,
    token,
    verified: verifyTimeStampToken(token, digestHex, {
      nonce: q.nonce,
      ...(opts.roots ? { roots: opts.roots } : {}),
    }),
  };
}
