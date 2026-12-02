# P15.8: ativação controlada do piloto TISS (procedimento; NÃO executado)

**Estado (01/12/2026, tarde):** preparado e **não executado**.

- **P15.8 TECHNICAL CONTROL: PASS** quando o interruptor do console estiver publicado e conferido (§0).
- **P15.8 MASTER PLAN: PARTIAL**, aguardando a ativação real nos termos do critério ("ativação controlada por flag numa
  clínica piloto"). Nem a publicação técnica nem a do interruptor contam como ativação.
- **Clínica piloto: o fundador escolhe e conversa pessoalmente com ela** (decisão de 01/12). O agente não escolhe por
  inferência: nem entre as clínicas que hoje passam no portão comercial, nem uma clínica só por aparecer em outros
  relatórios. Nenhuma clínica é ligada, nenhum plano, assinatura ou cobrança é alterado para a piloto passar.

**Quem executa:** o fundador ou um super admin autorizado por ele, com AAL2 e TOTP. O agente só faz as leituras (§2,
§4, §5 e §7) e registra a evidência. Nenhum passo grava no banco fora do console auditado.

## 1. Pré-condições (todas verdes antes do primeiro clique)

| # | Condição | Como conferir | Estado em 01/12 |
| --- | --- | --- | --- |
| 1 | Clínica piloto **escolhida pelo fundador**, com participação voluntária combinada por ele com a clínica | registro da decisão no §8, **fora deste repositório público** (nome e id ficam na evidência privada; aqui só a data e a referência) | **pendente: aguardando o aceite do único cliente real** (as outras clínicas que passam no portão são de teste do fundador e não servem como piloto real). Checklist em `piloto-cliente-real.md` |
| 2 | Assinatura paga e ativa num plano que **inclui Convênios** | `public.qoro_premium_denial_for(<clínica>, 'health_insurance')` = nulo (monitor com `--clinic`, campo `pilot.premiumDenial`) | a escolhida precisa passar **sem atalho**: o banco recusa o módulo sem isso (gatilho `hi_aa_premium_settings`). Se não passar, a ativação não acontece; **não** se altera plano, assinatura ou cobrança para isso. Situação da clínica piloto no portão: registro privado |
| 3 | Disponibilidade comercial `convenios.available` com caminho auditado | `/admin/config` › Operação › Disponibilidade comercial (AAL2, TOTP não reutilizável, motivo, `super_admin_actions` com estado anterior e posterior) | **PR #80 mesclado e publicado** (§0). Estado inicial: desligada (linha ausente). **Nunca gravar a flag direto no banco**. **Ligada pelo fundador em 02/12 04:20:39Z** pelo console (TOTP sem reuso, motivo, antes `false` → depois `true`; `verificacao-ativacao-20261202.md`). Nenhuma clínica ligada |
| 4 | Perfil profissional TISS (conselho, número, UF) e permissões pela matriz I.2 | Convênios › Configuração da clínica piloto | a fazer no dia, pela clínica |
| 5 | Aviso de coleta do CPF publicado **e** Política corrigida | `s6a-documento-usuario.md` §4.1; landing_page #8 | aviso **publicado** (#82, Production `37fa6dbf` desde 01/12 16:04Z); Política corrigida **publicada** (landing `1fc8d560`, 01/12 18:04Z). Aviso às clínicas pela seção 12: textos prontos, entrega pelo fundador (comunicado no console e e-mail). **CPF de usuário real só a partir da entrega dos dois canais + 15 dias** (entrega em 01/12 → 16/12, no mesmo horário); até lá o perfil de segurança (item 9) fica desligado (`rodada-20261201-noite-politica-b6.md` §3) |
| 6 | S6-A | unicidade por clínica na Production (0173); a pergunta 4 à ANS segue aberta | vigente: **uma clínica só**, sem declarar conformidade |
| 7 | S9 | E1 e E4 aprovadas internamente; E5 condicional | vigente: limites de expansão; a ativação não libera as condições |
| 8 | Contenção do intercâmbio externo | `PRODUCTION_HOMOLOGATIONS` vazio no código publicado; 0 credenciais de webservice (monitor) | ok: envio **só manual**, feito pela própria clínica no portal da operadora |
| 9 | Perfil de segurança TISS (`TISS_SECURITY_PROFILE_ENFORCE` e as outras `TISS_SECURITY_PROFILE_*`) | variável da Vercel | desligado. Ligar exige variável **e novo deployment** (a Vercel aplica a variável só em deploy novo), ou seja, outra promoção com autorização própria, depois do item 5 |
| 10 | Monitor verde na véspera e no dia | §2 | saída 0 em 01/12 10:24Z (modo antes da ativação) |
| 11 | Reversão ensaiada | §6 (desligar é sempre permitido e preserva os registros) | provada no sintético (`platform-db` 11/11, inclusive reversão depois de falha; `module-switch-db`) |
| 12 | Usuários autorizados da piloto | lista de quem opera Convênios, com o papel da matriz I.2 (owner, gestor, recepção, financeiro, profissional) | a combinar com a clínica |
| 13 | Operadora em modo de envio **manual** e dados de ensaio | operadora cadastrada sem credencial; primeira rodada com paciente e guia de ensaio marcados como teste pela clínica, sem envio | a fazer no dia. **Faturamento real e envio de guia exigem autorização própria.** Direção do fundador (01/12, noite): o piloto deve usar atendimentos reais e a clínica envia as guias no portal da operadora; cada guia vai por um caminho só (Qoro ou processo antigo), para não duplicar cobrança. A ativação continua dependendo do aceite e do GO de ativação |
| 14 | Observabilidade | monitor (§2), logs da Vercel, health profundo, Sentry (`scripts/ops/sentry-production-read.ts`, token pessoal só de leitura) | prontos; Sentry lido em 01/12 com 0 erro de Production desde o release |

## 0. Publicação do interruptor (01/12/2026)

Ver `publicacao-pr80-20261201.md`: merge, candidato, gates, promoção e pós-voo. Estado inicial conferido na Production
depois da publicação: `convenios.available` ausente (= desligada), 0 clínicas com o módulo, 0 ações da plataforma
sobre Convênios. Nenhuma mudança de estado foi feita na Production para testar o botão; a mudança efetiva está provada
no banco descartável (`health-insurance-platform-db.ts`, provas 8–11) e nos testes da action e do serviço.

**Cada mudança pede um código novo do autenticador.** O mesmo código de 6 dígitos não serve para a disponibilidade
e, logo depois, para a clínica: o serviço recusa o reuso ("Este código do autenticador já foi usado"). Espere o
próximo código (até 30 s) entre um passo e outro.

### Ordem do dia da ativação (os 11 passos)

| # | Passo | Onde |
| --- | --- | --- |
| 1 | Pré-voo: monitor com saída 0 na véspera e no dia | §2 |
| 2 | Identificação da clínica aprovada pelo fundador | §8 e evidência privada |
| 3 | Confirmação do escopo: uma clínica, envio manual, sem faturamento real | §1 itens 1, 8 e 13 |
| 4 | TOTP: código novo a cada mudança | este §0 |
| 5 | Justificativa: o motivo com a referência da autorização | §3 |
| 6 | Ativação: disponibilidade e, depois, a clínica | §3 |
| 7 | Auditoria: `super_admin_actions` e trilha da clínica | §4 |
| 8 | Verificação de acesso na piloto e fora dela | §4 |
| 9 | Contenção das integrações externas | §5 |
| 10 | Reversão, se preciso | §6 |
| 11 | Início do monitoramento: T0 abre a P15.9 | `monitoramento-p15-9.md` |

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
- **Trilha:** `super_admin_actions` com `health_insurance.availability.enable` e `health_insurance.module.enable`,
  cada uma com autor, motivo, `before`/`after`/`changed` e `step_up_ref` (referência do código, nunca o código), e a
  trilha da piloto com `health_insurance.module.enabled_by_platform`. O monitor conta isso em `periodo.trilha_*`.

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
| Participação voluntária combinada com a clínica (data, forma; sem dado pessoal aqui) | — |
| Clínica piloto | — (só a referência da evidência privada: o repositório é público) |
| T0 (UTC) | — |
| Executado por | — |
| Monitor véspera / T0 + 15 min | — |
| Reversão (se houver) | — |
