# P15.8 e P15.9 — pacote de liberação do Convênios/TISS (28/11/2026)

**Estado em 01/12/2026:** **release técnico executado**: 0169–0174 aplicadas na Production e código integrado promovido, com o
TISS inerte (§0, registro de 01/12). **Ativação operacional para clientes: desligada.** Estado anterior, mantido como
histórico: preparado, **não executado**. TISS em Production = **NO-GO**. P15.8 só vira PASS com a autorização de
lançamento do fundador; P15.9 só depois da observação real em Production. Nada aqui usa dado sintético como se fosse
observação de Production.

## 0. Estado em 30/11/2026 (substitui a tabela de pré-condições de 28/11, mantida abaixo como histórico)

**Registro da execução — 01/12/2026, 09:47–10:05 UTC (GO mestre executivo do fundador, decisão de 30/11):**
- **Banco:**
  - Marco Civil ok antes de tudo (cron de 01/12 05:00 UTC rodou e não apagou nada dentro dos 186 dias);
  - pré-voo só de leitura limpo e guarda de composição ok;
  - `db:migrate:prod` da `main` `48a38a94` com `--expect-to 0174_hi_gloss_appeal_answer_date`,
    `TISS_PRODUCTION_DDL_GO=release-tiss-2026-12-01` e backup B2 (backup gerenciado de 30/11 ~09:13 UTC, confirmado
    pelo fundador);
  - transação única de **10,7 s**, sem espera por lock e sem retry;
  - **ledger 169 → 175**; pós-voo 17/17.
- **Domínio:** promoção manual de `dpl_2x5E9jGY` (`613fa7e6`) para **`dpl_HQbJ9nA3` (`48a38a94`)** às 09:51:23Z; smoke
  não destrutivo e travas comerciais conferidos.
- **Evidência:** `evidence/local-2026-12-01/release-tiss/README.md`.
- **P15.8 continua PARTIAL:** o critério original inclui a "ativação controlada por flag numa clínica piloto", que não
  foi autorizada. **P15.9 continua PARTIAL:** monitoramento de 7 dias depois da ativação, com dado real.

**Encerramento formal do release técnico (GO de estabilização do fundador, 01/12/2026):**

| Item | Registro |
| --- | --- |
| GO | "GO mestre executivo — liberação técnica em Production", decisão do fundador de 30/11/2026; GO da data efetiva `release-tiss-2026-12-01` |
| Código | `main` `48a38a94` (PR #77 sobre o #75); domínio `dpl_2x5E9jGYsyiiJ3CoCUqaXX31B4pZ` (`613fa7e6`) → `dpl_HQbJ9nA3VyD2JrKdQZjaj8aPimX8` (`48a38a94`) às 09:51:23Z, promoção manual, `autoAssignCustomDomains=false` |
| Banco | ledger **169 → 175**; 0169 `522a4b5b`, 0170 `f1f127fc`, 0171 `db0aaf0c`, 0172 `76ae66a4`, 0173 `e09eddcb`, 0174 `0a565853` (sha-256 dos arquivos = hash no ledger) |
| Execução | uma transação, 10.677 ms; 0 sessões esperando lock (34 amostras); `lock_timeout` 3 s, `statement_timeout` 1 min, `idle_in_transaction_session_timeout` 30 s, `transaction_timeout` 2 min; sem retry |
| Verificação | pré-voo limpo e 5/5; pós-voo **17/17** (hashes, objetos, RLS, privilégios, verificador único das duas trilhas, contagens financeiras e de identidade iguais, TISS sem dado) |
| Operação | smoke não destrutivo, travas comerciais, 10 min de monitoramento; Marco Civil conferido antes da DDL (cron de 05:00:24 UTC, 0 removidos, lote 10/08–30/08 inteiro) |
| TISS | inerte: `convenios.available` ausente, 0 módulos por clínica, 0 perfis, 0 guias; nenhuma `TISS_*`; S5 sem `AUDIT_ANCHOR_SEAL_PRODUCTION_GO` |
| Reversão | código: promover de volta o `dpl_2x5E9jGY…` (convive com o schema 0174, conferido); DDL: nenhuma reversão destrutiva sem outro GO |
| **BACKUP DECISION** | **B2 — ACCEPTED FOR 0169–0174** (só esta sequência; não vale para a 0175 nem para migration futura) |
| **MANAGED BACKUP CONFIRMATION** | **VERIFIED pelo fundador no painel da Supabase** (backup físico COMPLETED de 30/11 ~09:13 UTC, informado pelo fundador antes da DDL). O agente não conseguiu ler pela API (401) |
| **PHYSICAL RESTORE** | **NOT VERIFIED** (nenhuma restauração foi feita) |
| **STORAGE INDEPENDENT BACKUP** | **NOT VERIFIED** |
| Resultado | **TISS TECHNICAL RELEASE: PASS.** Ativação operacional para clientes: **desligada** |
| Pendências | P15.8 e P15.9 (ativação do piloto, não autorizada); B5 externo; B6 jurídico; aviso de coleta do CPF; Sentry (sem token); rotação do Resend do DEV |

Reconfirmado só com leitura às 10:11–10:14Z: o domínio continua no `dpl_HQbJ9nA3` desde 09:51:23Z, nenhum build de
Production novo, `main` em `48a38a94`, ledger 175, RLS em 166/166 tabelas, 0 locks em espera, e 0 linhas 5xx, de erro
ou de aviso nos logs da Vercel desde a promoção.

**Publicação do interruptor (01/12, tarde; GO do PR #80):** `publicacao-pr80-20261201.md`. Production em
`d3801139` (`dpl_AVow…`, 13:49:10Z), sem migration; interruptor publicado e **desligado**; nenhuma clínica ligada. A
clínica piloto é escolhida pelo fundador; a ativação segue não autorizada.

**Pós-release (01/12, manhã; GO de estabilização):**
- estabilidade de 09:51 a 10:44Z sem erro e TISS inerte em 10 cenários: `pos-release-estabilizacao-20261201.md`;
- procedimento exato da ativação do piloto: `ativacao-piloto-p15-8.md`. **Não executado**; exige o interruptor de
  disponibilidade publicado, uma clínica interna com assinatura que inclua Convênios e o aviso de CPF;
- método dos 7 dias, a partir da ativação: `monitoramento-p15-9.md`, com o monitor `scripts/ops/tiss-pilot-monitor.ts`;
- piloto interno sintético: `piloto-interno-sintetico.md`.

**Atualização da noite de 30/11 (GO mestre de conclusão):**
- a cadeia do release passa a ser **0169–0174**:
  - **0173**: S6-A, documento do usuário (`s6a-documento-usuario.md`);
  - **0174**: data da resposta ao recurso de glosa no calendário da clínica, como segunda camada (a primeira é o app,
    em `answerAppealInTx`).
- Comando: `--expect-to 0174_hi_gloss_appeal_answer_date`. O GO do dia (`TISS_PRODUCTION_DDL_GO`) já cobre da 0169 em
  diante, sem mudança no código da trava.
- Leitura só de leitura em 30/11, 20:57–20:59 UTC (`evidence/local-2026-11-30/s6a-glosa-noite/`):
  - Production em PG 17.6 e ledger 169;
  - 0 perfis TISS, 0 grupos de conselho repetido, 0 recursos de glosa, 0 guias;
  - nenhuma linha de módulo por clínica e `convenios.available` ausente (= desligado);
  - DEV: 29 perfis TISS e 0 repetidos; 9 recursos respondidos, nenhum com data futura nem anterior ao envio.
- O ensaio de lock (`migrate-session-limits-db.ts`) foi ajustado para 0169–0174: ledger final 175, e a 0173/0174
  também ficam ausentes depois do lock negado.
- **DEV em 0174 (30/11 21:43Z):** pré-voo 5/5, backup proporcional 5/5, ensaio a seco (pendentes exatamente 0173 e 0174),
  173 → 175 em 7,3 s sem espera por lock. Pós-voo: hashes, objetos, RLS forçada sem política, papéis de aplicação
  sem acesso, contagens iguais, CPF em claro recusado e resposta no futuro recusada (`dev-0173-0174/`).
- **Backup:** **B2 aprovada pelo fundador em 30/11/2026** (`pacote-decisoes-externas-20261130.md` §7.1): restauração física
  não verificada, risco aceito só para 0169–0174. Modo do migrador: `PROD_MIGRATION_BACKUP_MODE=managed-b2-0169-0174`.
  Etapas A–D no §8 do mesmo pacote.
- **Domínio mudou às 18:12Z (frente comercial):** `app.qoro.dev` está em `dpl_2x5E9jGY…` (`613fa7e6` = `dc094dcf`
  + 3 commits de UI comercial), **sem código TISS**. A reversão de código do release passa a ser promover de volta
  esse deployment (ou o que estiver no domínio no dia, lido pelo alias).

**Atualização da tarde de 30/11 (lido só com leitura às 14h UTC):**
- `main` `d475a3cd` (#73 comercial: a fixture do `plan-selection-form` tinha prazo fixo de 30/11 12:00Z);
- `app.qoro.dev` continua no `dpl_A26WSLDX…` (`dc094dcf`). O merge do #73 gerou só um build de Production em
  estágio (`dpl_95BrvjsQ`, sem domínio);
- Production em **PostgreSQL 17.6**, ledger em 169 (0168);
- trilha da clínica com 112 gravações em 14 dias (no máximo 8 por minuto), nenhuma transação aberta há mais de 30 s;
- variáveis da Production: nenhuma `TISS_*` e nenhuma `AUDIT_ANCHOR_SEAL_PRODUCTION_GO`. Existe
  `AUDIT_ANCHOR_SEAL_ENABLED` (sensível, criada em 29/11), que sozinha não liga o selo: a rota recusa na Production
  sem o GO (`awaiting_production_go`).

**Lido só com leitura (manhã de 30/11):**
- `main` `f41a4b10`, que é o merge do #55 com o #59;
- `app.qoro.dev` no `dpl_A26WSLDX…`, build Git da `main` `dc094dcf` (comercial), promovido em 29/11 21:33Z pela frente comercial;
- `autoAssignCustomDomains=false`;
- ledger da Production com 169 linhas (0000–0168, todas no journal da `main`);
- DEV com 173 (até a 0172);
- nenhuma variável `TISS_*` e nenhum `AUDIT_ANCHOR_SEAL_PRODUCTION_GO` na Production.

**Resíduos técnicos fechados no PR #72:**
- 22 specs de Production compatíveis com a 0171, com a trava `guardProtectedTrails`;
- S2 entre abas;
- vigência no fuso da clínica.

### 0.1 Sequência de DDL do release (só esta; nada antes dela está pendente na Production)

| Ordem | Migration | SHA-256 (manifesto) | Requer | O que faz | Lock relevante | Compatível com o código comercial atual |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `0169_hi_historical_coverages` | `522a4b5b…` | 0168 | tabela nova de coberturas históricas (P4.7), RLS e grants | só a tabela nova | sim (aditiva) |
| 2 | `0170_auth_password_history` | `f1f127fc…` | 0169 | histórico de senha da S4 (verificador scrypt), sem senha em claro | só a tabela nova | sim (aditiva; o perfil TISS continua desligado) |
| 3 | `0171_audit_trails_append_only` | `db0aaf0c…` | 0170 | trilha da clínica append-only: gatilhos `ENABLE ALWAYS` em `audit_events` (e partições) e `hi_account_events`, REVOKE de UPDATE/DELETE/TRUNCATE, selagem de partições | **SHARE ROW EXCLUSIVE em `audit_events` e partições durante o CREATE TRIGGER** (bloqueia INSERT enquanto dura) | sim: a anonimização LGPD é a única UPDATE e é aceita; nenhuma rotina de runtime apaga a trilha (varredura do #72) |
| 4 | `0172_super_admin_actions_append_only` | `76ae66a4…` | 0171 | trilha da plataforma append-only (#59, ADR-075) | `super_admin_actions` (baixa escrita) | sim: só o dono grava |
| 5 | `0173_user_identity_documents` | `e09eddcb…` | 0172 | S6-A: índice único do registro no conselho por clínica (aborta sem mexer em nada se houver repetido), tabela do CPF cifrado só do `service_role` | SHARE em `hi_professional_profiles` durante o índice (0 linhas na Production) | sim: o código degrada sem ela (aviso na tela, gravação recusada com mensagem) |
| 6 | `0174_hi_gloss_appeal_answer_date` | `0a565853…` | 0173 | função `hi_clinic_today` e gatilho da data da resposta ao recurso (não futura, não antes do envio) | SHARE ROW EXCLUSIVE em `hi_gloss_appeals` no CREATE TRIGGER (0 linhas na Production) | sim: nenhuma linha existente é tocada |

**No DEV (30/11 02:19 UTC):**
- pré-voo 6/6;
- backup proporcional 5/5;
- ensaio a seco;
- 171 → 173 em 7,5 s, sem espera por lock;
- pós-voo 20/20 (`evidence/local-2026-11-29/dev-0171-0172/`).

**Idempotência e falha parcial:** o migrador do Drizzle aplica as pendentes numa transação só. Se falhar, nada fica
pela metade (as 0169 e 0170 voltam junto com a 0171), e o `db:migrate:prod` grava o `MIGRATION_FAILED.md`, que
bloqueia novas execuções até a investigação.

### 0.1-b Segurança de lock da 0171 (PR #72, 30/11 à tarde)

O `db:migrate:prod` deixou de chamar a CLI `drizzle-kit migrate`, que abria uma conexão sem `lock_timeout` (o pooler
de sessão ignora parâmetros na URL). Agora roda o mesmo migrador do Drizzle numa conexão única
(`scripts/migrate-session-limits.ts`, `PRODUCTION_MIGRATION_LIMITS`), com os limites só nessa sessão, conferidos por
leitura e desfeitos com `RESET` no fim. Os limites não são globais, nem da role, nem do banco.

| Limite | Valor | Por quê (medido em 30/11) |
| --- | --- | --- |
| `lock_timeout` | **3 s** | Uma gravação da trilha que chegue enquanto o migrador espera o lock fica no máximo ~3 s na fila, bem abaixo do `lock_timeout` de 15 s do runtime (0071), então não falha. Nenhuma espera foi medida no DEV |
| `statement_timeout` | 60 s | 8× o lote inteiro medido no DEV (0169+0170 em 6,6 s; 0171+0172 em 7,5 s) |
| `idle_in_transaction_session_timeout` | 30 s | Se o processo do operador travar no meio, o servidor encerra a sessão e solta os locks |
| `transaction_timeout` | 120 s | Teto do lote inteiro (≈14 s medidos). Existe porque a Production é PG 17.6 |

**Critérios de interrupção (automáticos, sem nova tentativa):**
- 55P03 (lock negado em 3 s), 57014 (instrução acima de 60 s), 25P03/25P04 (sessão parada ou transação acima de
  120 s). A transação única é desfeita inteira.
- O `MIGRATION_FAILED.md` registra o código do Postgres e o ledger lido de volta (só leitura) depois da falha.
- Nova execução só por decisão humana, depois do pré-voo §0.3. Não há laço de retry no código, e um teste garante
  isso.
- O pooler de transação (6543) é recusado.

**Ensaio no cluster descartável (`scripts/security/migrate-session-limits-db.ts`, 7 provas, no CI):**

| # | Prova |
| --- | --- |
| 1 | Ponto de partida igual à Production: ledger 169, e o Drizzle veria exatamente 0169–0172 pendentes |
| 2 | **Contraprova:** sem `lock_timeout`, uma gravação da aplicação fica presa atrás do pedido de DDL até alguém cancelar à mão |
| 3 | **Lock negado com os limites da Production:** com uma transação longa aberta na trilha, o migrador desiste em ~3 s (55P03); a gravação enfileirada atrás dele espera no máximo esse tempo e passa; ledger em 169; 0169, 0170, 0171 e 0172 ausentes (falha parcial desfeita); a conexão volta sem limites nem nome |
| 4 | **Recuperação:** sem a transação longa, a mesma chamada aplica 0169–0172 numa transação, com ledger em 173 e os hashes do journal |
| 5 | **Pós-voo:** o verificador único `append-only-barrier.ts` confere a trilha da clínica e a da plataforma; a trilha volta a aceitar gravação sem espera |
| 6 | Nova execução não aplica nada |
| 7 | Trava das specs de Production (`guardProtectedTrails`) no banco com as barreiras instaladas: 10 formas de mutação são recusadas no cliente; sem a trava, o banco recusa TRUNCATE também em modo réplica |

### 0.1-c Riscos de recuperação específicos de 0169–0172 (a aceitação do release comercial não se estende a eles)

| Migration | Destrói dado? | Reversão de código | Reversão de DDL | Indisponibilidade possível | Mitigação |
| --- | --- | --- | --- | --- | --- |
| 0169 | não (tabela nova) | promover `dc094dcf` (convive) | não precisa | nenhuma (só a tabela nova) | transação única |
| 0170 | não (tabela nova; sem senha em claro) | idem | não precisa | nenhuma | idem |
| 0171 | **não apaga nada**, mas passa a **recusar** UPDATE, DELETE e TRUNCATE na trilha da clínica, inclusive do dono | idem (o código comercial não altera a trilha; anonimização LGPD aceita) | desligar gatilho exige outro GO (reabre a alteração da trilha) | ~3 s de fila nas gravações da trilha se houver transação longa (então o migrador desiste); com a trilha livre, o lock dura o resto do lote (≈7 s medidos no DEV), abaixo dos 15 s do runtime | §0.1-b e pré-voo §0.3 |
| 0172 | não | idem | idem | trilha da plataforma (baixa escrita) | idem |
| 0173 | não (índice novo e tabela nova; nenhuma linha alterada) | idem (o código antigo não lê a tabela) | `0173_user_identity_documents.rollback.sql`; apaga os CPFs registrados, por isso a preferida é a de código | índice em `hi_professional_profiles` (vazia na Production); se houver repetido, a migration aborta inteira com mensagem | pré-voo: 0 grupos repetidos |
| 0174 | não (gatilho só olha `answered_on` novo ou alterado) | idem | `0174_hi_gloss_appeal_answer_date.rollback.sql` | `hi_gloss_appeals` (vazia na Production) | nenhuma |

- **Recuperação:** nenhuma das quatro destrói dado. O pior caso é a falha no meio, e a transação única desfaz tudo.
- **Backup:** continua obrigatório e **restaurado** antes da DDL (§0.3, item 3). O motivo é a regra de qualquer DDL
  na Production, não um risco de perda próprio destas migrations.
- **Restaurar o backup depois da 0171:** perderia as gravações da trilha feitas depois do dump. Por isso a reversão
  preferida é de código, nunca de banco.

### 0.2 Comando e travas (preservadas; nenhuma aplicação implícita depois de deploy)

```
TISS_PRODUCTION_DDL_GO=release-tiss-<AAAA-MM-DD UTC do dia> \
  pnpm db:migrate:prod --expect-to 0174_hi_gloss_appeal_answer_date
```

Sem `--expect-to`, ou com pendente além do alvo, o migrador recusa antes do backup e de novo dentro do lock. Da
0169 em diante, também recusa sem o GO do dia (`scripts/prod-migration-target.ts`, 6 testes). Deploy nenhum roda
migration. Não há caminho por `service_role` que pule a trava.

### 0.3 Pré-voo obrigatório imediatamente antes (só leitura)

1. O ledger termina na 0168, e os hashes de 0000–0168 batem com o journal (`prod-ledger-readonly.mjs`).
2. **Lock da 0171:** nenhuma transação aberta há mais de 30 s e nenhuma sessão `idle in transaction` com lock em
   `audit_events` ou nas partições (`pg_stat_activity` + `pg_locks`). Havendo, adiar. Desde o PR #72, o migrador
   define `lock_timeout` 3 s e os demais limites da §0.1-b: uma transação longa faz o migrador **desistir sem aplicar
   nada**, em vez de enfileirar a trilha. O pré-voo continua, para não gastar uma tentativa. Janela recomendada: fora
   das 8h–9h de Brasília, que concentram as gravações medidas.
3. O backup cifrado da Production foi **restaurado e conferido** num banco descartável antes da DDL. Essa é a
   condição da frente comercial; o backup sozinho não basta.
4. As 22 specs `production-*` não rodam durante a janela.
5. **0173:** nenhum grupo de registro de conselho repetido na mesma clínica, pela mesma normalização da migration
   (`evidence/local-2026-11-30/s6a-glosa-noite/s6a-precheck-readonly.mjs`).
6. A máquina do operador está definida. O `pg_dump` cifrado do migrador é gravado onde ele roda, e o notebook está
   excluído para dump desde 15/11.

### 0.4 Pós-voo (só leitura)

- Ledger em **175**, com os 6 hashes iguais aos do manifesto (0169–0174).
- `user_identity_documents` com RLS forçada e sem política; gatilho `hi_gloss_appeals_answer_date_guard` presente.
- `/api/health?deep=1` com `audit_trails` ok nas duas barreiras (`APPEND_ONLY_BARRIERS`).
- DELETE do dono recusado por gatilho, feito numa transação revertida, como no harness.
- Partições seladas.
- Nenhuma variável `TISS_*` ligada.
- Módulo desligado em todas as clínicas.
- `convenios.available` desligado.

### 0.5 Reversão

- **Código:** promover de volta o deployment que estava no domínio antes da promoção (em 30/11 21:20Z,
  `dpl_2x5E9jGY…`, `613fa7e6`; antes, `dpl_A26WSLDX…`). O schema 0169–0174 é aditivo e convive com ele: o código
  comercial não apaga a trilha, e a anonimização é aceita.
- **DDL:** nenhuma reversão destrutiva. Desligar gatilho ou devolver privilégio exige outro GO, porque reabre a
  alteração da trilha.

### 0.6 GO/NO-GO e responsáveis

| Critério | Responsável | Hoje |
| --- | --- | --- |
| CI oficial verde no SHA do release (inclui o #72) | engenharia | #72 em CI |
| segurança de lock da 0171 (limites de sessão, ensaio de 7 provas) | engenharia | implementada no #72; ensaio no CI do head final |
| trava das specs de Production e do destino de banco dos E2E | engenharia | implementada no #72 |
| firewall de login contando só tentativas reais (POST `/login` e `/login/mfa`, 20/min por IP) | engenharia, com GO de 30/11 | aplicada em 30/11 14:20Z (versão 6), verificada |
| segredo de bypass dos Previews rotacionado | engenharia, com GO de 30/11 | feito em 30/11 13:58Z; o antigo revogado e conferido |
| pré-voo §0.3 verde no dia | engenharia, só leitura | **feito em 01/12** (limpo, 5/5) |
| backup restaurado e conferido | frente comercial e engenharia | **substituído pela B2** (30/11, só 0169–0174): restauração física não verificada, risco aceito pelo fundador |
| GO escrito para a DDL (data do dia) e para a promoção do build | **fundador** | **dado em 30/11; executado em 01/12** |
| P12.8 (S6 e exceções da S9) aprovada, para ligar o perfil TISS a usuários reais | **fundador** | `pacote-decisoes-externas-20261130.md` §1–§2 |
| revisão jurídica B6, para habilitar qualquer descarte (o release não depende dela, porque o portão segue desligado) | jurídico | pendente |
| clínica piloto e operadora (B5), para envio eletrônico; o piloto manual pelo portal pode vir antes | fundador e clínica | pendente |

**P15.8 é PASS** só com a DDL aplicada sob GO, o pós-voo §0.4 verde, o domínio no build com TISS inerte e o piloto
ligado pelo console. **P15.9 é PASS** só com o registro D+1/D+7/D+30 da §7, feito com dado real.

## 1. Pré-condições (todas precisam estar verdes no SHA de release)

| # | Condição | Onde se confere | Hoje |
| --- | --- | --- | --- |
| 1 | comercial (#68) integrado na `main` | PR #68 | draft, sem merge |
| 2 | #55 rebaseado sobre a `main` integrada, CI oficial verde (typecheck, lint, unitários, harnesses, cobertura ≥ 58%, build, segurança) | CI do PR #55 no SHA final | verde no head atual do #55; composição verde (#65) |
| 3 | migrations 0169–0171 no DEV com pré e pós-voo; E2E de P4.7, S3 e S4 no Preview | `manifesto-migrations-2026-11-26.md` §8 | esperando o item 1 |
| 4 | #59 (0172) e parte 2 da ADR-075 | PR #59 | draft |
| 5 | aceite financeiro P15.6 | `roteiro-revisao-financeira-p156.md` §7 | aguardando a marcação |
| 6 | decisão S9/S8 (R43) e B6 (prazos) | `consulta-regulatoria-s9.md`, `decisoes-pendentes.md` | abertas |
| 7 | alerta do Sentry entregue (P12.6) | `decisoes-pendentes.md` | token restrito ou regra pela tela |
| 8 | migrations TISS em Production com GO específico, backup verificado por restauração e pré/pós-voo | GO do fundador | **não autorizado** |

## 2. Flags e interruptores (do maior para o menor alcance)

| Interruptor | Onde | Padrão | Efeito |
| --- | --- | --- | --- |
| Disponibilidade comercial | `platform_settings` chave `convenios.available` (P1.13; console do super admin com TOTP e motivo, auditado) | **desligado** | sem ele, nenhuma clínica liga o módulo |
| Módulo por clínica | `hi_clinic_settings.enabled` (ligado pelo console, só com assinatura paga que inclui Convênios; o banco também barra) | desligado | operação nova só com ele; desligar preserva consulta e obrigação |
| Perfil de segurança TISS | env `TISS_SECURITY_PROFILE_ENFORCE` (+ `TISS_SECURITY_PROFILE_SCOPE`, `TISS_SECURITY_PROFILE_ACTIVATED_AT`) | desligado | S2–S4 para usuários das clínicas com rastro TISS; ligar só depois da 0170 no ambiente |
| Envio eletrônico por operadora | registro de operadoras homologadas (vazio em Production) | vazio | sem homologação (B5), só envio manual |
| Agente de IA com convênio (P11) | depende do módulo da clínica | — | módulo desligado = "é com a recepção" |

## 3. Plano de rollout (piloto controlado)

1. **Dia 0 (deploy, sem ativação):** merge e deploy com todos os interruptores desligados. Conferir que nenhuma clínica
   vê Convênios e que o agente responde "é com a recepção" (texto fixo do servidor).
2. **Piloto (1 clínica, escolhida pelo fundador):** ligar `convenios.available` e depois o módulo só dela, pelo
   console (TOTP + motivo). Cadastro de operadora, plano e contrato pela tela (R44), guia de Consulta, lote e
   exportação **manual**. Envio ao portal da operadora pela própria clínica.
3. **Critério para a 2ª clínica:** um ciclo de faturamento completo do piloto, sem divergência (`hi_ledger_drift` vazio)
   e sem incidente aberto. A 2ª clínica é decisão do fundador.
4. **Expansão:** por clínica, nunca global; o perfil de segurança acompanha o rastro TISS da clínica.

## 4. Treinamento e suporte

- Central de ajuda: as páginas de Convênios em `documentacao/content.ts` (P15.1), sem central paralela.
- Rotina da recepção: `runbooks-operacionais.md` §1–§3 (faturar, corrigir, reprocessar).
- Suporte: incidentes em `runbooks-operacionais.md` §5; interrupção do envio em `runbook-requisito-72-interrupcao-tiss.md`.
- Sessão de treinamento do piloto: 1 h com a recepção e a gestão da clínica (cadastro, guia, lote, glosa, recurso),
  com o roteiro da P15.2.

## 5. Monitoramento, alertas e saúde

| Sinal | Fonte | Limiar / ação |
| --- | --- | --- |
| Saúde do módulo e das trilhas | `/api/health?deep=1` (`audit_trails`, banco) | `degraded` → incidente §5 |
| Validador XSD | `/api/health/tiss-xsd` | indisponível → fail-closed, nada sai |
| Fila do outbox | heartbeat do cron e métricas `outbox.*` | fila crescendo por 3 ciclos → `outbox-capacidade.md` |
| Divergência financeira | `hi_ledger_drift` | qualquer linha → não ajustar à mão; reprocessar |
| Agente com convênio | `ai_agent.insurance.*` e `ai_agent.insurance_guard.blocked` | guarda disparando → revisar a conversa (sem dado pessoal no log) |
| Erros | Sentry com a tag `flow` | alerta real só depois da P12.6 |
| Banco | leitura só leitura de ledger, RLS exposta, locks e índices (`db-health-ro`, aplicado nos dois ambientes em 28/11) | qualquer item fora do zero → investigar antes de seguir |
| Trilhas | âncoras diárias (`scripts/security/audit-anchor.ts`) guardadas fora | `verify` com achado → incidente de integridade |

## 6. Reversão

A mesma de `runbooks-operacionais.md` §4, do menor para o maior impacto: desligar a clínica, voltar a operadora ao
manual, promover o deploy anterior (o schema é aditivo e convive com o código anterior). Migrations só com GO, backup
restaurado e os scripts de reversão; nunca apagar obrigação financeira nem arquivo TISS.

## 7. P15.9 — acompanhamento depois do lançamento (só com dado REAL de Production)

| Quando | O que medir | Quem confere |
| --- | --- | --- |
| D+1 | saúde (§5), zero erro novo no fluxo `convenios`, a guia e o lote do piloto conferem com o portal da operadora | agente (leitura só leitura) + fundador |
| D+7 | taxa de rejeição de lote, glosas por código, tempo de faturamento, chamados da clínica | fundador com a clínica |
| D+30 | um ciclo completo: envio, demonstrativo, pagamento, glosa e recurso, com o livro sem divergência | fundador |

P15.9 é PASS só com esse registro preenchido a partir de Production. Até lá: **BLOCKED pela P15.8**.
