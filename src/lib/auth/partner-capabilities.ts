/**
 * Catálogo de capacidades dos parceiros externos (E-02), fechado por categoria.
 *
 * Espelha `partner_internal.vagas_capacidades` (migration 0177), que é quem de fato recusa
 * capacidade fora da categoria. A paridade é conferida em `scripts/security/partner-seats-db.ts`.
 * Não são permissões do RBAC da equipe: parceiro não tem `profile` nem entra em `PERMISSIONS`.
 */
export const PARTNER_CAPABILITIES = {
  contabil: [
    'con:painel',
    'con:lancamentos',
    'con:exportar',
    'con:documentos',
    'con:solicitar',
    'con:conferir',
    'con:repasses',
  ],
  marketing: [
    'mkt:painel',
    'mkt:campanhas',
    'mkt:promocoes',
    'mkt:formularios',
    'mkt:relatorios',
  ],
} as const;

export type PartnerKind = keyof typeof PARTNER_CAPABILITIES;
export type PartnerCapability = (typeof PARTNER_CAPABILITIES)[PartnerKind][number];

/** Fora do padrão do convite: os repasses mostram remuneração da equipe. */
const OPT_IN: ReadonlySet<PartnerCapability> = new Set(['con:repasses']);

export function defaultPartnerCapabilities(kind: PartnerKind): PartnerCapability[] {
  return (PARTNER_CAPABILITIES[kind] as readonly PartnerCapability[]).filter((c) => !OPT_IN.has(c));
}

export function isPartnerCapability(kind: PartnerKind, value: string): value is PartnerCapability {
  return (PARTNER_CAPABILITIES[kind] as readonly string[]).includes(value);
}
