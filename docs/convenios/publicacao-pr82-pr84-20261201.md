# Publicação do aviso de CPF (#82) e da trava de TOTP (#84), 01/12/2026

**GO do fundador (01/12, depois do relatório da tarde):** "pode dar go em prod", para o item 3 do relatório (merge
do #84 e promoção que publica o #82 e o #84). A publicação da Política (item 2, landing_page #8) **não** fez parte
deste GO: depende da decisão do fundador sobre o aviso de 15 dias.

## 1. Merge e composição

| Item | Valor |
| --- | --- |
| #84 | head `e5a1041d` (CI verde, sem conflito) → merge `37fa6dbf`, 15:53:08Z; árvore idêntica ao head testado |
| CI da `main` no `37fa6dbf` | run 46684473690 verde |
| Composição `d3801139` → `37fa6dbf` | runtime: actions de impersonate e revisão do AbacatePay (trava de reuso do TOTP), `/admin/documento` e a configuração de Convênios (aviso de CPF; a configuração só aparece em clínica com Convênios, hoje nenhuma), o componente do aviso, um comentário do serviço da S6-A; resto: testes, documentação, evidência, script de leitura do Sentry e comentário de E2E. **Nenhuma migration**, nada de billing, webhook, middleware ou login |
| PR #76 (0175) | aberto (head `edc57a52`), fora da `main`; 0175 não aplicada |

## 2. Gates e promoção

| Gate | Resultado |
| --- | --- |
| Build | `dpl_3KCRak7koz9iHKMYYQZNEtLkZj4Y` (`37fa6dbf`), `READY`, em estágio |
| Variáveis | só `RESEND_API_KEY` do Preview mudou em 01/12; nenhuma `TISS_*`, nenhum GO da S5 |
| Atribuição de domínio | `autoAssignCustomDomains=false` |
| Smoke do candidato | login e cadastro 200; privadas → `/login`; health sem credencial 401; health e profundo 200 com tudo `ok`; Auth Hook 200 |
| Ledger | 175, até 0174 |
| Reversão | `dpl_AVowYodkBaohuDJBR5qFD51nWEZ4` (`d3801139`), mesmo schema |

**Promoção manual: 16:04:25Z.** `app.qoro.dev`: `dpl_AVow…` (`d3801139`) → **`dpl_3KCRak7koz9iHKMYYQZNEtLkZj4Y`
(`37fa6dbf`)**.

## 3. Pós-voo

| Verificação | Resultado |
| --- | --- |
| Domínio e SHA | `dpl_3KCR…`, `37fa6dbf` |
| Smoke do domínio (16:04Z) | igual ao do candidato |
| Banco (16:04Z) | ledger 175; `platform_settings` vazio (interruptor **desligado**); 0 clínicas com Convênios; 0 guias, lotes e documentos de usuário; 0 ações de super admin; financeiro inalterado; 0 locks |
| Monitor do piloto (16:05Z) | saída 0 |
| Sentry (13:49Z–16:05Z) | 0 erro de Production (`scripts/ops/sentry-production-read.ts`, saída 0) |
| Crons e logs depois das 16:15Z | ver §4 |

## 4. Segunda leitura (16:17–16:18Z)

10 crons com `success` no build novo; outbox com 10 processados e 0 falhas; financeiro inalterado; interruptor
desligado; 0 locks; logs do build novo desde 16:04:25Z: 0 linhas 5xx, de erro ou de aviso; Sentry de 16:04:25Z a
16:18Z: 0 erro de Production. Domínio ainda em `dpl_3KCR…`.

## 5. O que muda para quem usa

- **Super admin:** o mesmo código do autenticador não serve mais para dois impersonates nem para duas autorizações de
  reprocessamento do AbacatePay; a tela pede o próximo código. Em `/admin/documento`, o aviso de coleta aparece antes
  do campo.
- **Clínicas:** nada muda hoje. O aviso de CPF só aparece em Convênios › Configuração, que nenhuma clínica tem ligado.
- **Coleta real de CPF de usuário:** continua condicionada à Política corrigida publicada (landing_page #8).
