# Evidência: publicação do monitor da P15.9 (PR #90), 02/12/2026

Registro: `docs/convenios/publicacao-monitor-p15-9-20261202.md`. Leituras da Production só `READ ONLY`; a única
escrita foi a promoção do domínio (e o heartbeat do próprio cron). Nenhum segredo, e-mail, nome ou id de clínica.

| # | Quando (UTC) | O quê | Resultado | Arquivo |
| --- | --- | --- | --- | --- |
| 1 | 05:53:56 | merge do #90 | `ffc75d9c`; CI da `main` verde (46820497171) | GitHub |
| 2 | 06:10 | gates do candidato `dpl_98NC…` | `READY`, 23 crons com o monitor; variáveis de Production sem mudança; nenhuma `TISS_*` | `01-candidato-gates.json` |
| 3 | 06:11 | smoke do candidato | tudo ok | `02-smoke-candidato.json` |
| 4 | 06:12 | cron no candidato | 200, `aguardando_ativacao`, `ok`; sem credencial 401 | `03-cron-candidato.json` |
| 5 | **06:13:26** | **promoção manual** | `dpl_ExNT…` (`f9fc689c`) → `dpl_98NC…` (`ffc75d9c`) | Vercel |
| 6 | 06:13 | smoke e cron no domínio | iguais aos do candidato | `04-smoke-dominio.json`, `05-cron-dominio.json` |
| 7 | 06:14–06:16 | banco, Sentry, logs | ledger 176; 0 clínicas com o módulo; só heartbeats; Sentry 0 erro; logs sem 5xx, erro ou aviso | `06-sentry-0445-0615.json` |
