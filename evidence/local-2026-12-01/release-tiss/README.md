# Release técnico do TISS em Production — 01/12/2026

**Autorização:** "GO MESTRE EXECUTIVO — LIBERAÇÃO TÉCNICA EM PRODUCTION", do fundador, decisão de 30/11/2026:
- GO técnico condicional aos gates;
- B2 para 0169–0174;
- promoção manual depois do pós-voo;
- **sem** ativação operacional, S5, contato externo ou migration além da 0174.

**Janela efetiva:** 01/12/2026, 09:47–10:05 UTC (06:47–07:05 em Brasília).
- Nenhuma gravação na trilha nem tentativa de login na hora anterior.
- Nos últimos 14 dias, a trilha só recebeu gravações às 8h de Brasília.
- Escolhida depois dos crons mensais `audit-partitions` (04:00 UTC) e `data-retention` (05:00 UTC), que rodaram no build
  comercial antes da DDL.

**GO da data efetiva:** `TISS_PRODUCTION_DDL_GO=release-tiss-2026-12-01` (a trava confere a data UTC do dia).

**Backup:**
- B2 aprovada pelo fundador em 30/11/2026.
- Backup físico gerenciado COMPLETED de 30/11 ~09:13 UTC, confirmado pelo fundador no painel (a API da Supabase
  devolveu 401).
- **Restauração física não verificada; cópia independente do Storage não verificada.**
- Nenhum dump local: modo `managed-b2-0169-0174`, PR #77.

Leituras todas `READ ONLY`. Na Production, a única escrita foi o migrador oficial (0169–0174) e a promoção do domínio. Os
arquivos não contêm segredo, linha, nome, e-mail ou id: só contagens, metadados, status e a URL redigida pelo migrador.

Os scripts (`*.mjs`, `prod-prepost.mts`) são cópias dos que rodaram. Eles leem o `.env.local` da máquina do agente,
cujos caminhos estão fixos no código e não foram publicados. No `prod-prepost.mts`, a única diferença é a primeira linha
(`eslint-disable` da regra `no-explicit-any`), acrescentada depois da execução para o lint do CI. Ela não muda a
execução.

| # | Passo | Resultado | Arquivo |
| --- | --- | --- | --- |
| 0 | Marco Civil depois do cron de 01/12 | `data-retention` às 05:00:24 UTC, `success`, 0 registros de acesso removidos; mais antigo 10/08/2026; lote 10/08–30/08 inteiro (125). Servido pelo `dpl_2x5E9jGY` (`613fa7e6`) | `00-marco-civil-pos.json` |
| 1 | Pré-voo só de leitura | PG 17.6; ledger 169; 0169–0174 ausentes; 11 sessões, 0 longas, 0 paradas em transação, 0 migradores, 0 locks em espera, 0 locks consultivos; WAL arquivando sem falha; TISS zerado; referência: 6 assinaturas, 18 invoices, 59 lançamentos, 1.769 eventos de auditoria, 55 ações de plataforma, 9 perfis | `01-preflight-readonly.json` |
| 2 | Guarda de composição do migrador oficial (check-only) | ok; pendentes **exatamente** 0169–0174; 32 avisos históricos de hash (0000–0071, LF/CRLF, não bloqueantes, os mesmos do release comercial) | `02-composicao-check-only.log` |
| 3 | Retrato do pré-voo final | 5/5 | `03-prepost-pre.json` |
| 4 | **Migrador oficial** (`db:migrate:prod`, `main` `48a38a94`, `--expect-to 0174_hi_gloss_appeal_answer_date`) | composição ok antes; B2 sem dump local; lock consultivo; limites conferidos (`lock_timeout` 3 s, `statement_timeout` 1 min, `idle_in_transaction` 30 s, `transaction_timeout` 2 min, PG 170006); **transação única em 10.677 ms**; composição depois: 0 pendentes; sem retry. Observador: 34 amostras, **0 sessões esperando lock** | `04-migrate-prod-apply.log`, `04-...-observer.json` |
| 5 | Pós-voo só de leitura | **17/17**: ledger 175, os 6 hashes e `when` iguais aos arquivos; versões em `_schema_version`; objetos presentes; corpos das funções das trilhas iguais aos fixados; verificador único: trilha da clínica e da plataforma íntegras; nenhuma tabela perdeu RLS; tabelas novas com RLS forçada; documento do usuário e histórico de senha sem política e sem privilégio para `anon`/`authenticated`; `authenticated` mantém SELECT+INSERT na trilha e perde UPDATE/DELETE/TRUNCATE; sem BYPASSRLS no runtime; contagens financeiras e de identidade iguais; trilhas sem perda; TISS sem dado; 0 índices inválidos | `05-prepost-post.json` |
| 6 | Compatibilidade | domínio comercial (`613fa7e6`) saudável sobre o schema novo; candidato (`48a38a94`) saudável antes e depois da DDL, com `audit_trails` ok sem motivo depois dela | `06a`–`06d` |
| 7 | **Promoção manual** | `app.qoro.dev`: `dpl_2x5E9jGYsyiiJ3CoCUqaXX31B4pZ` (`613fa7e6`) → **`dpl_HQbJ9nA3VyD2JrKdQZjaj8aPimX8` (`48a38a94`)** às 09:51:23Z; `autoAssignCustomDomains=false` | `07-smoke-dominio-depois-promocao.json` |
| 8 | Smoke não destrutivo no domínio | `/login` e `/cadastro` 200; `/dashboard`, `/convenios` e `/admin` sem sessão → login; health sem credencial 401; health raso e profundo `ok` (db, gemini, meta, asaas, redis, outbox, signup, audit_trails); Auth Hook ok | `07-...json` |
| 9 | Travas comerciais | `SIGNUP_ENABLED=false`, `ABACATEPAY_NEW_CHECKOUTS_ENABLED=false`, lista de checkout vazia, `SAAS_SIGNUP_PROVIDER=asaas`; a `main` lê as mesmas chaves | `08-flags-comerciais-vercel.txt` |
| 10 | Monitoramento (09:55–10:04 UTC) | 10/10 amostras com health profundo `ok` (inclusive `audit_trails`) e `/login` 200 (0,9–2,5 s); crons no build novo com sucesso: `financial-reconcile` (10:00:07Z), `payments-deposit`, `payments-account-closure`, `signup-sessions-cleanup` e `outbox`; **0 heartbeats com erro**; outbox sem pendente velho nem falha; TISS zerado; financeiro igual. Sentry não consultado: sem token válido (pendência de higiene) | `09-monitoramento.log` |

**Não feito, de propósito:**
- nenhuma navegação autenticada: não há conta de teste na Production, e nenhuma foi criada;
- nenhum teste com escrita na Production (nem DML revertida);
- nenhum contato externo, nenhuma guia, nenhuma cobrança;
- `AUDIT_ANCHOR_SEAL_PRODUCTION_GO` não configurada: o cron `audit-anchor-seal` (03:30 UTC) responde
  `awaiting_production_go` sem carimbo, Storage nem e-mail;
- nenhuma variável `TISS_*`.

**Reversão disponível:** de código, promover de volta o `dpl_2x5E9jGY…` (`613fa7e6`), que convive com o schema 0174
(conferido no passo 6). A reversão do Vercel não desfaz migrations.
