# P15.8 e P15.9 — pacote de liberação do Convênios/TISS (28/11/2026)

**Estado:** preparado, **não executado**. TISS em Production = **NO-GO**. P15.8 só vira PASS com a autorização de
lançamento do fundador; P15.9 só depois da observação real em Production. Nada aqui usa dado sintético como se fosse
observação de Production.

## 0. Estado em 30/11/2026 (substitui a tabela de pré-condições de 28/11, mantida abaixo como histórico)

**Lido só com leitura:**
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

**No DEV (30/11 02:19 UTC):**
- pré-voo 6/6;
- backup proporcional 5/5;
- ensaio a seco;
- 171 → 173 em 7,5 s, sem espera por lock;
- pós-voo 20/20 (`evidence/local-2026-11-29/dev-0171-0172/`).

**Idempotência e falha parcial:** o `drizzle-kit migrate` aplica as pendentes numa transação. Se falhar, nada fica
pela metade: o migrador grava o `MIGRATION_FAILED.md`, que bloqueia novas execuções até a investigação.

### 0.2 Comando e travas (preservadas; nenhuma aplicação implícita depois de deploy)

```
TISS_PRODUCTION_DDL_GO=release-tiss-<AAAA-MM-DD UTC do dia> \
  pnpm db:migrate:prod --expect-to 0172_super_admin_actions_append_only
```

Sem `--expect-to`, ou com pendente além do alvo, o migrador recusa antes do backup e de novo dentro do lock. Da
0169 em diante, também recusa sem o GO do dia (`scripts/prod-migration-target.ts`, 6 testes). Deploy nenhum roda
migration. Não há caminho por `service_role` que pule a trava.

### 0.3 Pré-voo obrigatório imediatamente antes (só leitura)

1. O ledger termina na 0168, e os hashes de 0000–0168 batem com o journal (`prod-ledger-readonly.mjs`).
2. **Lock da 0171:** nenhuma transação aberta há mais de 30 s e nenhuma sessão `idle in transaction` com lock em
   `audit_events` ou nas partições (`pg_stat_activity` + `pg_locks`). Havendo, adiar. O migrador **não define
   `lock_timeout`**, e a 0171 está fixada por hash. A mitigação é este pré-voo e uma janela de pouco tráfego, porque
   uma transação longa enfileiraria as gravações da trilha atrás do CREATE TRIGGER.
3. O backup cifrado da Production foi **restaurado e conferido** num banco descartável antes da DDL. Essa é a
   condição da frente comercial; o backup sozinho não basta.
4. As 22 specs `production-*` não rodam durante a janela.

### 0.4 Pós-voo (só leitura)

- Ledger em 173, com os 4 hashes iguais aos do manifesto.
- `/api/health?deep=1` com `audit_trails` ok nas duas barreiras (`APPEND_ONLY_BARRIERS`).
- DELETE do dono recusado por gatilho, feito numa transação revertida, como no harness.
- Partições seladas.
- Nenhuma variável `TISS_*` ligada.
- Módulo desligado em todas as clínicas.
- `convenios.available` desligado.

### 0.5 Reversão

- **Código:** promover de volta o `dpl_A26WSLDX…`. O schema 0169–0172 é aditivo e convive com ele: o código
  comercial não apaga a trilha, e a anonimização é aceita.
- **DDL:** nenhuma reversão destrutiva. Desligar gatilho ou devolver privilégio exige outro GO, porque reabre a
  alteração da trilha.

### 0.6 GO/NO-GO e responsáveis

| Critério | Responsável | Hoje |
| --- | --- | --- |
| CI oficial verde no SHA do release (inclui o #72) | engenharia | #72 em CI |
| pré-voo §0.3 verde no dia | engenharia, só leitura | a executar no dia |
| backup restaurado e conferido | frente comercial e engenharia | pendente |
| GO escrito para a DDL (data do dia) e para a promoção do build | **fundador** | não dado |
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
