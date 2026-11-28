import { createHash, randomBytes } from 'node:crypto';
import { rootCertificates } from 'node:tls';

import { describe, expect, it } from 'vitest';

import fixtures from './__fixtures__/tsp-tokens.json';
import {
  timeStampQuery,
  tokenFromResponse,
  TspError,
  verifyTimeStampToken,
} from './audit-anchor-tsp';

const digicert = Buffer.from(fixtures.digicert, 'base64');
const sectigo = Buffer.from(fixtures.sectigo, 'base64');

function code(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof TspError ? e.code : `outro: ${String(e)}`;
  }
}

describe('carimbo de tempo RFC 3161 em JS (S5)', () => {
  it('verifica tokens REAIS da DigiCert e da Sectigo offline, pelas raízes embutidas', () => {
    const d = verifyTimeStampToken(digicert, fixtures.digest);
    expect(d.signer).toContain('DigiCert');
    expect(d.genTime).toMatch(/^2026-11-28T\d{2}:\d{2}:\d{2}/u);
    const s = verifyTimeStampToken(sectigo, fixtures.digest);
    expect(s.signer).toContain('Sectigo');
  });

  it('outro hash: recusado (o token carimba só o hash pedido)', () => {
    const other = createHash('sha256').update('outro enunciado').digest('hex');
    expect(code(() => verifyTimeStampToken(digicert, other))).toBe('imprint_mismatch');
    expect(code(() => verifyTimeStampToken(sectigo, other))).toBe('imprint_mismatch');
  });

  it('assinatura adulterada: recusada', () => {
    for (const token of [digicert, sectigo]) {
      const bad = Buffer.from(token);
      bad[bad.length - 1] = bad[bad.length - 1]! ^ 0x01;
      expect(code(() => verifyTimeStampToken(bad, fixtures.digest))).toMatch(
        /bad_signature|malformed/u,
      );
    }
  });

  it('TSTInfo adulterado (o instante): o resumo assinado não confere', () => {
    const bad = Buffer.from(digicert);
    const at = bad.indexOf(Buffer.from('20261128', 'latin1'));
    expect(at).toBeGreaterThan(0);
    bad[at + 7] = bad[at + 7] === 0x38 ? 0x37 : 0x38; // 28 → 27 (ou 29)
    expect(code(() => verifyTimeStampToken(bad, fixtures.digest))).toBe('digest_mismatch');
  });

  it('autoridade fora das raízes confiáveis: cadeia recusada', () => {
    // Só uma raiz que não tem relação com a DigiCert nem com a Sectigo.
    const unrelated = rootCertificates
      .filter((pem) => !/DigiCert|Sectigo|USERTrust|AAA/u.test(pem))
      .slice(0, 1);
    expect(code(() => verifyTimeStampToken(digicert, fixtures.digest, { roots: unrelated }))).toBe(
      'untrusted_chain',
    );
  });

  it('nonce diferente do pedido: recusado', () => {
    expect(
      code(() => verifyTimeStampToken(digicert, fixtures.digest, { nonce: randomBytes(8) })),
    ).toBe('nonce_mismatch');
  });

  it('token truncado ou lixo: malformado', () => {
    expect(code(() => verifyTimeStampToken(digicert.subarray(0, 200), fixtures.digest))).toBe(
      'malformed',
    );
    expect(code(() => verifyTimeStampToken(Buffer.from('lixo'), fixtures.digest))).toBe(
      'malformed',
    );
  });

  it('pedido: DER do TimeStampReq com SHA-256, nonce positivo e certReq; só aceita 32 bytes', () => {
    const q = timeStampQuery(fixtures.digest, Buffer.from('ff00000000000001', 'hex'));
    expect(q.der[0]).toBe(0x30);
    expect(q.der.includes(Buffer.from('608648016503040201', 'hex'))).toBe(true);
    expect(q.der.includes(Buffer.from(fixtures.digest, 'hex'))).toBe(true);
    expect(q.nonce[0]! & 0x80).toBe(0);
    expect(q.der.subarray(-3).equals(Buffer.from('0101ff', 'hex'))).toBe(true);
    expect(code(() => timeStampQuery('abcd'))).toBe('malformed');
  });

  it('resposta: status recusado (2) não vira token; concedido devolve o token', () => {
    const rejection = Buffer.from('300530030201' + '02', 'hex');
    expect(code(() => tokenFromResponse(rejection))).toBe('not_granted');
    const granted = Buffer.concat([
      Buffer.from([0x30, 0x82, (digicert.length + 5) >> 8, (digicert.length + 5) & 0xff]),
      Buffer.from('3003020100', 'hex'),
      digicert,
    ]);
    expect(tokenFromResponse(granted).equals(digicert)).toBe(true);
  });
});
