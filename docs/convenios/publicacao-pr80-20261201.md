# Publicação do interruptor de Convênios (PR #80), 01/12/2026

Ordem: "GO MESTRE — publicação do PR #80 e preparação do piloto controlado" (01/12/2026). Merge e promoção manual do
controle autorizados se os gates passassem. **Não autorizados:** migration nova, 0175, ativação de Convênios em
qualquer clínica, ativação S5, envio real de guia, cobrança de teste, gasto novo.

## 1. Decisões do fundador registradas

| # | Decisão | Efeito nesta rodada |
| --- | --- | --- |
| 1 | Merge e publicação controlada do PR #80 | §2 e §3 |
| 2 | O fundador escolhe e conversa com a clínica piloto | nenhuma clínica escolhida ou ligada; checklist em `ativacao-piloto-p15-8.md` |
| 3 | Aviso de coleta do CPF autorizado, com coleta mínima | PR #82 (§5); revisão jurídica pendente |
| 4 | Conferir o `SENTRY_AUTH_TOKEN` existente antes de pedir outro | §4.1 |
| 5 | Rotação da chave Resend DEV já feita pelo fundador: conferir, sem recomeçar | §4.2 |

## 2. PR #80: o que entrou e os gates

Antes do merge, o PR foi endurecido contra a lista de requisitos da ordem:

| Requisito | Antes | Depois (`c149d5b2`, `f50c6963`) |
| --- | --- | --- |
| Estado anterior e posterior na auditoria | só o estado pedido | `super_admin_actions.payload` com `before`, `after`, `changed` (disponibilidade e módulo por clínica), pelo `resultPayload` opcional do `superAdminAction` (chamadores existentes inalterados) |
| Impedir replay do TOTP | o Supabase recusa só o reuso do mesmo *challenge*; o mesmo código valia ~90 s num challenge novo | referência do código aceito (HMAC de usuário, fator e código, chave derivada do segredo do servidor; o código não é gravado) reservada na transação da mudança: lock por super admin e recusa se já usada nos últimos 5 min (`src/lib/auth/step-up-replay.ts`). Vale para os dois interruptores de Convênios. Sem DDL |
| Tentativas simultâneas | `FOR UPDATE` não trava linha ausente | advisory lock da chave `convenios.available` |
| Falha fechada | registro na mesma transação | provado no banco: sem o registro, a flag não muda |

Lacuna anterior, fora do escopo: as outras ações de step-up do console (impersonate, revisão do AbacatePay) ainda não
usam a trava de reuso.

| Gate | Resultado |
| --- | --- |
| Head do PR e `main` antes do merge | `f50c6963`, sobre `dce98191` (a `main` contida no PR) |
| CI do head exato | run 46655091986 verde: typecheck, lint, arquitetura, 891 arquivos / 9.583 testes (3 pulados), harnesses de banco, isolamento entre clínicas e de Convênios, build, segredos no bundle, E2E público |
| Provas do interruptor | `health-insurance-platform-db.ts` **11/11** no CI: 8 (estado e autor), 9 (corrida com linha ausente), 10 (TOTP reutilizado em série e na corrida), 11 (falha da auditoria desfaz a mudança; reversão registrada) |
| Testes de unidade dirigidos | action da disponibilidade (11: usuário comum, gestor, outra clínica, sem AAL2, sessão expirada, motivo vazio/curto, TOTP ausente/inválido/reutilizado, falha da flag e da auditoria, reversão), action por clínica (7), serviço (21), `superAdminAction` (6), trava de reuso (7) |
| Snyk / Semgrep | sem achado |
| Segredos no diff | nenhum |
| Conflitos | nenhum (CLEAN) |
| Proteção da `main` | sem proteção clássica; ruleset ativo só impede apagar e force push; sem revisão obrigatória nem checks exigidos. O gate foi o CI verde no head exato |
| Merge | `d3801139`, 13:33:37Z, árvore idêntica à do head testado |

## 3. Candidato, composição e promoção

**Composição de `48a38a94` (Production) até `d3801139`:** documentação, evidência, scripts de operação (monitor do
piloto), regra de lint/arquitetura, workflow sintético e, de runtime, só: console admin (`/admin/config` e as duas
actions de Convênios), `contexts/health-insurance/platform.ts`, `lib/audit/super-admin.ts`, `lib/auth/step-up-replay.ts`
e uma chave só de leitura em `lib/platform-settings`. **Nenhuma migration, nenhum arquivo de journal**, nada de
billing, pagamentos, webhooks, middleware ou login. O PR #76 (0175) segue aberto, fora da `main`; a 0175 não está na
Production (ledger 175, última 0174).

**Decisão:** a `main` só tinha mudanças compatíveis; o candidato foi o build da própria `main`, sem branch de release.

| Gate antes de promover | Resultado |
| --- | --- |
| Build | `dpl_AVowYodkBaohuDJBR5qFD51nWEZ4` (`d3801139`), `READY`, alvo production, em estágio |
| CI no SHA exato | run 46657626252 verde (13:47Z) |
| Schema | nenhuma migration no candidato; ledger 175 = journal até 0174 |
| Auth / TOTP / auditoria / RLS | provados no CI (§2); RLS sem mudança |
| Flags | `platform_settings` vazio; nenhuma `TISS_*`, nenhum GO da S5; só `RESEND_API_KEY` do Preview mudou em 01/12 |
| Comercial e trial | nenhum arquivo comercial no diff; 0 assinaturas/invoices alteradas desde 09:51 |
| Smoke do candidato | login e cadastro 200; rotas privadas → `/login`; health sem credencial 401; health e health profundo 200 com `db`, `outbox`, `audit_trails` e o resto `ok`; Auth Hook 200 |
| Reversão | `dpl_HQbJ9nA3…` (`48a38a94`), mesmo schema |
| Janela | 13:49Z, fora das janelas dos crons (:00/:15/:30/:45) |

Observação: às 12:52:51Z a conta do fundador fez um redeploy da `dce98191` (alvo production, em estágio) logo depois
de trocar a chave Resend do Preview. Ele não tocou o domínio.

## 4. Observabilidade

### 4.1 Sentry

| Verificação | Resultado |
| --- | --- |
| Variáveis no `.env.local` | `SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_TEST_DSN` (nomes) |
| `SENTRY_AUTH_TOKEN` | **não é um token**: é a URL de relatórios de segurança (CSP) do mesmo projeto, com a chave pública do DSN (formato `https://o<org>.ingest.us.sentry.io/api/<projeto>/security/?sentry_key=…`). Não autentica na API; nenhuma chamada foi feita com ele |
| `SENTRY_DSN` | presente; projeto do DSN = o da URL acima |
| Vercel | `SENTRY_AUTH_TOKEN` (Production + Preview, 17/07, tipo sensível, sem leitura do valor): é o token de build (upload de source maps). Não foi lido nem usado |
| Organização / projeto no código | `qoro-1v` / `qoro` (`next.config.ts`) |

**SENTRY AUTH TOKEN: INVALID** (o valor não é credencial). **SENTRY PRODUCTION MONITORING: BLOCKED** (sem leitura de
eventos; as outras fontes seguem: logs da Vercel, health, heartbeats, banco).

**Atualização (01/12, tarde):** o fundador criou o `SENTRY_PERSONAL_TOKEN`; leitura **PASS**
(`rodada-20261201-tarde-pr82-sentry-piloto.md` §4).

O que resolve, com o menor privilégio: um **token pessoal** (Sentry › User Settings › Personal Tokens) só com
`org:read`, `project:read` e `event:read`, guardado no `.env.local` com um nome próprio (sugestão:
`SENTRY_READ_TOKEN`), para não confundir com o token de build. Correção do registro anterior: um **token de
organização** (Settings › Auth Tokens) serve só para CI/source maps e **não lê eventos**; não adianta criar esse tipo.

### 4.2 Resend DEV

| Verificação | Resultado |
| --- | --- |
| Chave nova no `.env.local` | `RESEND_API_KEY_DEV` (alias oficial), arquivo alterado às 12:59:52Z |
| Autenticação | `GET /domains` = 200, domínio `qoro.dev` verificado (13:16:39Z) |
| Envio real de ponta a ponta | `scripts/resend-inbox-check.ts` (pelo código do app) para a caixa inbound de E2E do Resend: **PASS**, evento `delivered` e cópia recebida (13:18:03–13:18:08Z); nenhum dado clínico, nenhum destinatário externo |
| Chave nova na conta | "qoro dev", criada 12:51:28Z |
| Vercel Preview | `RESEND_API_KEY` (Preview) atualizada 12:52:34Z (metadado); envio pelo Preview não exercitado |
| Vercel Production | `RESEND_API_KEY` (Production) intocada desde 22/08; corresponde à chave "qoro v2" da conta (criada 30 s antes) |
| Outros consumidores locais | os outros worktrees do Qoro não têm chave Resend |
| GitHub Actions | nenhum segredo nem workflow usa Resend |
| Chave antiga revogada? | **não verificável sem ambiguidade**: além de "qoro dev" e "qoro v2", seguem ativas "TESTE" (último uso 30/11 01:12Z), "teste cadastro" (30/09) e "qoro.dev" (01/10). Nenhuma diz DEV no nome; pela regra do procedimento, sem nome inequívoco nada é apontado nem revogado |
| Escopo da chave nova | acesso total (lista domínios e chaves). Uma chave de envio restrita ao domínio basta para o DEV |

**RESEND DEV ROTATION: PARTIAL.** A chave nova funciona; falta confirmar a revogação da antiga.

**Atualização (01/12, tarde):** revogação da antiga **confirmada pelo fundador**; às 14:43Z a chave em
`RESEND_API_KEY_DEV` deixou de autenticar (`rodada-20261201-tarde-pr82-sentry-piloto.md` §5). O fundador revoga, no
painel, a que era do DEV (provavelmente a de uso mais recente além da Production). Não é pedida rotação nova; quando
revogar, vale trocar o escopo da nova para "Sending access" no domínio.

## 5. Aviso de coleta do CPF (PR #82)

Implementado e com CI no PR #82, **sem merge** (entra na próxima promoção autorizada). Detalhe em
`s6a-documento-usuario.md` §4.1 (na branch do PR). **CPF NOTICE: IMPLEMENTED / PENDING REVIEW** (jurídica).

## 6. Promoção e pós-voo

**Promoção manual: 13:49:10Z.** `app.qoro.dev`: `dpl_HQbJ9nA3…` (`48a38a94`) → **`dpl_AVowYodkBaohuDJBR5qFD51nWEZ4`
(`d3801139`)**. Nenhuma migration, nenhuma mudança de variável, nenhuma ativação.

| Pós-voo (13:49–13:51Z) | Resultado |
| --- | --- |
| Domínio e SHA | `app.qoro.dev` → `dpl_AVow…`, `d3801139` (lido pela API) |
| Health | sem credencial 401 (igual a antes); com credencial e profundo 200, tudo `ok` |
| Auth | `/login` e `/cadastro` 200; Auth Hook 200; `/dashboard`, `/convenios` e `/admin` sem sessão → `/login` |
| Banco | ledger 175; `platform_settings` vazio (**interruptor desligado**); 0 clínicas com o módulo; 0 guias, lotes e documentos; 0 ações de super admin; 0 locks esperando |
| Monitor do piloto | saída 0 (RLS, trilhas, isolamento, nenhum intercâmbio externo) |
| Crons | `outbox` e `signup-sessions-cleanup` com `success` no build novo |
| Financeiro | 6 assinaturas, 18 invoices, 59 lançamentos; nenhuma alterada |
| Logs do build novo | 0 linhas 5xx, de erro ou de aviso (13:49–14:04Z) |
| Segunda leitura (14:03Z) | 10 crons `success` no build novo; outbox 30 processados, 0 falhas; nada mudou no financeiro nem no TISS |
| Interruptor na tela | o domínio serve o `d3801139`, que tem o controle; o teste da página renderiza a seção. **Conferência visual com sessão de super admin: checklist do fundador** (abaixo). Nenhuma mudança de estado foi feita na Production |

### Checklist do fundador (1 minuto, sem mudar nada)

1. Entrar no console (super admin, com o autenticador) e abrir `/admin/config`.
2. Ver a seção "Disponibilidade comercial" com a linha "Convênios (TISS)" e o selo **Indisponível**.
3. Ver que o botão pede motivo e código do autenticador. **Não confirmar**: ativar só no dia do piloto.

## 7. Classificações

| Item | Estado |
| --- | --- |
| PR #80 | MERGED (`d3801139`) |
| PR #80 PRODUCTION RELEASE | DEPLOYED (`dpl_AVow…`, 13:49:10Z) |
| CONVENIOS ADMIN TOGGLE | PASS (publicado, provado no banco descartável e nos testes; estado inicial desligado conferido; conferência visual no checklist) |
| SUPER ADMIN AUTHORIZATION | PASS |
| TOTP ENFORCEMENT | PASS (a cada mudança e não reutilizável) |
| SUPER ADMIN AUDIT | PASS (mesma transação; anterior/posterior; falha fechada) |
| TISS OPERATIONAL ACCESS | DISABLED |
| S5 PRODUCTION | DISABLED |
| P15.8 TECHNICAL BLOCKER | RESOLVED |
| P15.8 MASTER PLAN | PARTIAL (falta a ativação autorizada na clínica escolhida pelo fundador) |
| P15.9 | PARTIAL (os 7 dias começam na ativação) |
