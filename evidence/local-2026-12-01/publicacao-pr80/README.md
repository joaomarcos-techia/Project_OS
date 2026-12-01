# Evidência: publicação do PR #80 (interruptor de Convênios), 01/12/2026

Registro completo: `docs/convenios/publicacao-pr80-20261201.md`. Todas as leituras da Production foram `READ ONLY`, sem
SET de sessão; nenhuma escrita no banco. Nenhum valor de segredo, prefixo de token, nome ou id de clínica aparece aqui.

| # | Quando (UTC) | O quê | Resultado | Arquivo |
| --- | --- | --- | --- | --- |
| 1 | 13:13 | ledger da Production | 175 linhas, última 0174; nenhuma linha desconhecida | (saída na conversa; mesmo leitor do release) |
| 2 | 13:30 | banco antes | `platform_settings` vazio; Convênios todo zero; 0 ações de super admin desde 09:51; 13 crons `success`; 0 assinaturas/invoices alteradas; outbox sem falha; 0 locks esperando | `01-banco-antes-1330.json` |
| 3 | 13:31 | logs do domínio desde 09:51:23 | 0 linhas 5xx, de erro ou fatais | (contagem na conversa) |
| 4 | 13:33:37 | merge do #80 | `d3801139`, árvore idêntica ao head testado `f50c6963` | GitHub |
| 5 | 13:47 | CI da `main` no `d3801139` | run 46657626252 verde | GitHub Actions |
| 6 | 13:48 | smoke do candidato `dpl_AVowYodkBaohuDJBR5qFD51nWEZ4` | login e cadastro 200; rotas privadas → `/login`; health sem credencial 401; health e health profundo 200 com tudo `ok`; Auth Hook 200 | `02-smoke-candidato-antes.json` |
| 7 | 13:48 | Vercel | só `RESEND_API_KEY` (Preview) mudou em 01/12; nenhuma `TISS_*` nem GO da S5; `autoAssignCustomDomains=false`; alias ainda em `dpl_HQbJ9nA3` | (na conversa) |
| 8 | **13:49:10** | **promoção manual** | `app.qoro.dev`: `dpl_HQbJ9nA3…` (`48a38a94`) → **`dpl_AVowYodkBaohuDJBR5qFD51nWEZ4` (`d3801139`)** | Vercel |
| 9 | 13:49 | smoke do domínio | igual ao do candidato | `03-smoke-dominio-depois.json` |
| 10 | 13:49 | banco depois | ledger 175; `platform_settings` vazio (interruptor desligado); Convênios zero; 0 ações de super admin; cron do outbox `success` no build novo; financeiro inalterado | `04-banco-depois-1349.json` |
| 11 | 13:50 | monitor do piloto (modo sem clínica) | saída 0: RLS em todas as tabelas públicas, runtime sem BYPASSRLS, trilhas `ok`, `conveniosAvailable=false`, 0 clínicas, 0 guias/lotes/envios/credenciais | `tiss-pilot-monitor-2026-12-01T13-50-26-457Z.json` |
| 12 | 13:50 | logs do build novo desde 13:49:10 | 0 linhas 5xx, de erro ou de aviso | (contagem na conversa) |
| 12b | 14:03–14:04 | segunda leitura, depois dos crons das 14:00 | ledger 175; interruptor desligado; Convênios zero; 0 ações de super admin; 10 crons `success` no build novo; outbox 30 processados, 0 falhas; financeiro inalterado; 0 locks; logs do build novo: 0 linhas 5xx, de erro ou de aviso | `07-banco-depois-1403.json` |
| 13 | 13:13–13:17 | Sentry: o que há no `.env.local` | `SENTRY_AUTH_TOKEN` guarda a URL de relatórios de segurança do projeto, não um token; nenhuma chamada à API com ele | `06-sentry-env-local.json`, `sentry-*.mjs` |
| 14 | 13:16 | Resend DEV | chave nova autentica (`GET /domains` 200, `qoro.dev` verificado); outros worktrees sem chave | `05-resend-dev-check.json`, `resend-check.mjs` |
| 15 | 13:16:56 | chaves da conta Resend (nomes e datas) | "qoro dev" criada 12:51:28; "qoro v2" (Production) de 22/08; ativas também "TESTE" (uso 30/11 01:12), "teste cadastro" (30/09), "qoro.dev" (01/10) | `resend-keys-list.mjs` (saída na conversa) |
| 16 | 13:18:03–13:18:08 | envio sintético de ponta a ponta (`scripts/resend-inbox-check.ts`) | PASS: `delivered` e cópia recebida na caixa inbound de E2E | (linha `PASS` na conversa) |

**Reversão de código disponível:** promover de volta `dpl_HQbJ9nA3VyD2JrKdQZjaj8aPimX8` (`48a38a94`), mesmo schema.
