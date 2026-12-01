# Pós-release do TISS: estabilização da Production (01/12/2026)

**Origem:** "GO mestre: encerramento do release técnico e estabilização da Production", do fundador, 01/12/2026. Ele
autoriza leituras só de leitura na Production, testes sintéticos, preparação do piloto e do monitoramento, e merge
documental. **Não autoriza** migration nova, promoção nova, ativação operacional do TISS, S5 em Production nem contato
externo.

**Evidência:** `evidence/local-2026-12-01/pos-release/README.md`. Tudo o que foi lido na Production foi lido em
transação `READ ONLY` ou por GET sem sessão. Nenhuma escrita.

## 1. Período observado (só o que foi de fato lido)

| Janela (UTC, 01/12) | Fonte | Resultado |
| --- | --- | --- |
| 09:55–10:04 | health profundo + `/login`, a cada minuto (release) | 10/10 `ok` |
| 10:11–10:14 | alias e deployments da Vercel; `main`; banco | domínio no `dpl_HQbJ9nA3` (`48a38a94`) desde 09:51:23Z; nenhum build de Production novo; `main` = `48a38a94`; ledger 175 |
| 09:51–10:14 | logs da Vercel do deployment (filtros no servidor) | **0** linhas 5xx, de erro, de aviso ou fatais |
| 10:13 | banco (só leitura) | ver §2 |
| 10:18 | 27 rotas de Convênios e da S5 sem sessão | todas barradas (§3) |
| 10:24 | `scripts/ops/tiss-pilot-monitor.ts`, modo antes da ativação | saída 0 (§4) |
| 10:42 | merge do #78 (`cabb7f52`) | só um build em estágio sem domínio; o domínio continua no `dpl_HQbJ9nA3` |
| 10:43–10:44 | 2ª rodada: banco, rotas, monitor, Vercel, S5, comercial | iguais à 1ª; 6 crons com sucesso no build novo; logs de 09:51 a 10:44Z com 0 linhas 5xx, de erro, fatais ou de aviso |

**Limite honesto:** na janela houve pouco tráfego real. Foram 0 gravações na trilha e 0 tentativas de login desde a
promoção, porque às 07h de Brasília as clínicas não estão operando. "Sem 5xx" quer dizer que nada falhou no que
rodou: os crons e as sondas. **Não** prova a jornada de uma clínica real. Os 7 dias da P15.9 **não** começam aqui (§6).

## 2. Banco da Production (10:13Z, só leitura)

- Ledger **175**: a última é a 0174, com os 6 hashes iguais aos arquivos (pós-voo 17/17 do release). PG 17.6.
- 14 sessões, 0 longas, 0 paradas em transação, 0 esperando lock, 0 locks consultivos, 0 índices inválidos.
- **RLS:** 166/166 tabelas de `public`. A RLS é forçada em 165. A exceção é `_schema_version`, que tem RLS sem
  política: nenhum papel da aplicação a lê.
- Forçada nas tabelas novas e nas trilhas:
  - `user_identity_documents`, `auth_password_history`, `hi_historical_coverages`;
  - `audit_events`, `super_admin_actions`.
- `authenticated` na trilha da clínica: só `SELECT` e `INSERT`. Nenhum privilégio em `super_admin_actions`,
  `user_identity_documents` e `auth_password_history`. `qoro_runtime` sem BYPASSRLS.
- Gatilhos ativos: trilhas (2 + 2), `user_identity_documents` (1), `hi_gloss_appeals` (1) e
  `hi_professional_profiles` (2).
- **Verificador único:** as duas trilhas íntegras, no mesmo código do health profundo (`appendOnlyHealth`).
- **Financeiro:**
  - 6 assinaturas (1 trial, 3 active, 1 past_due, 1 cancelled), 18 invoices, 59 lançamentos, 9 perfis;
  - **0** assinaturas ou invoices alteradas e 0 invoices criadas desde a promoção.
- **Outbox:** 0 pendentes há mais de 5 min, 0 falhas desde a promoção.
- **Crons:** 21 com heartbeat, todos `success`. Rodaram no build novo:
  - `financial-reconcile`, `payments-deposit`, `payments-account-closure`, `signup-sessions-cleanup` e `outbox`, mais
    `whatsapp-messaging-health` às 10:30;
  - nenhum com erro e nenhum duplicado (um heartbeat por job).
- **Marco Civil:** `login_attempts` mais antigo em 10/08/2026, 230 registros. O cron de 05:00:24 UTC não removeu nada.
  O próximo corte natural é o de 01/01/2027.

## 3. TISS inerte: verificação por cenário

Classificação: **TISS OPERATIONAL ACCESS: DISABLED. REAL OPERATOR EXCHANGE: DISABLED. S5 PRODUCTION: DISABLED.**

Duas fontes:
- **Production (só leitura):** estado real.
- **Prova sintética:** harness de Postgres descartável, rodado pelo CI oficial da `main` `48a38a94`, que é o SHA da
  Production (run 46566775159, Test + coverage gate com 45 harnesses de banco), ou pelo workflow sintético de
  Convênios.

| # | Cenário | Production (estado real) | Prova sintética (o que acontece se tentar) |
| --- | --- | --- | --- |
| 1 | Clínica em trial | `platform_settings` vazio (`convenios.available` ausente = desligado); 0 linhas em `hi_clinic_settings` | `health-insurance-premium-gate-db`: trial do 1º e do 14º dia e trial vencido não ligam o módulo nem pelo operador; marcar convênio, carteirinha, guia e lote recusados no serviço e no banco |
| 2 | Clínica sem assinatura | idem | `premium-gate-db`: sem assinatura, pagamento pendente, cancelada e vencida negadas |
| 3 | Assinatura ativa sem módulo | 3 clínicas passam no portão comercial hoje e nenhuma tem o módulo ligado | `module-switch-db` e `module-switch-triggers-db`: montar lote, enviar lote, emitir guia e ajustar Consulta recusados no serviço (`ConveniosModuleDisabledError`) e no banco (gatilhos `hi_ab_module_*`, 55000) |
| 4 | Usuário sem perfil TISS | 0 perfis TISS e 0 documentos de usuário | `user-identity-documents-db` (prova 7): com o perfil de segurança ligado, quem não tem documento não opera; desligado, nenhum efeito |
| 5 | Perfil sem permissão operacional | permissões granulares só pela matriz I.2 (0162) | `permission-matrix-db` (12 provas): cada papel recebe exatamente a matriz; a negativa vence |
| 6 | Acesso direto por URL | 16 páginas e 6 rotas de arquivo de Convênios sem sessão → `307 /login` (10:18Z) | com sessão e módulo desligado, a tela mostra o estado "módulo desligado" (`convenios-p113-interruptor-preview.spec.ts`, Preview; ver §5) |
| 7 | Acesso direto à API | não há API pública de Convênios; `/api/cron/audit-anchor-seal` e `/api/health/tiss-xsd` → 401 sem segredo | as Server Actions chamam os mesmos serviços provados nos itens 1–3 (a recusa está no serviço e no banco, não na tela) |
| 8 | Operação financeira | 0 guias, 0 pagamentos de operadora, 0 repasses; contagens financeiras iguais às de antes do release | `premium-gate-db` e `module-switch-db`; `copay-charge-db` e `payout-db` no CI |
| 9 | Envio de lote | 0 lotes; 0 credenciais de webservice; **`PRODUCTION_HOMOLOGATIONS` vazio no código publicado** | `batch-connector-db` (workflow sintético): sem homologação ou sem credencial ativa, recusado antes da rede e sem evento publicado |
| 10 | Ativação sem GO | `convenios.available` ausente; **o build publicado não tem caminho no console para ligá-lo** (§7) | `platform-db`: ligar exige a disponibilidade comercial e a assinatura (serviço e banco); clínica em avaliação recusada, nada muda, nenhuma trilha |

Nenhuma rota permitiu operação sem direito comercial e módulo. **Nenhum defeito de segurança encontrado.**

**S5:**
- **S5 SCHEMA: DEPLOYED.** 0171/0172 aplicadas; verificador íntegro; bucket privado `audit-seals`, criado em 29/11 e
  com 0 objetos.
- **S5 PRODUCTION OPERATION: DISABLED.**
  - Só existe `AUDIT_ANCHOR_SEAL_ENABLED`, sensível, de 29/11. **Não existe `AUDIT_ANCHOR_SEAL_PRODUCTION_GO`**, nem
    nenhuma `TISS_*` (104 variáveis listadas por nome).
  - A primeira execução do cron `audit-anchor-seal` no build novo é em 02/12 às 03:30 UTC. Sem o GO, ela deve gravar
    só `awaiting_production_go`, sem carimbo, Storage ou e-mail. Conferir na próxima leitura.

## 4. Monitor do piloto (preparado e executado no estado inerte)

`scripts/ops/tiss-pilot-monitor.ts` é só leitura. As regras ficam em `tiss-pilot-monitor-rules.ts`, com 15 testes.
Execução de 10:24Z na Production: saída **0** (ledger 175, trilhas `ok`, 0 clínicas ligadas, 0 envio pelo conector, 0
credenciais, 0 divergências, outbox limpo, nenhum cron com erro). Uso na P15.8 e na P15.9: `monitoramento-p15-9.md`.

## 5. UI autenticada

**AUTHENTICATED PRODUCTION UI: HUMAN ACCEPTANCE PENDING.**
- Na Production não há conta de teste e nenhuma foi criada. Também não foi usada sessão de outra pessoa nem pedida
  senha.
- O que já está provado sem dado real:
  - smoke da superfície pública e das rotas privadas (§3, item 6);
  - E2E público do CI no `48a38a94` (48/48);
  - os specs autenticados de Convênios no Preview do DEV (contas sintéticas `e2e-hi-*`), rodados no #55 até 25/11
    (run 45564433134, `e020d0cf`): P7.5, estados da guia e P8.4.
- Esses specs **não** rodaram no SHA da Production. Isso exige um Preview do `48a38a94`, a fixture do DEV e o relé
  local. A pendência está registrada como próxima prova do piloto interno (`piloto-interno-sintetico.md` §3).

**Checklist humano (fundador, com a própria conta, só olhando; não ligar nada nem mudar plano ou assinatura):**

| # | Tela | Resultado esperado |
| --- | --- | --- |
| 1 | `/login` → entrar | MFA quando configurado; cai no dashboard da clínica; sem erro na tela |
| 2 | Dashboard | números carregam; sem aviso de erro; sem tela em branco ao recarregar (hidratação) |
| 3 | Configurações › Assinatura | plano e situação iguais aos de ontem; nenhuma cobrança nova; histórico de faturas igual |
| 4 | Menu lateral | **não há** entrada de Convênios: o módulo não está no menu deste build (`components/painel/modules.ts`) |
| 5 | Abrir `/convenios` pela barra de endereço | aviso "Convênios não está habilitado nesta clínica". Em trial ou sem plano, aparece também "Convênios faz parte das assinaturas ativas". Painel com contagens zeradas. **Nunca** "ainda não está instalado neste ambiente", que indicaria problema de schema. Não criar nada |
| 6 | `/admin` (se super admin) › clínica › Convênios | "indisponível comercialmente na plataforma (`convenios.available` desligado)"; botão de ligar bloqueado |
| 7 | Agenda, pacientes e financeiro (só abrir) | como antes do release |
| 8 | Sair | volta ao `/login`; abrir `/dashboard` de novo pede login |

Com os 8 itens conferidos e anotados com data e hora: **AUTHENTICATED PRODUCTION UI: VERIFIED (aceite humano)**.

## 6. P15.8 e P15.9

- **P15.8: PARTIAL.** Aguarda a ativação real, nos termos do critério. O procedimento exato está em
  `ativacao-piloto-p15-8.md`. Não foi executado.
- **P15.9: PARTIAL até 7 dias verificados.** Os 7 dias começam na ativação da P15.8, não no deploy de 01/12. Método
  em `monitoramento-p15-9.md`.

## 7. Bloqueio técnico encontrado: não há como ligar `convenios.available` pelo console

- `isConveniosAvailableOnPlatform()` só libera com `platform_settings['convenios.available'] = true`.
- A ação de flags do console (`admin/actions/platform-settings.ts`) só aceita `proactive_jobs.enabled` e
  `ai_agent.mode`.
- A inclusão da chave ficou combinada com o #57 (`handoff-ui.md`), que segue em draft desde 16/11.

**Efeito:** hoje nenhuma clínica pode ser ligada pelo caminho auditado. Isso é bom para a inércia, mas impede a P15.8.

**Não fazer:** gravar a flag direto no banco. Isso contornaria a trilha da plataforma e o TOTP.

**Correção (implementada em 01/12, PR #80: interruptor de disponibilidade no console):**
- **onde:** `/admin/config` › Operação › Disponibilidade comercial;
- **como:** ação própria com AAL2, TOTP a cada mudança, motivo e `super_admin_actions`, gravando só quando muda. A ação
  genérica de flags continua recusando a chave. Desligar a disponibilidade não desliga clínica nenhuma;
- **provas:** 6 testes da ação, 6 do serviço, 3 do formulário e 1 da página, mais a prova 8 do harness
  `health-insurance-platform-db`.

**Não está na Production:** entra com a próxima promoção autorizada. Até lá, o caminho auditado para a disponibilidade
continua inexistente, e por isso a P15.8 não executa.

## 8. Comercial

**COMMERCIAL REGRESSION: PARTIAL.** Tudo o que dá para verificar sem escrita passou. Faltam o aceite humano autenticado
(§5) e o primeiro webhook real de assinatura processado no build novo.
- Assinaturas, invoices e lançamentos sem mudança; 0 alterados desde a promoção.
- Outbox limpo; `billing-dunning` (08:00) e `billing-reconcile` (09:00) com sucesso antes do release.
- Os crons financeiros de 15 min seguem com sucesso no build novo.
- `SIGNUP_ENABLED=false`, `ABACATEPAY_NEW_CHECKOUTS_ENABLED=false`, lista de checkout vazia.
- **Webhooks da assinatura (Asaas e AbacatePay):** o código é **idêntico** entre `613fa7e6` e `48a38a94`. Em
  pagamentos, o diff do release toca só o webhook de paciente, a interface de estorno do cliente Asaas e o
  `sandbox-guard` novo. Foram 9 eventos em 30 dias, o último em 30/11, e nenhum desde a promoção.
- **Webhook de paciente do Asaas (mudou no release):**
  - **o que entrou:** reconciliação de estorno feito direto no Asaas (R54), baixa logo depois do 200 e sincronização
    da coparticipação (no-op sem coparticipação);
  - **uso real na Production até hoje:** 0 cobranças de paciente e 0 eventos de webhook de paciente, desde sempre;
  - **prova:** testes do CI (`route.test.ts`, +175 linhas).
- Vira **PASS** com o checklist do §5 conferido e um webhook de assinatura processado depois de 09:51:23Z
  (`processed_webhooks`), lido pelo `prod-estabilidade-readonly.mjs`.

## 9. 0175 (AbacatePay): coordenação

Handoff publicado no PR #76 às 10:19:48Z. Ele leva:
- a baseline real (domínio, `main`, ledger 175);
- o aviso de que a descrição do #76 está desatualizada;
- a compatibilidade da guarda;
- o backup próprio da 0175 (a B2 não vale para ela);
- a promoção a partir de um commit que contenha `48a38a94`;
- a janela fora dos crons e o pós-voo sugerido.

A frente TISS não aplica DDL nem promove nada nesta rodada. A próxima migration TISS, se houver, é a 0176 ou
posterior, depois da 0175.

## 10. Higiene: Sentry e Resend

- **Sentry: PRODUCTION ERROR MONITORING: BLOCKED BY ACCESS** (no painel). As outras fontes estão ativas: logs da
  Vercel, health profundo, heartbeats e banco.
  - Acesso mínimo para leitura: token **pessoal** com `org:read`, `project:read` e `event:read`. Para criar o alerta
    da P12.6: `alerts:write`, `project:read` e `org:read` (`scripts/ops/sentry-convenios-alert.ts`).
    **Correção (01/12, tarde):** token de organização serve só para CI/source maps e não lê eventos; e o
    `SENTRY_AUTH_TOKEN` do `.env.local` não é token (`publicacao-pr80-20261201.md` §4.1).
  - O token entra só pela variável do processo, sem commit e sem log.
  - O DSN não é token e não será usado como token.
- **Resend do DEV:** rotação feita pelo fundador em 01/12 (12:51–12:59Z); conferência em
  `publicacao-pr80-20261201.md` §4.2 (chave nova funciona; revogação da antiga não verificável sem ambiguidade).
  Procedimento original, mantido como referência:
  1. Resend › API Keys: identificar a chave do DEV pelo **nome** e pelo **domínio**, nunca pela posição na lista. Se
     o nome não disser DEV sem ambiguidade, **parar**.
  2. Criar a chave nova com o mesmo escopo (envio, domínio de teste).
  3. Vercel › Preview/Development: trocar só o valor do ambiente de Preview/Development.
  4. Conferir com um envio de teste no Preview para um destinatário `resend.dev`.
  5. Só então revogar a chave antiga do DEV. A chave da Production não é tocada.
- **Segredo da Vercel:** o bypass de Preview foi rotacionado em 30/11; o antigo continua revogado. Nenhum valor foi
  lido nem impresso nesta rodada.
