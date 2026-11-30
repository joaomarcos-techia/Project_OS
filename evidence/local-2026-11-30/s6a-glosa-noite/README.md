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

## Aplicação da 0173–0174 no DEV

Só depois do CI verde do PR, com o migrador limitado (`db-migrate-dev-limited.ts`, lock 2 s). Ver o comentário final
do PR para o resultado. A Production não recebe nada: a DDL do release depende do GO escrito do fundador.
