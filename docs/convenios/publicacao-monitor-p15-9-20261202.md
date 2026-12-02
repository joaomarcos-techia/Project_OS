# Publicação do monitor automático da P15.9 (PR #90), 02/12/2026

GO do fundador: "GO MESTRE EXECUTIVO FINAL" (merge e publicação do #90 com gates). Sem migration, sem mudança de
variável, sem escrita fora do heartbeat do cron. Evidência: `evidence/local-2026-12-02/publicacao-monitor-p15-9/`.

## 1. Merge e candidato

| Item | Valor |
| --- | --- |
| PR #90 | head `5e111934`, CI verde, `CLEAN` → merge `ffc75d9c` (05:53:56Z) |
| Conteúdo além da Production anterior (`f9fc689c`) | o monitor (#90) e, de código, só os textos do catálogo de retenção (#87, revisados); o resto é documentação |
| CI da `main` em `ffc75d9c` | run 46820497171 verde |
| Candidato | `dpl_98NCvbB2Uf6x6SDZb4JSCLtkWR6B`, `READY`, 23 crons (inclui `/api/cron/tiss-pilot-monitor`, `17 * * * *`) |
| Variáveis de Production | nenhuma alterada desde 01/12; nenhuma `TISS_*` |
| Smoke do candidato | login e cadastro 200; privadas → `/login`; health sem credencial 401; health raso e profundo 200 com tudo `ok`; auth hook 200 |
| Cron no candidato | 200, `aguardando_ativacao`, `ok`, sem achados; sem credencial 401 |

## 2. Promoção e pós-voo

**Promoção manual: 06:13:26Z.** `app.qoro.dev`: `dpl_ExNT…` (`f9fc689c`) → **`dpl_98NCvbB2Uf6x6SDZb4JSCLtkWR6B`
(`ffc75d9c`)**. Reversão: promover `dpl_ExNTyrWWwxP5CDFvF3ebZ81yCbT6`.

| Verificação | Resultado |
| --- | --- |
| Smoke do domínio | igual ao do candidato |
| Cron no domínio | 200, `aguardando_ativacao`, `ok`; sem credencial 401 |
| Banco desde a promoção | ledger 176; `convenios.available = true`; 0 clínicas com o módulo; tabelas `hi_*` vazias; 0 documentos de usuário; só `cron_heartbeats` mudou |
| Sentry (04:45Z–06:15Z) | 0 erro de Production |
| Logs do deployment desde 06:13Z | 0 respostas 5xx, 0 erros, 0 avisos |

**P15.9 AUTOMATIC MONITOR: DEPLOYED.** Em espera: sem clínica com o módulo, cada execução registra o heartbeat
`skipped` e não alerta (a disponibilidade global ligada é estado decidido). **Os 7 dias começam no `enabled_at` da
clínica piloto**, não na publicação.

## 3. Outros itens da ordem (sem dado de cliente)

| Item | Estado |
| --- | --- |
| Resend DEV | a chave existente em `RESEND_API_KEY_DEV` está bem formada e o Resend a recusa (02/12 05:54Z); por decisão do fundador, nenhuma chave nova. **EXISTING KEY: INVALID** |
| Sentry | token só de leitura; filtro `Environment = production` do alerta "Novo erro em produção" depende do painel. **PARTIAL** |
| Privacidade | comunicado e e-mail não enviados (dependem do TOTP e da conta do fundador). **15-DAY PERIOD: NOT STARTED** |
| Piloto | situação comercial da clínica piloto no registro privado; ativação depende do aceite, da elegibilidade e do GO |
