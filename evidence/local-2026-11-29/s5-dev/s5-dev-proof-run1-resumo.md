# S5 — prova operacional no DEV, execução 1 (29/11/2026 17:35:54 UTC, código `4577c212` + script novo)

Saída da 1ª execução de `scripts/ops/audit-seal-dev-proof.ts`, transcrita das linhas impressas (a saída completa da
2ª execução está em `s5-dev-proof-run2.txt`). Ambiente: DEV `pqhkirrszzpwezdaqrai`, bucket `audit-seals`.

- **selo_diario:** `{"status":"sealed","day":"2026-11-28","days":1,"tokens":2,"tsaFailures":[],"copyFailed":false,"divergences":[]}`
- **segunda_copia_email:** Resend (DEV) aceitou o envio, id `01a22860-dcff-7991-b40b-0936a4411135`, para o destino
  configurado em `AUDIT_SEAL_COPY_TO`. A API não informa a entrega: a chegada da cópia precisa ser confirmada por quem
  recebe.
- **carimbos:** DigiCert SHA256 RSA4096 Timestamp Responder 2026 1 e Sectigo Public Time Stamping Signer R37, os dois
  com `genTime` 2026-11-29T17:36:04Z, conferidos de novo depois da leitura de volta.
- **resumo selado:** `12abbdbad40a0af7585508027879161af510907b404bc74eed5b4c03ce534037`
  (`clinic_audit` cabeça `944e417e…`, `platform_audit` cabeça `1d6ac01f…`, dia 2026-11-28).
- 21 provas PASS. 1 FAIL foi da **expectativa do script**: o bucket inexistente não faz a listagem falhar (a lista
  vem vazia) e a execução termina em `failed/store`, sem selar nem enviar. O check foi corrigido para aceitar as duas
  formas de falha segura. Na 2ª execução deu **21/21 PASS**.
- Prova de limpeza: 3 objetos de `proof/2026-11-29-1334b440/` apagados pela chave administrativa.
