# Piloto interno do TISS com dados sintéticos (pacote; 01/12/2026)

**Decisão do fundador (01/12):** validar o sistema por dentro, sem contato com a ANS, operadoras, clínicas externas ou
outras pessoas.

- **INTERNAL TISS PILOT PACKAGE: READY.**
- **EXTERNAL OPERATOR HOMOLOGATION: NOT PERFORMED** (B5 bloqueado ou adiado).

Validação interna não é homologação de operadora nem resposta da ANS.

## 1. Onde roda (nenhum ambiente toca a Production)

| Ambiente | O que é | Restrições |
| --- | --- | --- |
| **CI oficial** (`ci.yml`, Test + coverage gate) | 45 harnesses de Postgres descartável no próprio runner, a cada push e PR | sem segredo, sem banco compartilhado, sem rede de pagamento ou operadora |
| **Workflow sintético** (`convenios-synthetic-db.yml`) | os harnesses longos de Convênios (SP/SADT, conector stub, P8.4, reemissão, credenciais, desempenho) | idem; disparo manual (`workflow_dispatch`) acrescentado em 01/12 para rodar sobre a `main` |
| **Corpus TISS na Voa** (`convenios-voa-tiss.yml`) | validador independente de terceiros (Apache-2.0), offline | rede bloqueada antes de importar a biblioteca |
| **Preview do DEV** (`convenios-preview-e2e.yml`) | navegador real com contas sintéticas `e2e-hi-*` no banco do DEV | bypass de automação; relé com lista fechada; nenhum dado de produção |

Conector com operadora: só contra a **operadora stub** do harness. Nenhuma credencial real. O registro de operadoras
homologadas da Production é vazio no código (`PRODUCTION_HOMOLOGATIONS`).

## 2. Cobertura do piloto (item → prova sintética)

Resultado no SHA da Production (`48a38a94`):
- CI oficial run 46566775159: verde (9.525 testes, harnesses incluídos);
- Voa run 46626389245, em 01/12 10:25Z: 38/38.

Os itens marcados "WS" rodam no workflow sintético: rodada 46630513651, em 01/12, sobre o código da Production
(§4).

| Item | Prova | Onde |
| --- | --- | --- |
| Operadora simulada, plano, contrato | `health-insurance-config-db`, `-clinic-db`, `-contract-import-db`, `-credentials-db` (código de prestador) | CI |
| Beneficiário e carteirinha sintéticos | `health-insurance-coverage-db`; estados da cobertura `-coverage-states-db` | CI; WS |
| Autorização simulada | `health-insurance-authorization-db`, `-authorization-alerts-db`, `-receipt-upload-db`; série recorrente `-series-authorization-db` | CI; WS |
| SP/SADT | `health-insurance-sadt-db` (solicitação, automação, indicação clínica × D24) | WS |
| Guia (Consulta e SP/SADT) | `-guide-issuance-db`, `-guides-db`, `-guide-service-db`, `-guide-scope-db`, `-consulta-overrides-db`, `-guide-cancellation-db`; reemissão `-guide-reissue-db` | CI; WS |
| Lote | `health-insurance-batches-db`, `-concurrency-db` | CI |
| XML, XSD e hash | `tiss/xml/xml.test.ts`, `xsd-validator.test.ts`, `xsd-engine.test.ts`, `hash-verify.test.ts`, `self-check.test.ts`; validadores de Consulta, SP/SADT e lote; corpus independente na Voa | CI; Voa |
| Protocolo simulado | envio pelo conector contra a operadora stub (`-batch-connector-db`): aceito uma vez, recusa, webservice fora, sem reenvio automático; protocolo manual em `-batches-db` | WS; CI |
| Demonstrativo | `health-insurance-statement-import-db` | CI |
| Glosa, recurso e resposta | `-glosses-payments-db` (inclui a prova 17: resposta no calendário da clínica, 0174), `-appeal-xml-db` | CI |
| Coparticipação | `health-insurance-copay-charge-db`; Asaas **sandbox** no Preview (`convenios-copay-sandbox-preview.spec.ts`) | CI; Preview |
| Recebimento simulado | `-glosses-payments-db` (pagamento da operadora), `-billing-reconcile-db`, `-ledger-bridge-db`, `hi-r38-ledger-equivalence-db` | CI |
| Repasse simulado | `health-insurance-payout-db` (cancelamento com repasse, revisão humana) | CI |
| Relatório | `health-insurance-report-db` (somas contra o livro) | CI |
| Auditoria | `audit-trails-append-only-db`, `audit-anchor-db`, `migration-final-order-db` (um verificador nas duas trilhas) | CI |
| Bloqueios (trial, plano, módulo, permissão, isolamento) | `-premium-gate-db`, `-module-switch-db`, `-module-switch-triggers-db`, `-permission-matrix-db`, `-platform-db`, `-tenant-isolation-db` (todas as tabelas do módulo) | CI |
| Identidade e senha (S6-A, S4) | `user-identity-documents-db`, `auth-password-history-db` | CI |
| Retenção (B6 técnico) | `health-insurance-retention-db` (portão de descarte desligado), `login-attempts-retention-db` (Marco Civil) | CI |

**Fora do alcance do sintético, por definição:** troca real com operadora (B5), conferência do lote com o portal da
operadora, demonstrativo real e jornada de uma clínica real. Isso é P15.8/P15.9 e B5.

## 3. Próximas rodadas (sem custo novo; nenhuma toca a Production)

1. **Workflow sintético sobre a `main`:** disparo manual depois do merge do PR do pós-release
   (`gh workflow run convenios-synthetic-db.yml --ref main`).
2. **E2E autenticado no Preview, no SHA da Production:** os specs de Convênios (P7.5, estados da guia, P8.4,
   configuração, interruptor P1.13 e varredura de UI) rodaram até 25/11 no #55. Para repetir no `48a38a94`:
   - Preview da branch com o código da `main`;
   - fixture do DEV preparada **antes** do pedido (os setups trocam as senhas das contas `e2e-hi-*`);
   - relé local ligado durante a rodada;
   - `e2e/preview-run.json` com os grupos.

   O que isso custa: um build de Preview, minutos do Actions (repositório público, sem custo) e gravações sintéticas
   no DEV. Não exige autorização nova (GO de testes sintéticos de 01/12), mas exige uma sessão dedicada, com o relé
   ativo do começo ao fim.

## 4. Registro de execuções do pacote

| Data (UTC) | Rodada | SHA | Resultado |
| --- | --- | --- | --- |
| 01/12 03:12–03:25 | CI oficial da `main` (run 46566775159) | `48a38a94` | verde: 886 arquivos, 9.525 testes (3 skips preexistentes), 45 harnesses, E2E público 48/48 |
| 01/12 10:25 | Corpus TISS na Voa (run 46626389245) | `48a38a94` | 38/38: XSD, hash do epílogo e regras iguais ao gravado |
| 30/11 12:41 | Workflow sintético (run 46421101727) | `760630a2` (#72) | verde |
| 01/12 10:50–11:04 | Workflow sintético por disparo manual (run 46630513651) | `45413f7c` (código da Production + monitor) | **verde, 46 etapas**: conector stub 7/7, P8.4 28/28, reemissão 14/14, cancelamento na operadora 10/10, credenciais 6/6, interruptor 4/4 + gatilhos, S6-A 9/9, S4 7/7, S5 11/11, desempenho 7/7, entre outras |
