# Evidência: rodada de 01/12/2026 (tarde) — #82, Sentry, Resend, TOTP, piloto

Registro: `docs/convenios/rodada-20261201-tarde-pr82-sentry-piloto.md`. Nenhuma escrita na Production; nenhum token,
chave, código TOTP, nome ou id de clínica aparece aqui. Títulos de issues ficam fora dos arquivos (só ids curtos).

| # | Quando (UTC) | O quê | Resultado | Arquivo |
| --- | --- | --- | --- | --- |
| 1 | 14:40 | estado | `main` `7fb10e7d`; alias `dpl_AVow…` (`d3801139`, desde 13:49:10); ledger 175 (0174); #76 aberto sem mudança | (na conversa) |
| 2 | 14:41 | Sentry com `SENTRY_PERSONAL_TOKEN` | 200; escopos de leitura; `qoro-1v`/`qoro`; 0 erro de Production desde 09:51 e desde 13:49; 7 dias: Production 7, Preview 3; issues por ambiente | `01-sentry-leitura.json`, `sentry-personal.mjs` |
| 3 | 14:42 | tags do último evento de `QORO-F` (Preview) e `QORO-3M` (Production) | `QORO-F`: deployment `vercel.app`, `/login`, 30/11; `QORO-3M`: domínio de produção, webhook AbacatePay, 24/11 | `sentry-issue-tags.mjs` (saída na conversa) |
| 4 | 15:1x | alertas do projeto | 3 ligados (e-mail); "Novo erro em produção" sem filtro de ambiente | `02-sentry-alertas.json`, `sentry-alerts3.mjs` |
| 5 | 15:12 | `scripts/ops/sentry-production-read.ts`, janela 09:51:23–15:12:14 | 0 erro de Production (saída 0); janela de 7 dias: saída 2 (o script detecta erro quando há) | `03-sentry-production-0951-1512.json` |
| 6 | 14:43 e 15:1x | Resend DEV (só leitura, sem envio) | a única definição de `RESEND_API_KEY_DEV` responde "API key is invalid" | `04-resend-dev-recheck.json`, `resend-recheck.mjs` |
| 7 | 14:59 | reuso do TOTP no Supabase de DEV | mesmo código aceito em dois challenges | `../totp-reuso/01-dev-gotrue.json` (PR #84) |
| 8 | 15:07:43 | merge do #82 | `3badb85f`; domínio inalterado | GitHub |
