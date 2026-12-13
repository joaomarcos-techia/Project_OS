# Portal do parceiro: um login de banco por conta (C9)

Cada conta de parceiro conecta ao banco com o SEU login (`qoro_p_<32 hex>`), criado pela aplicação no
aceite do convite. O banco sabe quem é a conta pela conexão (`session_user`), não por parâmetro. A decisão é
do proprietário (plano R-C, `ORI-01R-C-PLANO.md` §§1-2); a migration é a 0178.

## O que existe

| Peça | O que é |
| --- | --- |
| `qoro_partner` | grupo sem login. Modelo de usuário da URL e dono da permissão `EXECUTE` em `partner_api.*`. |
| `qoro_p_<hex>` | um login por conta: `NOINHERIT`, `CONNECTION LIMIT 2`, `statement_timeout` 5 s, `lock_timeout` 2 s, `idle_in_transaction_session_timeout` 15 s, `transaction_timeout` 10 s, `search_path` vazio. |
| `partner_internal.partner_logins` | mapa login → conta (RLS). Sem linha no mapa, o login não enxerga nada. |
| `partner_api.*` | `identidade`, `acessos`, `perfil_de_equipe`, `financeiro_mes`. `SECURITY DEFINER` (dono `qoro_partner_definer`), sem parâmetro de usuário. |
| `qoro_partner_guard` / `qoro_partner_provisioner` | encerram sessões e criam/desligam logins (só o servidor chama). |

O login não lê tabela alguma, não troca de papel, não encerra sessão de outro login e não executa nada fora
de `partner_api`. A flag `parceiros` é lida no banco, na mesma chamada, sem cache.

## Variáveis do servidor (nunca no repositório, em chat ou em arquivo versionado)

- `DATABASE_URL_PARTNER`: MODELO da URL. Usuário `qoro_partner` (no pooler, `qoro_partner.<ref>`), host e
  porta do banco, SEM senha. Em produção, Transaction Pooler (6543). A validação de ambiente recusa: outro
  usuário, senha na URL, e o mesmo usuário de `DATABASE_URL`/`DATABASE_URL_RUNTIME`.
- `PARTNER_LOGIN_SECRET`: segredo do servidor (mínimo 32 caracteres), guardado no cofre do ambiente. A senha
  de cada login é `HMAC-SHA256(PARTNER_LOGIN_SECRET, nome do login)` em base64url; ela nunca é gravada. Ao
  banco só chega o verificador SCRAM, nunca a senha.

Sem uma das duas variáveis o portal falha fechado: nenhum vínculo e nenhuma leitura, com o evento
`partner_pool_unavailable` no log. Não há fallback para `dbAdmin` nem para o pool runtime. O aceite de convite
também falha fechado (não cria conta sem login).

## Ativação (por ambiente)

1. Aplicar a 0178. Exige um papel migrador com `CREATEROLE`; ele fica só com a opção administrativa do
   próprio criador nos papéis novos (sem `SET` nem `INHERIT`).
2. Cadastrar `PARTNER_LOGIN_SECRET` (valor aleatório de 32 bytes ou mais) no cofre e `DATABASE_URL_PARTNER`
   (modelo, sem senha) no ambiente.
3. Nada mais: o login de cada conta nasce no aceite do convite (`provisionPartnerLogin`: reserva o papel sem
   senha, deriva a senha, grava o verificador). O nome do login fica em `app_metadata.qoro_partner.login`.

## Como o portal conecta

`getDbPartner(login, userId)` abre UM cliente por conta (uma conexão, ociosa fecha em 5 s; no máximo 25
contas abertas por processo) e, na primeira conexão, confere no banco: o login é o esperado e membro de
`qoro_partner`, não tem atributo privilegiado, os limites estão no teto e `partner_api.identidade()` devolve a
conta autenticada. Qualquer divergência fecha a conexão e o portal responde sem dados.

## Revogar

A revogação do vínculo sozinha já fecha o acesso aos dados: o banco confere o vínculo ativo a cada chamada.
Além disso o login é recolhido:

- **Quando:** depois de `revogar` e de `substituir` (`partner-seats.ts`), já com a retirada confirmada, e no cron
  diário `invites-cleanup`, que repete o que tiver falhado.
- **Quem perde o login:** só a conta sem nenhum vínculo ativo ou suspenso (`partner_internal.login_recolhe`, a
  regra fica no banco). Quem ainda atende outra clínica, ou está só suspenso, continua com ele.
- **Efeito:** o login perde o `LOGIN`, sai do grupo, o mapa marca "desligado" e as sessões abertas são
  encerradas. O portal trata a entrada recusada como "sem acesso". Um convite novo aceito reativa o mesmo login.
- **Falha:** a retirada não é desfeita; fica o evento `identity.partner_seats.login_retire_failed`.
- **Nome do login que ficou na conta** (API do Auth e SQL recusando a limpeza): o banco já recusa o login. Cada
  instância tenta uma vez, reconhece a recusa definitiva (28000, 28P01 ou "There is no user" do pooler) e não
  tenta mais enquanto `app_metadata.qoro_partner.grant` for o mesmo. Uma conexão que já estava aberta pode cair
  antes (falha passageira), e então há mais uma tentativa depois de 60 s. Cada aceite novo troca o `grant` e
  libera todas as instâncias. Falha passageira (rede, prazo, queda) continua sendo repetida após 60 s.
  Instância nova (partida a frio) tenta uma vez. O texto do pooler foi conferido no Supavisor 2.7.4 local.
- **Aceite interrompido:** a conta só é marcada (`login`, `grant` e o convite em `accepted`) depois que o banco
  aceita o vínculo e o login é provisionado. Se algo falhar no meio, a tela volta a pedir a confirmação para
  aquele convite, e repetir conclui. Recusa do banco não altera a marca. `accepted` guarda os últimos 10
  convites concluídos; conta marcada antes dele vê a confirmação uma vez.

Para desligar uma conta à força, independentemente dos vínculos: `deprovisionPartnerLogin`
(`partner_internal.login_desliga`).

## Girar `PARTNER_LOGIN_SECRET`

A senha é derivada, então trocar o segredo invalida todos os logins. Procedimento: reprovisionar cada conta com
o novo segredo (`provisionPartnerLogin` reativa o papel existente com o novo verificador). Planeje a troca como
manutenção; há janela em que a conta não conecta. Faça um redeploy DEPOIS de reprovisionar: uma instância que
tentou com o segredo novo antes da troca no banco guarda a recusa até reiniciar.

## Reversão

Remover `DATABASE_URL_PARTNER` ou `PARTNER_LOGIN_SECRET` fecha o portal (sem vínculos). A migration só cria
objetos novos: reverter é desligar os logins (`login_desliga`), `DROP SCHEMA partner_api CASCADE`, remover os
papéis `qoro_p_*` e depois os de grupo, nesta ordem, depois de retirar as variáveis.

## Prova

- `scripts/security/partner-api-db.ts`: 18 provas em PostgreSQL descartável com autenticação por senha
  (dois logins independentes, terceiro login errado recusado, a senha de um não abre o outro, o login não lê
  tabela nem encerra sessão alheia, limites, desligamento e recolhimento, 0178 sem superusuário).
- `scripts/security/partner-seats-db.ts`: suspender mantém o login e revogar o último vínculo o recolhe, pelo
  código do produto.
- `scripts/security/partner-api-plan.ts`: massa MS-EVOL-2 (`--ruido` e `--indice-cobertura` são sensibilidade),
  equivalência com a leitura da equipe, tempos e planos reais medidos PELO LOGIN do parceiro.
- `src/app/(app)/parceiro/portal-isolation.test.tsx`: a rota não importa `dbAdmin`, `readAuthoritativeProfile`
  nem o cache da flag.

## Fora desta entrega

Portão, corte, monitor, agregados e pedidos do contrato S-01 (T-ORI-03/S-02) não foram portados.
