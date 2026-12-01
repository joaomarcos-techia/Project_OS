# Evidência: publicação do #82 e do #84, 01/12/2026

Registro: `docs/convenios/publicacao-pr82-pr84-20261201.md`. Leituras da Production só `READ ONLY`; a única escrita
foi a promoção do domínio. Nenhum segredo, token, nome ou id de clínica aqui.

| # | Quando (UTC) | O quê | Resultado | Arquivo |
| --- | --- | --- | --- | --- |
| 1 | 15:52 | estado | `main` `fc5974c5`; #84 `e5a1041d` CLEAN com CI verde; ledger 175; alias `dpl_AVow…` | (na conversa) |
| 2 | 15:53:08 | merge do #84 | `37fa6dbf`, árvore idêntica ao head testado; nenhuma migration na composição | GitHub |
| 3 | 16:03 | CI da `main` no `37fa6dbf` | run 46684473690 verde | GitHub Actions |
| 4 | 16:04 | gates do candidato `dpl_3KCRak7koz9iHKMYYQZNEtLkZj4Y` | `READY`; variáveis sem mudança de Production; sem `TISS_*`/GO da S5; `autoAssignCustomDomains=false`; smoke ok | `01-smoke-candidato.json` |
| 5 | **16:04:25** | **promoção manual** | `dpl_AVow…` (`d3801139`) → `dpl_3KCR…` (`37fa6dbf`) | Vercel |
| 6 | 16:04 | smoke do domínio | igual ao do candidato | `02-smoke-dominio-depois.json` |
| 7 | 16:04 | banco | ledger 175; interruptor desligado; Convênios zero; financeiro inalterado; 0 locks | `03-banco-depois-1604.json` |
| 8 | 16:05 | monitor do piloto | saída 0 | `tiss-pilot-monitor-2026-12-01T16-05-17-317Z.json` |
| 9 | 16:05 | Sentry 13:49–16:05 | 0 erro de Production | `sentry-1349-agora.json` |
| 10 | 16:17 | segunda leitura depois dos crons de 16:15 | 10 crons `success`; outbox sem falha; financeiro inalterado; logs do build novo sem 5xx, erro ou aviso; Sentry 0 erro de Production desde 16:04:25 | `04-banco-depois-1616.json`, `sentry-1604-1617.json` |
