# Verificação da ativação de Convênios em Production, 02/12/2026

Ordem: "GO MESTRE — VERIFICAÇÃO DA ATIVAÇÃO DE CONVÊNIOS EM PRODUCTION", depois do aviso do fundador "já liguei a
funcionalidade de Convênios". Inspeção só de leitura (`BEGIN READ ONLY`, sem SET; GET na Vercel e no Sentry). Nenhuma
escrita na Production, nenhuma desativação, nenhum TOTP. Evidência: `evidence/local-2026-12-02/verificacao-ativacao/`.

## 1. O que ficou ativo: **cenário A** (só a disponibilidade global)

| Item | Estado (04:31–04:43Z) |
| --- | --- |
| `convenios.available` | **`true`** desde **02/12 04:20:39Z** |
| Clínicas com o módulo | **0** (`hi_clinic_settings` sem linha) |
| Perfis TISS e documentos de usuário | 0 e 0 |
| As 46 tabelas `hi_*` | todas vazias: 0 guias, lotes, autorizações, protocolos, glosas, recursos, demonstrativos, arquivos, pagamentos de operadora |
| Envios pelo conector e credenciais de webservice | 0 e 0 |
| Mudanças no banco depois das 04:20:39Z (`public` e `billing_gateway`) | só `cron_heartbeats` (4), `platform_settings` (1, a flag) e `super_admin_actions` (1, a ação) |

O que a disponibilidade faz no código publicado (`src/contexts/health-insurance/platform.ts`): permite que o super
admin ligue o módulo **clínica a clínica**. Ela só é lida no console do super admin e no serviço que liga o módulo;
nenhuma tela ou API das clínicas a consulta. Sem o módulo da clínica, a classe A segue recusada no serviço e no banco
(0164). **Não há exposição.**

## 2. Auditoria da ativação

| Verificação | Resultado |
| --- | --- |
| Controle usado | `/admin/config` › Disponibilidade comercial → `health_insurance.availability.enable` em `super_admin_actions` |
| Autor | o super admin do fundador (conferido contra a conta configurada, sem expor o e-mail) |
| Quando | 02/12/2026 04:20:39.061Z |
| Estado anterior → posterior | `false` → `true` (`changed: true`) |
| Motivo | registrado (19 caracteres) |
| TOTP | referência do step-up presente; **reuso: 0** (o código não serviu a outra ação) |
| Gravação direta no banco | não: a flag tem o mesmo autor e o mesmo instante da ação (mesma transação) |
| Antes da ativação | 04:19:22Z, leitura auditada do estado do módulo de uma clínica (`health_insurance.module.state_read`) |

**ACTIVATION AUDIT: PASS. AUTHORIZATION AND TOTP: PASS.**

## 3. Clínicas e portão comercial (agregado; nomes e ids fora do repositório)

| Item | Número |
| --- | --- |
| Clínicas | 6: 3 `active`, 1 `trial`, 1 `suspended_readonly`, 1 `cancelled`; 5 com usuário ativo |
| Passam no portão de Convênios (`qoro_premium_denial_for` nulo) | 3 (as ativas) |
| Recusadas pelo portão | 3: `clinic_suspended` (1), `subscription_cancelled` (1), `trial_expired` (1) |
| Com o módulo ligado | 0 |

A situação comercial da clínica piloto (se passa no portão e por quê) fica no registro privado, fora deste
repositório público. Nada foi alterado em plano, assinatura ou cobrança.

## 4. Production

| Item | Estado |
| --- | --- |
| Deployment | `dpl_ExNTyrWWwxP5CDFvF3ebZ81yCbT6`, `f9fc689c` (merge do #76, recibos do AbacatePay; contém #82 e #84) |
| Promoção | alias atualizado em **02/12 04:02:50Z**, pela frente do AbacatePay (registro no #88), não por esta frente. Ligar a flag não exigiu deploy |
| Ledger | 176 (até 0175), compatível com o deployment |
| Variáveis | nenhuma `TISS_*` na Production; `AUDIT_ANCHOR_SEAL_ENABLED` e `AUDIT_SEAL_COPY_TO` (de 29/11) sem GO da S5: o cron `audit-anchor-seal` segue `skipped` |
| Logs do deployment desde 04:02:50Z | 50 linhas, 0 respostas 5xx, 0 erros, 0 avisos |
| Monitor do piloto (04:38Z) | saída 2 por um único alerta esperado: `available_without_go` (disponibilidade ligada sem piloto registrado). RLS em todas as tabelas públicas, trilhas íntegras, 0 lock, outbox sem falha, nenhum cron com erro |
| Sentry (01/12 18:00Z a 02/12 04:45Z) | 1 issue de Production, **QORO-3Q** (2 eventos às 22:25:49Z de 01/12, release `37fa6dbf`, 0 usuários): cabeçalho de estado do roteador do Next.js malformado em `/equipe` e `/configuracoes`. Anterior à promoção e à ativação, sem relação com Convênios. Fica em observação |
| Comercial | 0 eventos de webhook do AbacatePay em 48 h (o fluxo de recibos ainda não rodou na Production); 0 falhas no outbox; assinaturas e clínicas sem mudança depois da ativação |

**S5 PRODUCTION: DISABLED. COMMERCIAL REGRESSION: PASS** para o que é observável; os recibos do #76 ainda não foram
exercidos por tráfego real.

## 5. P15.8 e P15.9

Critério original da P15.8: "prontidão de release + aprovação humana + ativação controlada por flag numa clínica
piloto", saída "aprovação registrada". A disponibilidade global é a primeira das duas chaves; **nenhuma clínica piloto
foi ligada.**

**P15.8: PARTIAL.** Falta, nesta ordem: aceite do cliente; a clínica piloto passar no portão comercial sem atalho
(item 2 da P15.8); GO de ativação; o fundador liga o módulo da clínica no console, com TOTP novo; registro da decisão fora do
repositório público.

**P15.9: NOT STARTED.** O relógio de 7 dias começa no T0 da ativação da clínica piloto, não na disponibilidade global.
Até lá, o alerta `available_without_go` do monitor é esperado. Depois do T0, o monitor roda com `--clinic` e o alerta
some.

## 6. CPF de usuário TISS

A ativação **não** permitiu coleta antecipada: o CPF de usuário só é pedido em Convênios › Configuração (aparece só em
clínica com o módulo, hoje nenhuma) e em `/admin/documento`, pelo suporte. Contagem: 0 documentos. O perfil de
segurança TISS segue desligado (nenhuma `TISS_*`). **TISS CPF COLLECTION: NOT ELIGIBLE** até a entrega do aviso pelos
dois canais + 15 dias.

## 7. Privacidade

| Item | Estado |
| --- | --- |
| Política | publicada em 01/12 18:04Z (sem mudança) |
| Comunicado no app | **não publicado** (nenhum comunicado no banco) |
| E-mail | **não enviado** por esta frente; nenhuma prova de envio |
| Prazo de 15 dias | **NOT STARTED** |

O texto do comunicado e do e-mail foi ajustado (`rodada-20261201-noite-politica-b6.md` §3): com a disponibilidade
ligada, "ainda não está disponível" deixou de ser exato. A redação nova diz "em fase piloto e liberado clínica a
clínica".

## 8. Outros

- **PR #87:** mesclado em 02/12 04:22:43Z (`7dbf69dd`), com CI verde. Não era só documento: levou também os textos do
  catálogo de retenção e um teste. Não muda schema e não teve deploy próprio.
- **Resend DEV:** **BLOCKED — NEW RESTRICTED SEND-ONLY KEY REQUIRED.** A chave do `.env.local` segue recusada (04:42Z),
  e nenhuma chave existente tem valor recuperável.
- **Sentry:** a leitura funciona. O alerta "Novo erro em produção → e-mail" segue com `environment: null` (filtro pelo
  painel). Achado local corrigido: o wrapper de variáveis desta sessão lia o token com um caractere a menos, e a primeira
  leitura falhou com saída 3; corrigido no wrapper (fora do repositório) e a leitura refeita.
