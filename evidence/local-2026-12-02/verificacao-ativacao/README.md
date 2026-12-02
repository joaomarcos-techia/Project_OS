# Evidência: verificação da ativação de Convênios, 02/12/2026

Registro: `docs/convenios/verificacao-ativacao-20261202.md`. Tudo só leitura (`BEGIN READ ONLY` sem SET; GET na Vercel
e no Sentry). Sem nome, id, e-mail ou motivo de clínica; sem token.

| # | Quando (UTC) | O quê | Resultado | Arquivo |
| --- | --- | --- | --- | --- |
| 1 | 04:36 e 04:43 | auditoria da ativação e estado do convênio | flag `true` desde 04:20:39Z; ação auditada com TOTP sem reuso; 0 clínicas com o módulo; 46 tabelas `hi_*` vazias; só heartbeats, flag e ação mudaram | `01-auditoria-ativacao.json` |
| 2 | 04:43 | Vercel | `f9fc689c` (`dpl_ExNT…`), alias de 04:02:50Z; nenhuma `TISS_*` | `02-vercel-production.json` |
| 3 | 04:38 | monitor do piloto (sem `--clinic`) | saída 2: só `available_without_go`, esperado | `tiss-pilot-monitor-2026-12-02T04-38-44-441Z.json` |
| 4 | 04:40 | Sentry, 01/12 18:00Z a 02/12 04:45Z | 1 issue (QORO-3Q), anterior e sem relação | `sentry-0112-1800-a-0212-0445.json`, `06-sentry-qoro-3q.json` |
| 5 | 04:42 | comercial | 0 webhooks em 48 h; 0 falhas no outbox; `audit-anchor-seal` `skipped` (S5 desligada) | `03-comercial.json` |
| 6 | 04:42 | Resend DEV e alertas do Sentry | chave recusada; alerta sem ambiente | `04-resend-dev.txt`, `05-sentry-alertas.json` |
| 7 | — | logs do deployment desde 04:02:50Z | 50 linhas; 0 5xx, 0 erro, 0 aviso | (na conversa) |
