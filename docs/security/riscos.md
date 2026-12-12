# Registro de risco — endurecimento local

Gerado por `pnpm exec tsx scripts/security/risk-doc.ts`. Fonte: `scripts/security/risk-register.ts`.

Cada linha é um risco que o trabalho local NÃO fechou. `pendente` significa que ninguém aceitou nada: a data é de reabrir o assunto, não de aprovação. Um aceite de verdade exige `status: aceito`, dono com nome e `validoAte` — e vence sozinho, por design.

Versão pública: situação, datas e equipe responsável. O diagnóstico e a prova de cada item ficam no acervo privado da equipe.

| Peso | Id                             | Status   | Dono                        | Registrado | Revisado   | Prazo                 | Risco                                                   | Evidência / como fechar                       |
| ---- | ------------------------------ | -------- | --------------------------- | ---------- | ---------- | --------------------- | ------------------------------------------------------- | --------------------------------------------- |
| 9.5  | `webhook-replay-persistido`    | pendente | Engenharia e QA             | 2026-09-10 | 2026-12-12 | revisar em 2026-12-13 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 9    | `ia-gemini-adversarial`        | pendente | QA e coordenação            | 2026-09-10 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 8    | `idor-http-dois-usuarios`      | pendente | QA                          | 2026-09-10 | 2026-12-12 | revisar em 2026-12-13 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 8    | `runtime-role-sem-bypassrls`   | pendente | Arquitetura                 | 2026-09-11 | 2026-12-12 | revisar em 2026-12-13 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 7    | `csrf-sessao-valida`           | pendente | QA                          | 2026-09-10 | 2026-12-12 | revisar em 2026-12-13 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 6.5  | `inventario-acesso-rotacao`    | pendente | Coordenação                 | 2026-09-10 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 6    | `auditoria-sem-hash-chain`     | pendente | Arquitetura e coordenação   | 2026-09-11 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 6    | `ci-supply-chain`              | pendente | Engenharia e arquitetura    | 2026-09-11 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 6    | `deployment-protection-vercel` | pendente | Administração e arquitetura | 2026-09-11 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 6    | `sentry-regiao-retencao`       | pendente | Administração               | 2026-09-10 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 5    | `lgpd-registro-tratamento`     | pendente | Coordenação e arquitetura   | 2026-09-10 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 3    | `csp-nonce-inline-script`      | pendente | Engenharia e QA             | 2026-09-10 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 3    | `dmarc-inerte`                 | pendente | Administração e produto     | 2026-09-11 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 2    | `ia-teto-custo-corrida`        | pendente | Engenharia e produto        | 2026-09-10 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 2    | `mfa-contas-operacionais`      | pendente | Coordenação                 | 2026-09-11 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |
| 2    | `spf-apex-ausente`             | pendente | Administração               | 2026-09-11 | 2026-12-10 | revisar em 2026-12-14 | Em acompanhamento. Detalhe no acervo privado da equipe. | Critério e prova no acervo privado da equipe. |

## Encerrados

| Id                            | Registrado | Prazo original | Encerrado  | Risco original                                       | Fundamento                                            | Prova                                                                                                                         |
| ----------------------------- | ---------- | -------------- | ---------- | ---------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `trilha-plataforma-alteravel` | 2026-11-16 | 2026-12-09     | 2026-12-10 | Item encerrado. Detalhe no acervo privado da equipe. | Critério de fechamento cumprido, sem aceite de risco. | evidence/local-2026-12-01/release-tiss/05-prepost-post.json, evidence/local-2026-12-01/pos-release/01-banco-estabilidade.json |
