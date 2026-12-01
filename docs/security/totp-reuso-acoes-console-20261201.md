# Reuso do código TOTP nas ações privilegiadas do console (01/12/2026)

**Defeito confirmado e corrigido neste PR.** O mesmo código do autenticador autorizava mais de uma ação
privilegiada enquanto valia (~90 s), apesar de a regra das ações ser "código a cada uso".

## 1. Causa

O Supabase (GoTrue) recusa só o reuso do **mesmo challenge**. As actions chamam `challengeAndVerify`, que cria um
challenge novo a cada chamada; o GoTrue valida o código contra a janela atual com tolerância de ±1 passo de 30 s e não
guarda o passo já usado.

| Prova | Resultado |
| --- | --- |
| Código-fonte do GoTrue (`internal/api/mfa.go`, `verifyTOTPFactor`) | sem comparação com código ou passo anterior; só `challenge.VerifiedAt` por challenge |
| **Supabase real de DEV**, conta sintética de super admin do E2E, 01/12 14:59Z | 1º verify: aceito; **2º verify com o mesmo código, challenge novo: aceito**; AAL2; logout (`evidence/local-2026-12-01/totp-reuso/01-dev-gotrue.json`) |
| Código da `main` antes da correção, provedor simulado igual ao GoTrue | impersonate: **2 sessões** (duas clínicas) com um código; revisão do AbacatePay: **2 autorizações** com um código (`02-repro-codigo-anterior.txt`) |

O comentário do E2E `admin-superadmin-journey.spec.ts` dizia que o Supabase recusa o reenvio; a reprodução mostra o
contrário. O comentário foi corrigido (o E2E já usava um código novo a cada passo, então não muda de comportamento).

## 2. Ações afetadas

| Ação | Antes | Depois |
| --- | --- | --- |
| Disponibilidade de Convênios e módulo por clínica | corrigido no PR #80 | — |
| **Iniciar impersonate** (`startImpersonationAction`) | o mesmo código abria outro impersonate, inclusive em outra clínica | recusado: "Este código do autenticador já foi usado" |
| **Autorizar reprocessamento na revisão do AbacatePay** (`replayAbacatePayReviewAction`) | o mesmo código autorizava outra leitura (o limite de 3 por evento em 24 h e a prova financeira continuavam valendo) | recusado antes de qualquer gravação |
| MFA do login (`/login/mfa`) | o mesmo código serve a duas sessões enquanto vale | **não alterado**: é autenticação, não ação privilegiada; travá-la exige guardar o passo por usuário fora de `super_admin_actions`. Risco residual registrado |
| Cadastro do autenticador (`verifyTotpEnroll`) | challenge próprio da inscrição | não se aplica |

## 3. Correção

A mesma trava do PR #80 (`src/lib/auth/step-up-replay.ts`), sem DDL:

1. depois que o Supabase aceita o código, a action calcula a referência (HMAC de usuário, fator e código, com chave
   derivada do segredo do servidor; o código não é gravado);
2. na transação da ação (`superAdminAction`), `claimStepUpTx` pega um advisory lock por super admin e recusa se a
   referência já está em `super_admin_actions` desse usuário nos últimos 5 minutos;
3. a referência vai no payload (`step_up_ref`) do registro da própria ação.

Concorrência: duas submissões simultâneas do mesmo código serializam no lock; a segunda vê a primeira e é recusada
(provado no banco descartável, `health-insurance-platform-db.ts` prova 10). AAL2 continua exigida pelo guard antes de
tudo. A recusa não grava nada: a transação desfaz.

## 4. Testes

- `src/app/(admin)/admin/actions/step-up-reuse.test.ts`: impersonate e revisão do AbacatePay com o provedor aceitando o
  mesmo código. O mesmo código é recusado (inclusive em outra clínica ou outro evento), um código novo passa, a reserva
  vem antes da sessão ou da autorização, a referência vai para `super_admin_actions`, e um código inválido no provedor
  não reserva nada.
- `abacatepay-review.test.ts`: os 21 testes existentes, com a trava liberada.
- Primitiva: `src/lib/auth/step-up-replay.test.ts` e provas 9–11 do banco descartável (PR #80).

Nenhum dado financeiro real foi tocado; a revisão do AbacatePay foi exercitada só com dados sintéticos e mocks.
