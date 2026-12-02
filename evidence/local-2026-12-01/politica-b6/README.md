# Evidência: Política publicada, aviso às clínicas, B6, Resend e Sentry, 01/12/2026 (noite)

Registro: `docs/convenios/rodada-20261201-noite-politica-b6.md`. Leituras da Production só `READ ONLY`; nenhuma
escrita na Production do app. A única publicação foi a da landing (merge do landing_page #8). Nenhum segredo, token,
e-mail, nome, id ou volume por clínica aqui.

| # | Quando (UTC) | O quê | Resultado | Arquivo |
| --- | --- | --- | --- | --- |
| 1 | 17:56 | estado | `main` `f9fc689c` (#76 mesclado pelo fundador 16:23Z); `app.qoro.dev` `dpl_3KCR…` | (na conversa) |
| 2 | 18:03:59 | merge do landing_page #8 | `1fc8d560` (head `7263c370`, checks verdes) | GitHub |
| 3 | 18:04:10 | publicação automática da landing | `qoro.dev` → `dpl_FtQvNCKraVqiASoykSgxvPHoY34M` | Vercel |
| 4 | 18:05 e 18:15 | conteúdo servido | data, cifra × HMAC, CPF da equipe, CPF do paciente, AbacatePay, seção 12, sitemap; texto antigo ausente | `01-politica-publicada.json` |
| 5 | 18:06 e 18:15 | Production (agregado) | ledger 176; interruptor desligado; Convênios zero; 6 clínicas, 5 com usuário ativo; nenhum comunicado no app | `02-production-publico-e-estado.json` |
| 6 | 18:08 | Sentry: escopos e alerta | token só de leitura; "Novo erro em produção" sem ambiente | `03-sentry-alerta.json` |
| 7 | 18:09 | Sentry: ambientes | erros reais só em `production` | `04-sentry-ambientes.json` |
| 8 | 18:10 e 18:15 | Resend DEV | chave do `.env.local` recusada | `05-resend-dev.json` |
| 9 | 18:10:43 | merge do PR #86 | `645e1371`, sem promoção | GitHub |
