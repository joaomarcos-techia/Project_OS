# Pós-release do TISS: estabilização da Production (01/12/2026)

**Autorização:** "GO mestre: encerramento do release técnico e estabilização da Production", do fundador, 01/12/2026.
Cobre leituras só de leitura na Production, testes sintéticos e o merge documental do #78. Não cobre migration,
promoção, ativação do TISS, S5 nem contato externo.

**Todas as leituras são só de leitura:**
- banco em transação `READ ONLY`, sem SET de sessão;
- HTTP só com GET, sem sessão e sem segredo;
- Vercel só pela API de leitura e pelos logs.

Nenhuma escrita na Production. Os arquivos não têm segredo, linha, nome, e-mail, id de clínica, valor de variável nem
texto de log: só contagens, status, nomes de objeto e de cron.

| # | Leitura (UTC) | Resultado | Arquivo |
| --- | --- | --- | --- |
| 1 | 10:11 alias, deployments, `main` | domínio no `dpl_HQbJ9nA3` (`48a38a94`) desde 09:51:23Z; nenhum build de Production novo; `autoAssignCustomDomains=false` | (console; refeito em 3 e 7) |
| 2 | 10:13 banco | ledger 175; 14 sessões, 0 longas, 0 locks em espera; RLS em 166/166 (forçada em 165, fora `_schema_version`, que não tem política); `authenticated` na trilha com SELECT e INSERT; 0 índices inválidos; sem BYPASSRLS; `platform_settings` vazio; TISS zerado; financeiro igual; outbox limpo; 21 heartbeats `success` | `00a-banco-estabilidade-1013.json` (versão anterior do script, sem os webhooks) |
| 3 | 10:18 rotas sem sessão | 16 páginas e 6 arquivos de Convênios → `307 /login`; cron da S5 e saúde do XSD → 401 | `00b-rotas-tiss-sem-sessao-1018.json` |
| 4 | 10:24 monitor do piloto, modo antes da ativação | saída 0: trilhas `ok`, 0 clínicas ligadas, 0 envio pelo conector, 0 credenciais, 0 divergências | `tiss-pilot-monitor-2026-12-01T10-24-19-928Z.json` |
| 5 | 10:43 banco (2ª rodada) | igual ao item 2; 12 sessões; 6 crons rodaram no build novo, todos `success` (`financial-reconcile`, `outbox`, `payments-account-closure`, `payments-deposit`, `signup-sessions-cleanup`, `whatsapp-messaging-health`); 0 assinaturas ou invoices alteradas desde a promoção; webhooks da assinatura: 43 no total, o último em 30/11, 0 desde a promoção; cobrança e webhook de paciente: 0 desde sempre | `01-banco-estabilidade.json` |
| 6 | 10:43 rotas (2ª rodada) | 27/27 barradas | `02-rotas-tiss-sem-sessao.json` |
| 7 | 10:43 monitor (2ª rodada) | saída 0 | `tiss-pilot-monitor-2026-12-01T10-43-36-504Z.json` |
| 8 | 10:44 Vercel, S5 e comercial | domínio igual; logs do deployment de 09:51 a 10:44Z com **0** linhas 5xx, de erro, fatais ou de aviso (filtro no servidor); variáveis: só `AUDIT_ANCHOR_SEAL_ENABLED` (sensível), nenhum `AUDIT_ANCHOR_SEAL_PRODUCTION_GO`, nenhuma `TISS_*`, 104 no total; bucket `audit-seals` privado com 0 objetos; heartbeat do selo ainda inexistente (o primeiro é em 02/12 às 03:30); portão comercial de Convênios: 3 clínicas liberadas, 1 cancelada, 1 suspensa e 1 com trial vencido | `03-vercel-s5-comercial.json` |

**Outras provas citadas (sem arquivo aqui):**
- CI oficial da `main` `48a38a94`, run 46566775159: 886 arquivos, 9.525 testes, 45 harnesses de banco, E2E público
  48/48;
- corpus TISS na Voa, run 46626389245, `main` `48a38a94`: 38/38;
- merge do #78 (`cabb7f52`, 10:42:21Z): só um build de Production em estágio, sem domínio (`dpl_6Rn5asGR`).

**Scripts:** `prod-estabilidade-readonly.mjs`, `tiss-routes-anon-readonly.mjs` e `pos-release-extra-readonly.mjs`
leem o `.env.local` e a CLI da Vercel da máquina do agente, por caminho fixo, e não publicam nenhum valor. O monitor é
`scripts/ops/tiss-pilot-monitor.ts`.

**Limite:** pouco tráfego real na janela (07h–08h de Brasília). 0 erros quer dizer que nada falhou no que rodou. Não
substitui a jornada autenticada de uma clínica (`docs/convenios/pos-release-estabilizacao-20261201.md` §5) nem os 7
dias da P15.9, que começam na ativação da P15.8.
