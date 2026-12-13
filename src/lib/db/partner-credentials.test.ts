import { createHash, createHmac } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  derivePartnerPassword,
  partnerVerifier,
  isPartnerLoginRole,
  isPartnerTemplateUser,
  partnerLoginUrl,
  scramVerifier,
} from './partner-credentials';

// Segredo e nomes SINTÉTICOS de teste; nada daqui existe em ambiente algum.
const SECRET = 'a'.repeat(40);
const ROLE = 'qoro_p_0123456789abcdef0123456789abcdef';
const OTHER = 'qoro_p_fedcba9876543210fedcba9876543210';

/** Mesma expressão que `partner_internal.login_provisiona` aplica ao verificador (migration 0178). */
const SQL_VERIFIER =
  /^SCRAM-SHA-256\$[1-9][0-9]{3,6}:(?:[A-Za-z0-9+/]{4}){3,21}(?:[A-Za-z0-9+/]{4}|[A-Za-z0-9+/]{2}[AEIMQUYcgkosw048]=|[A-Za-z0-9+/][AQgw]==)\$[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=:[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/;

describe('derivePartnerPassword', () => {
  it('é determinística, base64url e diferente por papel e por segredo', () => {
    const a = derivePartnerPassword(SECRET, ROLE);
    expect(derivePartnerPassword(SECRET, ROLE)).toBe(a);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(derivePartnerPassword(SECRET, OTHER)).not.toBe(a);
    expect(derivePartnerPassword('b'.repeat(40), ROLE)).not.toBe(a);
  });

  it('é o HMAC-SHA256 do nome com o segredo', () => {
    expect(derivePartnerPassword(SECRET, ROLE)).toBe(
      createHmac('sha256', SECRET).update(ROLE).digest('base64url'),
    );
  });

  it('recusa segredo curto e nome fora do formato', () => {
    expect(() => derivePartnerPassword('curto', ROLE)).toThrow(/curto/);
    for (const bad of ['postgres', 'qoro_partner', 'qoro_p_ABC', `${ROLE}x`, '']) {
      expect(() => derivePartnerPassword(SECRET, bad)).toThrow(/inválido/);
    }
  });
});

describe('scramVerifier', () => {
  it('tem o formato que o banco aceita e o sal muda o verificador', () => {
    const v = scramVerifier('senha-sintetica');
    expect(v).toMatch(SQL_VERIFIER);
    expect(scramVerifier('senha-sintetica')).not.toBe(v);
  });

  it('bate com o vetor da RFC 7677 (senha "pencil", sal e iterações do exemplo)', () => {
    const verifier = scramVerifier('pencil', Buffer.from('W22ZaJ0SNY7soEsUEjb6gQ==', 'base64'));
    const [, rest] = verifier.split('$') as [string, string, string];
    expect(rest.startsWith('4096:W22ZaJ0SNY7soEsUEjb6gQ==')).toBe(true);
    const [storedB64, serverB64] = verifier.split('$')[2]!.split(':') as [string, string];
    // Prova de cliente da RFC: ClientProof = ClientKey XOR HMAC(StoredKey, AuthMessage); aqui o
    // ClientKey não é guardado, então confere pela assinatura do servidor e pelo StoredKey.
    const authMessage =
      'n=user,r=rOprNGfwEbeRWgbNEkqO,' +
      'r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096,' +
      'c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0';
    const serverSignature = createHmac('sha256', Buffer.from(serverB64, 'base64'))
      .update(authMessage)
      .digest('base64');
    expect(serverSignature).toBe('6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=');
    const clientSignature = createHmac('sha256', Buffer.from(storedB64, 'base64'))
      .update(authMessage)
      .digest();
    const proof = Buffer.from('dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=', 'base64');
    const clientKey = Buffer.from(proof.map((byte, i) => byte ^ clientSignature[i]!));
    expect(createHash('sha256').update(clientKey).digest('base64')).toBe(storedB64);
  });
});

describe('partnerLoginUrl', () => {
  it('troca usuário e senha do modelo, mantendo host, porta e opções', () => {
    const url = new URL(
      partnerLoginUrl(
        'postgres://qoro_partner@db.local:5432/postgres?sslmode=require',
        ROLE,
        'p/w+1',
      ),
    );
    expect(url.username).toBe(ROLE);
    expect(decodeURIComponent(url.password)).toBe('p/w+1');
    expect(url.host).toBe('db.local:5432');
    expect(url.pathname).toBe('/postgres');
    expect(url.searchParams.get('sslmode')).toBe('require');
  });

  it('mantém o sufixo .<ref> do pooler', () => {
    const url = new URL(
      partnerLoginUrl('postgres://qoro_partner.abcdref@pooler.local:6543/postgres', ROLE, 'x'),
    );
    expect(url.username).toBe(`${ROLE}.abcdref`);
  });

  it('recusa modelo que não é o do grupo e nome fora do formato', () => {
    for (const template of [
      'postgres://postgres@db.local/postgres',
      'postgres://postgres.abcdref@db.local/postgres',
      `postgres://${OTHER}@db.local/postgres`,
      'postgres://qoro_partner_rt@db.local/postgres',
    ]) {
      expect(() => partnerLoginUrl(template, ROLE, 'x')).toThrow(/modelo/);
    }
    expect(() =>
      partnerLoginUrl('postgres://qoro_partner@db.local/postgres', 'postgres', 'x'),
    ).toThrow(/inválido/);
  });
});

describe('nomes', () => {
  it('isPartnerLoginRole só aceita qoro_p_ + 32 hex minúsculos', () => {
    expect(isPartnerLoginRole(ROLE)).toBe(true);
    for (const bad of [
      'qoro_partner',
      'qoro_p_',
      'QORO_P_0123456789abcdef0123456789abcdef',
      `${ROLE}0`,
    ]) {
      expect(isPartnerLoginRole(bad)).toBe(false);
    }
  });

  it('isPartnerTemplateUser aceita o grupo, com ou sem .<ref>, e nada mais', () => {
    expect(isPartnerTemplateUser('qoro_partner')).toBe(true);
    expect(isPartnerTemplateUser('qoro_partner.abc123')).toBe(true);
    for (const bad of ['postgres', 'qoro_partner_rt', 'qoro_partner.', ROLE, 'qoro_runtime.abc']) {
      expect(isPartnerTemplateUser(bad)).toBe(false);
    }
  });
});

describe('partnerVerifier', () => {
  it('é o mesmo a cada provisionamento e muda com o papel ou o segredo', () => {
    const v = partnerVerifier(SECRET, ROLE);
    expect(partnerVerifier(SECRET, ROLE)).toBe(v);
    expect(partnerVerifier(SECRET, OTHER)).not.toBe(v);
    expect(partnerVerifier('b'.repeat(40), ROLE)).not.toBe(v);
  });

  it('é o verificador da senha derivada', () => {
    const v = partnerVerifier(SECRET, ROLE);
    const salt = Buffer.from(/:([^$]+)\$/.exec(v)?.[1] ?? '', 'base64');
    expect(salt).toHaveLength(16);
    expect(scramVerifier(derivePartnerPassword(SECRET, ROLE), salt)).toBe(v);
  });
});
