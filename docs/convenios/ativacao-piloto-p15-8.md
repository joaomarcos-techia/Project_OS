# P15.8: ativação controlada do piloto TISS (procedimento; NÃO executado)

**Estado (01/12/2026):** preparado e **não executado**. **P15.8: PARTIAL**, aguardando a ativação real nos termos do
critério ("ativação controlada por flag numa clínica piloto"). A publicação técnica de 01/12 não conta como ativação.

**Quem executa:** o fundador ou um super admin autorizado por ele, com AAL2 e TOTP. O agente só faz as leituras (§2,
§4, §5 e §7) e registra a evidência. Nenhum passo grava no banco fora do console auditado.

## 1. Pré-condições (todas verdes antes do primeiro clique)

| # | Condição | Como conferir | Estado em 01/12 |
| --- | --- | --- | --- |
| 1 | Clínica piloto **interna e controlada**, escolhida por escrito pelo fundador (nome, id, data) | registro da decisão neste arquivo, §8 | **pendente** (decisão do fundador) |
| 2 | Assinatura paga e ativa num plano que **inclui Convênios** | `public.qoro_premium_denial_for(<clínica>, 'health_insurance')` = nulo (monitor com `--clinic`, campo `pilot.premiumDenial`) | 3 clínicas passam hoje (clientes reais). A clínica interna precisa passar **sem atalho**: o banco recusa o módulo sem isso (gatilho `hi_aa_premium_settings`) |
| 3 | Disponibilidade comercial `convenios.available` com caminho auditado | `/admin/config` › Operação › Disponibilidade comercial (AAL2, TOTP, motivo, `super_admin_actions`) | **implementado em 01/12 no PR #80 (pronto para revisão), ainda não publicado.** O build da Production (`48a38a94`) não tem o interruptor (`pos-release-estabilizacao-20261201.md` §7); ele entra com a próxima promoção autorizada. **Nunca gravar a flag direto no banco** |
| 4 | Perfil profissional TISS (conselho, número, UF) e permissões pela matriz I.2 | Convênios › Configuração da clínica piloto | a fazer no dia, pela clínica |
| 5 | Aviso de coleta do CPF aprovado e publicado | texto aprovado (LGPD art. 7º, II; requisito 41) | **pendente.** Sem ele: não registrar CPF de usuário real, e o perfil de segurança (item 9) fica desligado |
| 6 | S6-A | unicidade por clínica na Production (0173); a pergunta 4 à ANS segue aberta | vigente: **uma clínica só**, sem declarar conformidade |
| 7 | S9 | E1 e E4 aprovadas internamente; E5 condicional | vigente: limites de expansão; a ativação não libera as condições |
| 8 | Contenção do intercâmbio externo | `PRODUCTION_HOMOLOGATIONS` vazio no código publicado; 0 credenciais de webservice (monitor) | ok: envio **só manual**, feito pela própria clínica no portal da operadora |
| 9 | Perfil de segurança TISS (`TISS_SECURITY_PROFILE_ENFORCE` e as outras `TISS_SECURITY_PROFILE_*`) | variável da Vercel | desligado. Ligar exige variável **e novo deployment** (a Vercel aplica a variável só em deploy novo), ou seja, outra promoção com autorização própria, depois do item 5 |
| 10 | Monitor verde na véspera e no dia | §2 | saída 0 em 01/12 10:24Z (modo antes da ativação) |
| 11 | Reversão ensaiada | §6 (desligar é sempre permitido e preserva os registros) | provada no sintético (`platform-db`, `module-switch-db`) |

## 2. Leitura de prontidão (agente, só leitura: véspera e dia)

```bash
# estado inerte (nenhuma clínica ligada)
DATABASE_URL_PROD=... npx tsx scripts/ops/tiss-pilot-monitor.ts --expected-ref shlcbxawrxuaebazuiue \
  --since <agora ISO> --expect-ledger <linhas do ledger no dia>
# a clínica escolhida, antes de ligar: espere premiumDenial = null e pilot_module_off (só info)
DATABASE_URL_PROD=... npx tsx scripts/ops/tiss-pilot-monitor.ts --expected-ref shlcbxawrxuaebazuiue \
  --clinic <uuid da clínica piloto> --since <agora ISO> --expect-ledger <linhas>
```

Saída 0 nas duas leituras. Qualquer `critical` ou `alert`: não ativar.

## 3. Ativação (fundador ou super admin; só a clínica aprovada)

1. Registrar **T0** (UTC), o nome de quem executa e a referência da autorização (§8).
2. `/admin/config` › Operação › Disponibilidade comercial › Convênios (TISS) → **Tornar disponível**, com TOTP e o
   motivo "Piloto interno P15.8, autorização do fundador de DD/MM/AAAA". Só com o interruptor do item 3 do §1 já
   publicado. A leitura em cache leva até ~30 s para refletir; se o passo 3 disser "ainda não está disponível",
   aguarde e repita.
3. Console › Clínicas › clínica piloto › Convênios → **Ligar**, com TOTP e o mesmo motivo. O serviço recusa sem a
   disponibilidade ou sem o direito comercial; o banco recusa de novo.
4. Na clínica piloto, em Convênios › Configuração: operadora com envio **manual**, plano, contrato, profissional e
   documento. Nenhuma credencial de webservice.

## 4. Verificação de acesso (até T0 + 15 min)

- **Na piloto:** owner e gestor abrem `/convenios` sem o aviso "não está habilitado". A recepção e a médica veem o que
  a matriz I.2 dá a cada papel.
- **Fora da piloto:** o monitor com `--clinic <piloto>` mostra `clinicsEnabledOtherThanPilot = 0`.
- **Trilha:** `super_admin_actions` com `health_insurance.module.enable` e a trilha da piloto com
  `health_insurance.module.enabled_by_platform`, com autor e motivo. O monitor conta isso em `periodo.trilha_*`.

## 5. Isolamento e ausência de intercâmbio externo (T0 + 15 min e diariamente)

Monitor com `--clinic <piloto> --since <T0>` com saída 0, conferindo:
- `tiss_outside_pilot` ausente (0 guias e 0 lotes fora da piloto);
- `connector_send` e `webservice_credential` ausentes;
- `audit_trail_degraded` e `rls_missing` ausentes.

O envio de lote é **manual**: a clínica exporta o XML e sobe no portal da operadora. O Qoro não chama a operadora.

## 6. Reversão da flag (a qualquer momento; obrigatória com qualquer `critical`)

1. Console › Clínicas › piloto › Convênios → **Desligar**, com TOTP e motivo. Desligar é sempre permitido: guias,
   lotes, glosas e obrigações já criadas continuam para consulta e preservação (classe B/C).
2. Se não houver outra clínica aprovada: disponibilidade comercial → **desligar**.
3. Monitor: `clinicsEnabled = 0` e `pilot_module_off`, só como info. Registrar T_reversão e o motivo.
4. **Não** apagar guia, lote ou arquivo e **não** ajustar dado à mão. Divergência se trata por reprocessamento
   (`runbooks-operacionais.md` §4).
5. Reversão de código (promover o deployment anterior) só com regressão de código reproduzida, nunca por falta de
   homologação externa.

## 7. Evidência (pasta `evidence/<AAAA-MM-DD>-piloto-p15-8/`)

- saídas do monitor (`--out`): véspera, T0 + 15 min, e uma por dia da P15.9;
- T0, autor e motivo; ids das ações da plataforma (sem nome de paciente, carteirinha ou CPF);
- checklist do §4 marcado;
- nenhum print com dado de paciente.

**P15.8 vira PASS** com: autorização registrada (§8), as pré-condições 1–5 e 8–11 verdes, ativação feita pelo
console, §4 e §5 conferidos em T0 + 15 min e monitor com saída 0.

## 8. Registro de autorização (preencher no dia)

| Campo | Valor |
| --- | --- |
| Autorização do fundador (data e texto) | — |
| Clínica piloto | — |
| T0 (UTC) | — |
| Executado por | — |
| Monitor véspera / T0 + 15 min | — |
| Reversão (se houver) | — |
