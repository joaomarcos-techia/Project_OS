import { describe, expect, it } from 'vitest';

import {
  PARTNER_CAPABILITIES,
  defaultPartnerCapabilities,
  isPartnerCapability,
} from './partner-capabilities';
import { ALL_PERMISSIONS } from './permissions';

describe('catálogo de capacidades dos parceiros', () => {
  it('não mistura categorias nem usa permissões da equipe', () => {
    const accounting: readonly string[] = PARTNER_CAPABILITIES.contabil;
    const marketing: readonly string[] = PARTNER_CAPABILITIES.marketing;
    expect(accounting.filter((c) => marketing.includes(c))).toEqual([]);
    expect(
      [...accounting, ...marketing].filter((c) => (ALL_PERMISSIONS as string[]).includes(c)),
    ).toEqual([]);
    expect(isPartnerCapability('contabil', 'mkt:painel')).toBe(false);
    expect(isPartnerCapability('marketing', 'mkt:painel')).toBe(true);
  });

  it('deixa os repasses fora do convite padrão', () => {
    expect(defaultPartnerCapabilities('contabil')).not.toContain('con:repasses');
    expect(defaultPartnerCapabilities('contabil')).toHaveLength(
      PARTNER_CAPABILITIES.contabil.length - 1,
    );
    expect(defaultPartnerCapabilities('marketing')).toEqual([...PARTNER_CAPABILITIES.marketing]);
  });
});
