# Evidências de 30/11/2026 (noite): S6-A, data da resposta ao recurso, release 0169–0174

Leituras **só de leitura** (`BEGIN READ ONLY`, sem SET de sessão), agregadas. Nenhum número de conselho, nome, CPF,
e-mail, hash de senha ou id sai destes arquivos. Os scripts leem a URL do `.env.local` em tempo de execução e
conferem o ref do projeto antes de conectar.

| Arquivo | O que prova |
| --- | --- |
| `precheck-readonly.json` (`s6a-precheck-readonly.mjs`) | DEV e Production em PG 17.6; ledger 173 e 169; perfis TISS (DEV 29 em 25 clínicas, Production 0); **0 grupos de registro de conselho repetido** pela mesma normalização da 0173 (ela aplica sem abortar); recursos respondidos (DEV 9, Production 0), nenhum com data futura nem anterior ao envio; 0173 e 0174 ausentes nos dois bancos |
| `e5-hash-params-readonly.json` (`e5-hash-params-readonly.mjs`) | S9-E5: senhas do Supabase Auth em bcrypt `$2a$` com custo 10 e 60 caracteres (77 contas no DEV, 20 na Production); 1 conta sem senha no DEV (convite/OTP); nenhum algoritmo legado. Só a contagem por identificador, custo e tamanho |
| `prod-inert-readonly.json` (`prod-inert-readonly.mjs`) | Production inerte para o TISS: nenhuma linha de módulo por clínica, `convenios.available` ausente (o código lê ausente como desligado), 0 guias |

Nada foi escrito no DEV nem na Production nesta rodada até o registro abaixo.

## Aplicação da 0173–0174 no DEV (30/11, 21:42–21:44 UTC), depois do CI verde do PR #75 (`8e88eeed`)

Autorizada pelo GO de migration adicional no DEV do prompt de 30/11 (noite). Caminho: `db-migrate-dev-limited.ts`
(lock 2 s, instrução 60 s, transação 180 s), conexão única no pooler de sessão.

| Passo | Resultado | Arquivo |
| --- | --- | --- |
| Pré-voo (só leitura) | 5/5: ledger 173, objetos ausentes, 0 conselhos repetidos, nenhuma transação longa, nenhum lock nas tabelas-alvo | `dev-0173-0174/pre-0173-0174.json` |
| Backup proporcional | 5/5: estrutura de `public` e `drizzle` e o ledger (sem dados), guardado só no scratchpad | `dev-0173-0174/backup-manifest.json` |
| Ensaio a seco | composição ok; pendentes exatamente 0173 e 0174 | `dev-0173-0174/apply-0173-0174-dry-run.log` |
| Aplicação | 173 → 175 em 7,3 s; composição depois ok; observador: 0 sessões esperando lock | `dev-0173-0174/apply-0173-0174-apply.log`, `...-observer.json` |
| Pós-voo | ledger 175 com os hashes dos arquivos; objetos presentes; RLS forçada sem política; `anon` e `authenticated` sem acesso; tabela vazia; contagens de perfis TISS e recursos iguais; CPF em claro recusado (CHECK) e resposta no futuro recusada (gatilho), numa transação revertida | `dev-0173-0174/post-0173-0174.json` |
| Privilégios reais | o script de pós-voo esperava o `service_role` sem DELETE, e essa expectativa estava errada. O `service_role`, o `postgres` e o `qoro_runtime` herdam privilégios do padrão do Supabase, igual à `auth_password_history` (0170). O `qoro_runtime` (sem `BYPASSRLS`) é bloqueado pela RLS: com uma linha presente vê 0, UPDATE/DELETE afetam 0 e o INSERT é recusado. Tudo revertido | `dev-0173-0174/grants-readonly.txt`, `dev-0173-0174/runtime-rls-check.json` |

A Production não recebeu nada: a DDL do release depende do GO escrito do fundador e do gate de backup (decisão B).
