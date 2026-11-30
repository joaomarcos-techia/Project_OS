# Conclusão técnica do release TISS (30/11/2026, tarde) — PR #72

Nenhum valor de segredo aparece aqui: chaves só por SHA-256 curto (10 hex), URLs de banco nunca.

## 1. Estado lido (só leitura, 13:43–14:20Z)

| Item | Valor |
| --- | --- |
| `main` | `3312223a` → **`d475a3cd`** depois do merge do #73 (comercial; só a fixture do `plan-selection-form`) |
| `app.qoro.dev` | `dpl_A26WSLDX…` (`dc094dcf`), inalterado. O merge do #73 gerou só um build de Production em estágio (`dpl_95BrvjsQ`, sem domínio) |
| Production | PostgreSQL 17.6; ledger 169 (0168); `audit_events` com 112 gravações em 14 dias (máx. 8/min, todas por volta das 8h de Brasília); `hi_account_events` com 0; nenhuma transação aberta há mais de 30 s, nenhuma `idle in transaction` |
| DEV | ledger 173 (0172) |
| Variáveis da Production | nenhuma `TISS_*`; nenhuma `AUDIT_ANCHOR_SEAL_PRODUCTION_GO`; `AUDIT_ANCHOR_SEAL_ENABLED` existe (sensível, criada em 29/11). A rota do selo recusa na Production sem o GO (`awaiting_production_go`, testado em `route.test.ts`) |

## 2. Segredo de bypass dos Previews (P0)

| Passo | Resultado |
| --- | --- |
| Dono e consumidores | projeto Vercel `prj_GYB0…`; 1 segredo de automação (`675a14e4c5`, de 23/08, variável dos deploys); proteção "all_except_custom_domains" (o `app.qoro.dev` não usa bypass). Consumidores: runtime dos Previews (URL de callback de pagamento em `application-url.ts` e `payments/actions.ts`), variável homônima definida à mão (sensível, Preview), secret `PREVIEW_E2E_BYPASS` (`convenios-preview-e2e.yml`), operador da AbacatePay (lê da API e exige exatamente 1) e `.env.local` local |
| Exposição | nenhum commit em nenhuma ref contém a chave (`git log --all -S`). Cópias locais: `.env.local` principal, 2 transcripts de sessões anteriores, traces locais de 15/11 da frente de UI e 3 JSONs do meu scratchpad. Os artefatos públicos do workflow de Preview redigem o segredo (`preview-run.mjs`) |
| Base | sem chave → 302 (login da Vercel); com a antiga → 200 |
| Rotação (13:58Z) | nova `a481da3609`, gerada pela API oficial; marcada como variável dos deploys; variável homônima e secret do GitHub atualizados; `.env.local` principal trocado (1 ocorrência) |
| Transição | as duas valiam (200/200); depois, a antiga foi **revogada** |
| Prova | antiga → **302** nos Previews do TISS (`8e7uka1t9`) e do comercial (`es7fufhh3`); nova → 200; sem chave → 302 |
| Limpeza | a cópia local da antiga e os 3 JSONs do scratchpad foram apagados |
| Fica | Previews já construídos guardam a antiga no runtime: callback de pagamento num Preview antigo precisa de deploy novo. "Trusted Sources" (OIDC) foi avaliado e não cobre webhooks nem execução local |

## 3. Firewall `rate-limit-login` (versão 5 → 6, 14:20Z)

| Medida | Antes (versão 5: qualquer método em `/login*`) | Depois (versão 6: POST em `/login` e `/login/mfa`) |
| --- | --- | --- |
| 25 GETs na tela, Preview | **403 no 21º** | 30/30 com 200 |
| 25 GETs na tela, Production | — | 25/25 com 200 (só leitura) |
| 22 POSTs sem credencial, Preview | — | 20 com 405 (o app não processa) e **403 no 21º** (limite mantido) |
| Logins reais seguidos, mesma conta, **barra da Vercel ligada** | o 4º caía no 403 genérico | **5 seguidos em 42 s, nenhum 403**; a 6ª tentativa foi recusada pelo limitador do Qoro ("Muitas tentativas", 5 por e-mail em 15 min), lido em `login_attempts` do DEV |
| Limite | 20/min por IP, deny, todos os ambientes | igual |

- **Endpoint real:**
  - o login é a Server Action `loginAction` (POST em `/login` com `Next-Action`), e o "esqueci a senha" usa o
    mesmo caminho;
  - o MFA é POST em `/login/mfa`;
  - o `/login/validate` não existe no app: é ruído da barra da Vercel no Preview.
- **Proteções do backend inalteradas:**
  - limite duplo, de 10 por IP e 5 por e-mail em 15 min;
  - reserva na trilha `login_attempts`, que falha fechada;
  - métrica `auth.ratelimit.tripped`.
- **Reversão:** o corpo da versão 5 está guardado fora do repositório, e a versão também fica no histórico da
  Vercel.

## 4. Lock da 0171 e limites do migrador

- `scripts/migrate-session-limits.ts` (novo) é usado pelo `db:migrate:prod` e pelo `db:migrate:dev-limited`.
- Limites: `lock_timeout` 3 s, `statement_timeout` 60 s, `idle_in_transaction` 30 s e `transaction_timeout` 120 s.
- Unitários: 10.
- Ensaio no cluster descartável (`migrate-session-limits-db.ts`): 7 provas. A tabela está em
  `docs/convenios/liberacao-p15-8-p15-9.md` §0.1-b.

## 5. Trava das specs de Production e destino de banco

- Trava das trilhas: 28 testes, mais a prova 7 do ensaio no banco com as barreiras.
- `e2e/database-target.ts`, avaliado no `playwright.config.ts`: 5 testes. O `.env.local` real do notebook passa.
- As 22 specs `production-*` **não foram executadas**.

## 6. Datas administrativas no calendário da clínica

- `isAfterClinicToday` é chamado antes do recurso apresentado, do recebimento e do pedido e do recibo de
  cancelamento.
- Testes: unitários (SQL e ligação nos 4 pontos) e no harness de fuso, com 22h30 de 30/11, a virada de ano e
  Kiritimati/Pago Pago sob RLS.
- Sem migration: as guardas UTC do banco ficam como segunda camada.

## 7. CI

`0ebd9934`:
- Typecheck, Lint, `arch:check`, `arch:db-check`, `check:migrations` e os gates de observabilidade e registry
  verdes;
- **881/881 arquivos** de teste, ramos **61,00%** (piso 58);
- falhou só o gate do teste gerado do harness novo, incluído no commit seguinte.

O resultado do head final fica registrado no PR #72.
