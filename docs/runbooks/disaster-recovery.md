# Recuperação de banco — Qoro

## Estado para o release comercial integrado — 29/11/2026

O código comercial do PR #68 já está em `main` (`409b02e0`), porém apenas em deployment Production **não promovido**. O domínio público continua no hotfix anterior. A existência de oito backups físicos `COMPLETED` foi conferida por metadados; nenhuma cópia física atual foi restaurada neste ciclo. O inventário corrente contém **seis buckets e 42 objetos**, mas seus bytes não possuem cópia independente atual comprovada. O drill de Storage de 29/10 é uma prova histórica daquele snapshot. **Backup listado: verificado; recuperação física atual e recuperação atual de Storage: não verificadas.** Essas lacunas impedem a migration 0160–0168 e a promoção do novo deployment sob os critérios do release aprovado. O procedimento abaixo permanece a base para uma janela futura em destino protegido, sem expor dados em GitHub ou no notebook.

## Inventário e decisão de recuperação — 29/11/2026

Consulta somente leitura de `qoro-prod`: oito backups físicos `COMPLETED` de 22 a 29/11, último às **09:13:24 UTC de 29/11**; PITR desabilitado. Para o plano Pro registrado anteriormente, a [Supabase documenta acesso aos últimos sete dias de backups diários](https://supabase.com/docs/guides/platform/backups); oito datas inclusivas na listagem não comprovam retenção contratual superior. A existência do backup está verificada, mas seu restore, RPO e RTO atuais não foram medidos. O workflow `db-backup.yml` está `disabled_manually`; a listagem atual de 102 artefatos GitHub não contém nome de backup/dump. Isso não prova que não houve exposição anterior, nem cria uma cópia independente. Não iniciar nova rotina com dados reais em Actions enquanto o repositório estiver público.

Inventário de **metadados** de Storage, sem listar nomes nem baixar conteúdo:

| Bucket | Objetos | Acesso configurado | Uso observado no código | Recuperação necessária |
| --- | ---: | --- | --- | --- |
| `admin-exports` | 0 | Privado | Exportações administrativas por URL assinada | Recriar bucket/configuração; nenhum byte atual |
| `audit-seals` | 0 | Privado | Nenhuma referência operacional encontrada nesta revisão | Recriar bucket/configuração; confirmar proprietário antes de descontinuar |
| `clinic-logos` | 3 PNG | Público | Logotipos de clínica | Restaurar bytes, visibilidade e limite de 5 MiB/tipos de imagem |
| `clinical-pdfs` | 36 PDF | Privado | Documentos clínicos por URL assinada | Restaurar bytes cifrados e verificar acesso restrito |
| `lgpd-exports` | 2 JSON/PDF | Privado | Exportações LGPD por URL assinada | Restaurar bytes cifrados e verificar acesso restrito |
| `logo_qoro` | 1 PNG | Público | Logotipo em templates de e-mail | Restaurar byte e leitura pública |

Leitura agregada de 29/11: `clinic-logos` ocupa 1.768.790 bytes; `clinical-pdfs`, 102.622 bytes; `lgpd-exports`, 3.453 bytes; `logo_qoro`, 676.512 bytes. Os seis buckets somam **42 objetos e 2.551.377 bytes**; `admin-exports` e `audit-seals` estão vazios. São tamanhos dos metadados atuais, não hashes dos bytes nem prova de cópia. A contagem de cinco buckets no pedido de release ficou desatualizada.

`storage.buckets` e `storage.objects` têm RLS habilitado; a consulta a `pg_policies` não retornou policies nessas duas tabelas. O servidor usa cliente administrativo e URLs assinadas para os buckets privados. A leitura de metadados não equivale a um novo teste externo de autorização por identidade. O backup físico do banco contém metadados do Storage, **não os 42 corpos dos arquivos**. Os limites e MIME permitidos dos buckets devem ser recriados pela API, junto das permissões; não restaurar com `INSERT` direto em `storage.objects`.

O [drill real de 29/10](#drill-real-de-storage--29102026) restaurou os cinco buckets e 42 objetos daquela data em contêineres isolados e conferiu hashes e acesso público/privado. O arquivo cifrado e a chave DPAPI ainda existem neste host; o `manifest.enc` manteve SHA256 `043A66F68862FF974A654A7E010415F86EB4C7A811041C23A606AA31E17C077C`. Essa é **prova histórica daquele snapshot**, sem cópia independente do perfil Windows e sem prova dos bytes atuais. Não repetir o drill com dados reais neste notebook. O helper de backup de Storage e o teste sintético já estão documentados abaixo; não constituem rotina atual.

Para completar o gate de recuperação em uma única janela futura: aprovar destino protegido isolado e custódia da chave independente do host; obter antes da operação o custo efetivo exibido pela Supabase; impedir jobs `pg_cron`, `pg_net`, webhooks e integrações financeiras copiados de operar contra serviços reais; autorizar especificamente a cópia dos dados reais; restaurar o backup físico em destino seguro; verificar schema, Auth, integridade e tempo; criar snapshot cifrado atual do Storage com o helper existente e restaurá-lo via API em destino isolado; conferir contagem, hash, visibilidade e acesso; registrar RPO/RTO medidos; descartar apenas os recursos dessa execução conforme retenção aprovada. A [restauração física para projeto novo](https://supabase.com/docs/guides/platform/clone-project) tem custo adicional e inicia jobs copiados automaticamente, portanto **não foi executada** sob a atual proibição de novos gastos e ausência de contenção comprovada. Nenhum restore real recente nem mutação em Production foi feito neste checkpoint.

## Decisão vigente — B1-B adiado com risco aceito, 16/11/2026

Classificação obrigatória: **DEFERRED / RISK ACCEPTED / NOT VERIFIED**. Não reabrir pedido de AWS/Linux/cofre para B1-B; não processar dados reais nem executar restore. O aceite não autoriza desativar a rotina atual, perder históricos ou ocultar falha atual de backup.

Revisão administrativa07:48UTC:7físicosCOMPLETED09–15/11,último2273462739 em15/11 09:14:14.727UTC;PITRoff,plano/retenção contratual não retornados. db-backup.yml ativo,agenda06UTC,último run43719455568 SUCCESS/artifact15/11 13:32:24UTC;30artifacts/retencão30dias,sete sucessos/uma falha entre8runs. Somente metadados: nenhum conteúdo/log/artifact aberto ou backup disparado. Agenda não garante horário efetivo nem RPO; houve atraso/falha de scheduler já documentados.

**BACKUP OPERACIONAL ATUAL: NÃO COMPROVADO para recuperação integral.** Continuidade do banco por metadados confirmada, com risco residual; SQL inclui public/auth, não bináriosStorage nem configAuthgerenciada. A prova sintética e a presença de backups não comprovam recuperação real/RTO. Substituto cifrado/alerta/retencão preparado, não ativado. Menor mitigação disponível agora: preservar cobertura existente, conferir status/freshness antes de DDL e interromper em falha atual; Storage/Auth exigem continuidade operacional própria, não coberta por este aceite de adiamento.

A proposta B3 pode usar revisão explícita de metadata gerenciada e do aceite, sem alegar restore/checksum de conteúdo. Exige observação≤30min,último físicoCOMPLETED≤26h,margem operacional nãoRPOcontratado,arquivo privado/hash e GO B3 separado. A via de backupcifrado/restoreestrito continua preservada. Procedimento de implantação/rollback somente no [checklist único de Gate B](../decoupling/asaas-to-abacatepay/GATE-B-DEPLOY-CONTROLADO.md#checkpoint-prevalente--reta-final-e-contenção-16112026).

## Continuidade prevalente — 16/11/2026

A anotação administrativa do check132455944005 esclareceu a falha43597806257: o GitHub não iniciou o job por pagamento recente da conta ou limite de gastos. Não distingue qual das duas causas; nenhum step de dump executou. Não foram baixados logs/artifacts reais. O workflow antigo continua ativo e inalterado: a nova orientação não permite removê-lo antes de comprovar/aprovar a continuidade substituta.

### Substituto recorrente implementado, não instalado

`scripts/recovery-scheduled-backup.ts` é um operador separado, sem dotenv/pool da aplicação. Linux protegido fora de Actions, identidade Production explícita, CA/verify-full/read-only, pg_dump real por stream para GPG AES256, segredo por FD3 e keyring temporário exclusivo. Diretório0700/cifra0600, lock de execução, interrupção/timeout, verificação autenticada/rodapé/hash e manifesto publicado atomicamente. Não mantém SQL em claro em arquivo. Retenção7dias, mínimo2 cópias verificadas; arquivos alheios não são candidatos. Manifesto não afirma cobertura de Storage binário/configuração gerenciada de Auth.

Templates em `ops/recovery`: backup diário09:30UTC, health horário (atraso26h ou hash inválido falha), OnFailure para notificação Sentry sanitizada. Credenciais via `LoadCredentialEncrypted`, nunca EnvironmentFile/argv: database-url, recovery-passphrase, database-ca e sentry-dsn. `recovery-backup-alert.ts` envia envelope oficial HTTPS com até3 tentativas e um mesmo event ID; 2xx comprova ingestão, não notificação recebida. Falha permanece não zero/journal sanitizado. Antes de instalar, validar versions/path Node/tsx, unit files, permissions e dependências no host designado.

**Ensaio somente sintético:** `scripts/security/scheduled-backup-db.ts` no runner Linux próprio, PostgreSQL real e conexão TLS, pg_dump/GPG/psql reais; restaura em segundo banco e compara UTF8, verifica lock, indisponibilidade, cancelamento real/sem parcial, adulteração, retenção/freshness. Resultados efetivos ficam na evidência da rodada. Nunca executar esse PostgreSQL no notebook ou usar credenciais Production na CI.

### Cutover futuro — pontos de parada

1. Aprovar host permanente ou agenda durável equivalente; VM de recuperação que será destruída não substitui a rotina diária. Definir região, proteção do volume/swap/hibernação, rede/TLS, responsável e custo total.
2. Guardar a chave recuperável também em cofre independente do host/TPM/perfil. `systemd-creds` cifrado só para a máquina não garante reconstrução em outro host. Não imprimir ou copiar segredos para chat/Git/Actions.
3. Revisar escopo, retenção e descarte; testar Storage e inventário Auth separadamente. Conferir plano/retenção gerenciada Supabase por acesso administrativo, sem inferir de oito backups.
4. Após autorização específica para dados reais, instalar/verificar units, criar uma cifra real no destino aprovado e comprovar restore/integridade/tempo e recuperação da chave. Testar cancelamento/retentativa com sintéticos, sem destruir backups históricos.
5. Comprovar execução agendada, health e recebimento do alerta no canal responsável; registrar primeiro/segundo backup saudáveis, RPO/RTO observados e rollback da rotina.
6. Somente após continuidade e aprovação documentadas, desabilitar o workflow antigo. Preservar artifacts/secrets históricos; sua remoção exige análise/autorização própria. Se falhar o cutover, manter a rotina anterior e tratar a falha, sem afirmar migração concluída.

B2-A já passou em16/11 somente catálogos/histórico com TLS direto verificado. Não equivale ao B1-B real, que continua BLOCKED por host/cofre/roles/tratamento de dados. Sem dados reais transferidos, backup Production gerado ou infraestrutura contratada nesta rodada.

## Auditoria efetiva da rotina antiga e plano de continuidade — 15/11

Consulta somente de metadados GitHub em16/11 01:01UTC (15/11 Brasília), sem logs/artefatos/dados/valores de secrets: workflow305661908 **active**, definição main idêntica à branch; agenda06:00UTC e workflow_dispatch. Repositório privado; YAML sem permissions explícitas, default_workflow_permissions=read; nenhum environment de aprovação no job. Nomes DATABASE_URL_PROD e BACKUP_PASSPHRASE presentes; não é leitura dos seus valores. Escopo: pg_dump de public/auth e demais schemas não excluídos; exclui storage/realtime/extensions/graphql/graphql_public/vault/supabase_functions/\_realtime/\_analytics/pgsodium/pgsodium_masks/pgbouncer. Inclui usuários Auth/hashes e dados clínicos/financeiros do banco; não inclui Storage binário, raiz Vault e todas as configurações gerenciadas.

**Execução efetiva comprovada por metadados, não só configuração:** oito runs recentes,7 success/1 failure. Último agendado [43719455568](https://github.com/joaomarcos-techia/Project_OS/actions/runs/43719455568),15/11 13:31:40–13:32:27UTC, success; artifact14163123648,921.422bytes, expira15/12 13:32:23UTC.14/11 run43597806257 failure, sem causa inferida pois logs não foram lidos. Trinta artifacts db-backup visíveis em metadados; nenhum baixado/decifrado. Intervalo de47h30 entre artifacts de13 e15/11; isso limita a cópia lógica independente, **não prova perda equivalente no backup físico diário**. Horário de cron não garante hora de execução observada. Sucesso do job/bytes não prova restaurabilidade.

O SQL passa por pipe ao GPG AES256; a cifra é artifact privado por30dias. O runner processa SQL em claro em memória e recebe credenciais reais, e a URL está em argv do pg_dump; o modo TLS configurado é require, não prova verify-full. Chave GPG fica em secret separado do artifact, mas ambos pertencem ao controle de acesso GitHub e não há prova de cofre independente atual. Falhas notificadas pelo GitHub não equivalem ao canal operacional de backup comprovado. **Desenho incompatível com a nova proibição de dados reais no Actions. Não foi executado, desabilitado ou modificado por esta rodada.** Não apagar os30 artifacts nem secrets sem autorização própria; outros usos de credenciais precisam ser avaliados antes de remoção.

### Substituição preparada, sem instalação ou ativação

Usar os helpers existentes db-backup-prod.ts/prod-encrypted-backup.ts **em host protegido aprovado fora de Actions/notebook**: conta operacional mínima, diretório privado0700/cifra0600, GPG AES256 em stream, PGSSLMODE=verify-full e CA explícita, chave recuperável separada e sem URI/senha em argv. Carregar credenciais por cofre/credencial efêmera cifrada do SO, não por .env aberto. Proposta Linux: serviço oneshot com usuário dedicado, UMask0077, StateDirectoryMode0700, ProtectSystem=strict, ProtectHome=yes, NoNewPrivileges=yes, PrivateTmp=yes, LimitCORE=0, credenciais LoadCredentialEncrypted e rede restrita ao banco/cofre necessários. Timer diário06:00UTC e prazo/lock exclusivo, somente se o host persistente e a recorrência forem aprovados. Esses parâmetros são um desenho a validar no host, **não serviço instalado/testado**; não usar flag de B1-B como autorização de agenda recorrente.

Comando de aplicação já existente, futuramente no diretório privado aprovado, com OPS_ROOT validado e credenciais somente no processo:

```bash
# NÃO EXECUTADO; requer autorização específica para dados/rotina e host aprovado.
node --import "$OPS_ROOT/node_modules/tsx/dist/loader.mjs" "$OPS_ROOT/scripts/db-backup-prod.ts"
```

O cwd privado não deve conter .env.local; o helper legado o procura, portanto não executá-lo na pasta de um projeto com secrets misturados. Confirmar origem/ref/host no manifesto antes, versões e CA; registrar UTC do snapshot, exits, SHA256/bytes, chave/cofre, retenção e restore periódico. Ter marker final de dump não basta. Alertar run falho e ausência de snapshot dentro da janela aprovada sem conteúdo sensível; teste de notificação do novo backup será sintético e requer canal aprovado. Não reaproveitar a confirmação de alerta Sentry de billing como prova dessa agenda.

**Corte sem proteção presumida:** (1) aprovar cobertura transitória e responsável; físicos existentes continuam intocados, plano/retenção atuais ainda devem ser confirmados; (2) aprovar host/rotina/dados/chave/destino/retencão; (3) obter cópia e restore real revisados, depois observar o agendamento novo e teste de alerta; (4) só após autorização desabilitar exclusivamente workflow305661908 e conferir state=disabled_manually; preservar artifacts existentes até decisão de exportação/descarte em host aprovado. Não manter sobreposição processando dados reais no Actions por suposição: se for necessária, exige exceção transitória explícita, com prazo. Alternativa para interromper essa exposição antes de existir substituto: o titular autoriza desativar somente a rotina antiga e aceita temporariamente depender dos físicos para o banco, sem alegar cópia independente diária. Nenhuma opção foi automaticamente aceita.

**Decisão urgente consolidada:** escolher cobertura transitória e autorizar o corte; não há autorização atual de desativação. A VM de drill24h não mantém um timer diário após ser descartada. Para backup independente recorrente será preciso host existente aprovado ou serviço duradouro com custo próprio, ou aceitar frequência manual menor como política explícita. Não contratar nada silenciosamente. Storage/Auth/cofre/RTO continuam escopos próprios; oito físicos08–15/11 observados pelo titular/PITRoff não provam recuperação física ou retenção contratual.

## Procedimento vigente — ambiente alternativo aprovado

**15/11/2026 — DECISÃO DO RESPONSÁVEL: NOTEBOOK ATUAL DESCARTADO PARA RESTAURAÇÃO E BUILD PESADO.** Nenhum dump, download, decifragem, restore real ou build pesado deve ocorrer neste notebook. Não iniciar Docker nem exigir BitLocker/pagefile/WSL deste Windows para viabilizar B1-B. Os ensaios de outubro abaixo permanecem evidência histórica; não são autorização para repetir operações aqui. Não ler/copiar/exportar os arquivos históricos DPAPI neste ciclo.

Restore sintético Linux PASS20 e build composto exato PASS foram aceitos no [run43768247372](https://github.com/joaomarcos-techia/Project_OS/actions/runs/43768247372); CI43769394816 do HEADd3f27452 GREEN (7.270 testes,22 E2E,zero SKIP). Não repetidos. Não comprovam recuperação física gerenciada, snapshot atual ou serviço completo. Financeiro94f6da4a/TAR3902f200…/160SQL/0136–0159 congelados,0160/0161 excluídas. Documentação tem checks no novo HEAD, não herda aprovação da CI anterior.

**GitHub Actions não é destino/operador para dados reais de Production**, mesmo cifrados: não baixar/restaurar/armazenar dumps, processar pacientes, copiar segredos, clonar bancos, aplicar migrations ou publicar. O workflow sintético permanece separado e inalterado. O desenho antigo db-backup.yml abaixo inclui dump real agendado e artifact: incompatibilidade documental/operacional identificada, sem execução ou alteração nesta rodada e sem prova de que a agenda esteja ativa no default branch. O responsável deve aprovar substituição/retirada dessa dependência preservando cobertura; não desligar backup existente por iniciativa própria.

O [plano B1-B prevalente](../decoupling/asaas-to-abacatepay/GATE-B-DEPLOY-CONTROLADO.md#notebook-excluído-e-b1-b-em-ambiente-alternativo--15112026) compara A (outra máquina aprovada, se existir), B (VM Linux privada temporária recomendada sob condições) e C (clone gerenciado com risco de jobs antes da contenção). Nenhum destino foi aprovado. Reserva de planejamento B US$5–20/até24h, não cotação/contratação. Plano atual/retenção Supabase não foram confirmados: Pro observado em outubro não vale como conferência atual. B1-A dos oito físicos COMPLETED/PITRoff permanece encerrado; não relistar nem usar Restore.

Sequência futura, **não autorizada agora**:

1. Aprovar host/região/controles/custos/responsáveis e preparar/quarentenar esse host com dados sintéticos. Sem novo recurso externo por este documento. Operador roda no host aprovado; não usar Docker remoto do notebook ou Actions. Cifragem de disco, acesso/MFA/cofre, RAM/swap/temporários, isolamento e política de retenção devem ser comprovados ali, sem alterações globais neste notebook.
2. Obter autorização B1-B **específica dos dados e operações**, não apenas da infraestrutura. Conferir projeto, CA/host/usuário/certificado e PGSSLMODE=verify-full durante essa janela; não houve conexão real neste ciclo. Credenciais só em processo protegido no host aprovado, sem argv, logs, .env Production copiado ou notebook.
3. Usar helpers de backup/restore aprovados, GPG AES256 em stream, cifra fora do pacote e SHA256/manifesto. Provar pg_dump/GPG/psql zero e paridade de schema/dados/journal/relacionamentos/índices/constraints no mesmo snapshot, sem mascarar falhas. Conter cron/egress antes da decifragem; contêiner network none, sem portas/logs, tmpfs e limites ensaiados. Sem aplicação, workers, gateways ou migrations.
4. Separar escopos: dump lógico não contém Storage binário, schema vault/chave-raiz nem todas as permissões e configurações gerenciadas. Uma raiz Vault não se recupera apenas instalando supabase_vault; não prometer leitura de conteúdo cifrado sem as chaves corretas. Verificar cofre portátil e snapshots Storage/Auth no host aprovado, sob escopo específico, sem depender de decifrar DPAPI neste notebook. Provas sintéticas/históricas de Storage/Auth não garantem cópia atual nem RPO futuro.
5. Registrar UTC/origem/tipo/bytes/SHA256/versões/IDs/saídas/inventário/duração/descarte em evidência privada sanitizada, nunca conteúdo do dump ou secrets. Aguardar revisão do manifesto antes de aceitar B1-B. Falha de TLS/isolamento/capacidade/saída/paridade interrompe sem alterar Production.
6. Aprovar previamente retenção e descarte: proposta VM24h, janela4h e cifra7dias após drill em cofre independente; não é política já aceita. Decifrado só em memória temporária protegida; remover apenas recursos identificados e autorizados, conferir processos/volumes/snapshots/custos, preservar o original. Não propor DOWN ou restore sobre ativo como rollback automático.

**B1-B REAL NÃO APTO/NÃO AUTORIZADO; B2-A/B2-B/B3/C/D/E não autorizados; R1–R4 PARTIAL sem aceite; Production NO-GO.** A duração histórica de um restore não é RTO de todo o serviço. TLS real, plano/retenção, segurança/identidade do novo host, responsabilidades e autorização dos dados continuam pendentes. Nenhuma dessas pendências exige nova tentativa pesada no notebook.

## Histórico de recuperação — outubro de 2026

As seções seguintes descrevem implementação e evidências daquela época. Afirmações de plano, destino local e GitHub como segundo backup não representam a política vigente de15/11. Comandos de recuperação nesta estação foram retirados do procedimento ativo; o histórico Git preserva a versão anterior.

## Alcance do backup

O workflow `db-backup.yml` deve produzir diariamente um único snapshot lógico cifrado de `public` **e** `auth`. Tabelas de `public` referenciam `auth.users`; um dump sem Auth falha no restore estrito. O artifact de 26/10/2026 (483.259 bytes) excluía Auth: a tentativa local com PostgreSQL/Supabase 17.11 e `ON_ERROR_STOP=1` falhou por FK em `appointment_corrections`. Ele continua preservado como evidência, mas **não é um backup restaurável da aplicação**.

O fluxo corrigido envia `pg_dump` direto ao GPG AES-256, sem SQL em claro no disco, não passa a senha GPG em argumentos de processo e verifica o marcador final após descriptografia em stream. `pnpm db:backup:prod` e o backup de `pnpm db:migrate:prod` usam a mesma composição. O operador precisa de `BACKUP_PASSPHRASE`; ausência da senha bloqueia a migration antes de qualquer DDL. **Nos scripts locais**, a conexão é passada ao `pg_dump` por variáveis `PG*`, não em argv; o workflow de CI ainda passa a URL como argumento ao processo no runner privado.

Este snapshot **não** inclui objetos do Supabase Storage, nem substitui as configurações de Auth, chaves JWT, provedores externos, Edge Functions e backups gerenciados/PITR do Supabase. Confira separadamente esses componentes antes de tratar o serviço como totalmente recuperável. A [documentação oficial de backup do Supabase](https://supabase.com/docs/guides/platform/backups) confirma que backup de banco não contém os arquivos do Storage; o [guia oficial de restauração](https://supabase.com/docs/guides/self-hosting/restore-from-platform) inclui `auth.users` e descreve as demais configurações necessárias.

## Prova local de 28/10/2026

- Docker Desktop 4.97.0, Engine/Client 29.9.2, WSL2 e Supabase CLI 2.122.0 funcionaram. Imagem oficial `public.ecr.aws/supabase/postgres:17.11.0.006`; `supabase_vault` 0.3.1 disponível.
- Nova cópia da Produção obtida **somente por leitura**, com Auth e public no mesmo `pg_dump`: GPG e `pg_dump` exit 0; 2.965.219 bytes decifrados em memória; 600.448 bytes cifrados; SHA-256 do arquivo cifrado `76f17b44e3d3e87b3735a0606295d389be7b013ff42a35eb7c4dee76292b778d`. Está em `%TEMP%/qoro-restore-lab-20261028/prod-20261028-public-auth.sql.gpg`, fora do Git. Não é o artifact antigo.
- Restaurada com `psql` 17.11, `ON_ERROR_STOP=1`, função local `supabase_admin`, exit 0 e zero erros SQL. No destino: 135 tabelas public, 27 auth, 8 usuários Auth, 4 clínicas, 8 profiles, 4 assinaturas, 25 pacientes, 64 agendamentos, 1.486 eventos de auditoria, 254 FKs public, 145 políticas public e zero constraints public não validadas. Essas contagens agregadas coincidiram com leitura da origem após o backup.
- Destino: dois contêineres descartáveis com `--network none`, nenhuma porta, `--log-driver none`, dados PostgreSQL em `tmpfs`, memória e limite de swap iguais; nenhum SQL decifrado foi gravado como arquivo. Após as verificações, os dois contêineres e o volume sintético de inicialização foram removidos. O arquivo GPG original de 26/10 foi preservado.
- A sequência 0119–0132 passou, 14/14, numa segunda restauração isolada. Consultar [fechamento da oferta](../quality/fechamento-oferta-2026-10-28.md) para os readbacks.

**Limite da prova:** recuperação lógica de `public`+`auth` e compatibilidade das migrations. Não houve restauração de objetos Storage, configuração completa do serviço ou recuperação da Produção ativa.

## Repetição do drill — roteiro antigo substituído

O roteiro local desta seção foi substituído pelo procedimento vigente acima e pelo formulário B1-B. Não executar o dump/restore nem abrir dados reais neste notebook. As evidências históricas, incluindo seus limites e contagens, estão preservadas; o histórico Git mantém os comandos anteriores. Não reutilizar restore:test com SQL aberto ou a autorização histórica de uma pasta Windows como aprovação do novo host. Nenhuma repetição de dados reais está autorizada.

## Estratégia sem PITR, em 28/10/2026

O titular observou oito backups físicos no painel de `qoro-prod`, de 21 a 28/10, o último em **28/10 09:10:54 UTC**. A organização foi consultada em modo leitura e está no plano **Pro**. A [regra documentada do Pro é acesso aos últimos sete dias de backups diários](https://supabase.com/docs/guides/platform/backups); oito linhas visíveis em datas inclusivas não estabelecem retenção contratual de oito dias. Não ativar PITR nem trocar de plano. Os backups físicos são gerenciados pelo Supabase, não são cópias independentes controladas pela Qoro e não incluem os bytes dos arquivos de Storage. O workflow `db-backup.yml` fornece um segundo snapshot lógico **cifrado de public+auth** no GitHub Actions, com retenção configurada de 30 dias; sua primeira execução **agendada** após o merge ainda precisa ser observada. O artifact é dado sensível mesmo cifrado: restringir acesso ao repositório, ao artifact e à senha guardada em cofre; verificar restauração periodicamente.

Sem PITR, uma exclusão ou corrupção exige escolher um snapshot anterior e restaurar a um destino isolado, comparar com o estado atual e só então planejar recuperação seletiva ou troca controlada do serviço. Restaurar o banco ativo diretamente recua **todas** as alterações posteriores: pacientes, agendas, pagamentos, usuários Auth e eventos podem divergir de Asaas, Meta, e-mails e arquivos. O [Supabase recomenda restauração em novo projeto para recuperar linhas antigas](https://supabase.com/docs/guides/platform/clone-project); isso pode ter custo e disparar jobs externos do banco restaurado, portanto exige autorização, contenção e revisão antes de usar. Jamais reexecutar webhooks ou operações financeiras apenas porque o banco voltou no tempo.

**RPO de planejamento:** até aproximadamente 24 horas entre snapshots saudáveis, podendo ser maior após falha do agendamento ou antes de comprovar a cópia de Storage. Não é garantia de perda máxima nem recuperação contínua. **RTO de planejamento:** 24–48 horas para serviço completo, **não comprovado**; o restore local do banco não mediu reconstrução de Auth/Storage, DNS, integrações nem reconciliação financeira. Medir o RTO em drill isolado antes de tratá-lo como compromisso. Para dados médicos, o risco de perder registros do dia e a indisponibilidade durante a recuperação exigem aceite explícito do responsável e um procedimento de contingência clínica.

| Estratégia | O que recupera | Lacuna e decisão |
| --- | --- | --- |
| A — físicos Pro | Snapshot diário do banco gerenciado, sujeito à retenção documentada de sete dias. | Sem recuperação por minuto; Storage binário, configurações gerenciadas e mudanças posteriores ao snapshot ficam fora. Insuficiente sozinha para declarar recuperação completa. |
| B — físicos + cópia independente | Acrescenta dump lógico cifrado `public+auth`, com restore local já comprovado; o workflow tem retenção de artifact configurada em 30 dias. | A execução agendada ainda precisa ser observada. Falta copiar/restaurar Storage e completar o inventário Auth; manter chave e cópia em domínios de falha distintos. É a opção inicial proposta, sujeita a drill completo e aceite do RPO/RTO. |
| C — PITR | Permite escolher um ponto mais próximo do incidente, conforme disponibilidade e configuração do provedor. | Reduz perda entre backups, mas tem custo adicional e **não será contratado agora**. Também não substitui backup dos bytes de Storage e configurações do serviço. |

Controles de baixo custo: verificar diariamente o resultado do backup gerenciado e do workflow cifrado; alertar falha/ausência de artifact sem incluir dados; testar mensalmente a restauração de uma cópia isolada; restringir quem pode apagar dados ou alterar backups; guardar o procedimento e as credenciais de recuperação em cofre separado; manter diário de eventos financeiros para reconciliar Asaas após restore. Esses controles reduzem a chance de falha silenciosa, mas não recuperam eventos que nunca foram salvos em um snapshot.

## Arquivos do Storage

Leitura agregada em Production em 28/10: `admin-exports` (privado, 0 registros), `clinic-logos` (público, 3), `clinical-pdfs` (privado, 36), `lgpd-exports` (privado, 2), `logo_qoro` (público, 1). São **42 metadados em `storage.objects`**, não 42 arquivos físicos comprovados. Nenhum conteúdo ou nome de objeto foi aberto. Os cinco buckets são `STANDARD`, sem versionamento/lifecycle; `clinic-logos` limita arquivo a 5 MiB e tipos de imagem. O SQL restaurado não continha os binários. A [documentação de Storage](https://supabase.com/docs/guides/storage/schema/design) distingue os metadados do conteúdo do provedor; exclusão de objeto não é revertida pelo backup do banco.

O helper `scripts/storage-encrypted-backup.ts` está preparado, **não executado em Production**. Ele exige opt-in explícito, URL/ref/chave da Production e destino local seguro. A chave administrativa tem poderes de escrita, embora o helper invoque apenas listagem e download; por isso a execução exige supervisão e proteção da chave. Enumera buckets e objetos pela Storage API, baixa pelo cliente administrativo, cifra cada corpo e o manifesto com AES-256-GCM, guarda visibilidade, limite de tamanho e tipos MIME dos buckets, verifica SHA-256 e recusa arquivo acima de 32 MiB. Nenhum path de paciente é escrito em claro no disco ou no log. O teste sintético prova cifragem, restauração dos bytes em memória, bucket vazio e detecção de adulteração. A listagem antes/depois detecta alterações de nomes, mas **não produz snapshot atômico nem detecta alteração do conteúdo entre as duas listagens**. Isso não comprova a recuperabilidade real dos 42 registros, não copia políticas RLS de `storage` (o dump lógico exclui esse schema) e não cobre todas as configurações gerenciadas do bucket. Uma política de Storage precisa ser versionada/recuperada separadamente.

Para concluir o gate: escolher e autorizar **um destino local protegido ou cofre de backup independente** com acesso restrito, retenção, cópia fora da máquina e chave separada. Não enviar arquivos clínicos a artifacts do GitHub ou serviço externo por padrão. Rodar o helper em janela supervisionada, confirmar contagem/erros/hash e testar restore para **projeto isolado autorizado**. No destino, recriar buckets com os mesmos limites/visibilidade via API, aplicar políticas versionadas e só então usar `restoreStorageArchive` para subir os bytes verificados; comparar contagem, hashes e acesso público/privado, sem expor arquivos. A API deve executar as mutações, nunca um `INSERT` em `storage.objects`. Não apontar o restore para Production ou DEV compartilhado.

## Configuração do Supabase Auth

O restore de `auth` contém usuários e registros de autenticação, **não a configuração operacional completa**. O [guia de clone do Supabase](https://supabase.com/docs/guides/platform/clone-project) requer reconfigurar Auth settings/API keys e Storage; o [guia de configuração Auth](https://supabase.com/docs/guides/auth/general-configuration) enumera URL, provedores, sessões, e-mail, MFA e rate limits. Inventário seguro a conferir no painel de Production, sem copiar valores para este documento:

| Grupo | O que registrar no cofre operacional |
| --- | --- |
| URL Configuration | Site URL e redirect URLs permitidos, com versão/data. |
| Sign In/Providers | Métodos e OAuth habilitados, projeto/cliente externo e localização dos segredos. |
| Email/SMTP | Provedor, sender, host/porta, template ativo e localização da senha. |
| Sessions/Security | Duração, refresh, confirmação de e-mail, proteção CAPTCHA, rate limits, MFA. |
| Keys e integrações | Onde ficam JWT/API keys, `APP_BASE_URL`, Vercel env, Resend, Turnstile, Google e demais credenciais; jamais valores no Git. |

O [Supabase informa que backups diários não guardam senhas de roles PostgreSQL customizadas](https://supabase.com/docs/guides/platform/backups). Se a Qoro usar essas roles, inventariar **nomes e responsáveis** e manter a redefinição das senhas no procedimento de restauração; não registrar senhas neste arquivo.

Este inventário descreve **o que precisa ser conferido**, não afirma que os valores atuais foram lidos ou que o cofre já está completo. Após desastre, reconstruir um projeto isolado, restaurar o banco, reconfigurar esses grupos no Dashboard/cofre, atualizar secrets específicos do novo projeto na Vercel, fazer novo deployment e provar login, recuperação de senha, confirmação, convite, claims/RLS, redirect e logout com contas sintéticas antes de mudar DNS ou receber pacientes. Segredos antigos não devem ser copiados de DEV nem enviados em chat.

## Drill real de Storage — 29/10/2026

Após autorização explícita para criar a pasta e utilizá-la, o helper baixou os **42 arquivos** nos cinco buckets. Archive cifrado em `%LOCALAPPDATA%/Qoro/Recovery/storage-20261029/qoro-storage-S0upJf`, 2.565.459 bytes; `manifest.enc` SHA-256 `043a66f68862ff974a654a7e010415f86eb4c7a811041c23a606aa31e17c077c`. A ACL da pasta não herda permissões e permite somente o usuário Windows atual. A chave aleatória foi cifrada com DPAPI CurrentUser em `%LOCALAPPDATA%/Qoro/RecoveryKeys/storage-20261029.dpapi`. Nenhum arquivo ou path clínico em claro foi gravado no host e não houve upload externo ou mutação em Production.

O novo `scripts/storage-local-restore-drill.ts` restaura **somente** em contêineres novos e identificados. Usa imagens oficiais Supabase PostgreSQL 17.11.0.006/Storage API v1.81.0, rede Docker `internal`, nenhuma porta publicada, logs desativados, bancos e binários em `tmpfs` e memória/swap limitados. O cliente usa tokens sintéticos locais; corpos entram/saem por pipes em memória. A prova restaurou os cinco buckets e os 42 arquivos pela Storage API, conferiu **42 hashes**, **38 negativas de acesso privado anônimo** e **4 leituras públicas com hash**. Contêineres e rede foram removidos no `finally`; a ausência foi conferida. A primeira tentativa com porta de host falhou ambientalmente; a execução via pipe passou. Não restaura políticas RLS originais nem transforma isso em prova de todo o serviço Auth.

O comando PowerShell de decifragem DPAPI e repetição neste notebook foi retirado do roteiro ativo pela decisão de15/11. A prova histórica e a cifra original permanecem preservadas; não foram abertas, exportadas ou removidas. Um novo drill exige destino alternativo, cofre portátil e autorização específica.

**Ainda pendente:** definir cópia e chave recuperáveis fora desta máquina/perfil e uma rotina supervisionada de snapshots/retentativa/retenção. DPAPI CurrentUser protege o segredo em repouso, mas não é cofre portátil; perder o perfil pode perder acesso à chave. Uma tentativa de envelope portátil com a senha existente de backup foi recusada pelo requisito de comprimento do novo envelope, sem escrever arquivo nem alterar a credencial. Preparar a exportação somente para um cofre aprovado, sem expor a chave em terminal/chat. Não apagar snapshots automaticamente; a retenção operacional será definida com o destino aprovado. A restauração passou para este snapshot, mas não dá RPO futuro sem agendamento. Guardar o arquivo cifrado localmente também não constitui uma cópia independente contra perda do computador.

**Auth em 29/10:** leitura pública `/auth/v1/settings` respondeu 200 e mostrou somente e-mail habilitado, `disable_signup=false` e `mailer_autoconfirm=false`. Não comprova SMTP, URLs, MFA ou hooks. A Management API oficial de configuração respondeu 401 com o acesso disponível, e a CLI Supabase não tinha sessão administrativa. Completar pelo painel/cofre ou autenticação legítima da CLI; não compartilhar PAT por chat.

## Configuração Auth cifrada — atualização após login em 29/10

O titular concluiu o login legítimo e a Management API oficial respondeu 200. Foram inventariadas **243 configurações**, guardadas em `%LOCALAPPDATA%/Qoro/Recovery/auth-20261029/auth-config.dpapi` com ACL restrita ao usuário atual e DPAPI CurrentUser. O readback decifrado em memória foi idêntico à resposta de origem; arquivo cifrado de 40.694 bytes, SHA-256 `7618178c51bc0d34fbe49be16ba6149cf0f69b5069346b36d98a19669655c66b`. A credencial administrativa ficou só em memória e no Credential Manager existente, sem gravação em arquivo do projeto.

| Grupo | Conferência efetiva, sem segredos |
| --- | --- |
| URLs | Site URL é `https://app.qoro.dev`; allow-list de redirects está preenchida e incluída no snapshot. |
| Métodos | E-mail ativo, confirmação obrigatória; provedores OAuth listados desabilitados. |
| SMTP/templates | Host/porta/remetente/usuário/senha e templates retornados; protegidos no snapshot. Nenhum e-mail foi enviado por este teste. |
| Sessões | Refresh rotation ativo; JWT de 900 segundos; campos de timebox/inatividade e reuso incluídos. |
| MFA | TOTP enroll e verify habilitados; configurações de demais métodos incluídas, sem alterar fatores de usuários. |
| Segurança | HIBP ativo; mínimo gerenciado de senha de seis caracteres. CAPTCHA Supabase desabilitado, distinto do Turnstile próprio do Qoro. Rate limits incluídos. |
| Hook de claims | Habilitado e URI corresponde a `pg-functions://postgres/public/custom_access_token_hook`; a função está no schema restaurável. |

O snapshot recupera as configurações retornadas pela API, **não** chaves JWT/API do projeto, segredos Vercel, chaves de criptografia do Qoro ou credenciais de todos os serviços. Antes do GO, conferir no cofre a recuperabilidade de `CRYPTO_MASTER_KEY_V1`, `CRYPTO_LOOKUP_SALT`, `LOGIN_HASH_PEPPER`, segredos de tokens de autenticação, Resend, Asaas, Meta e demais nomes do inventário de ambiente. Sem a chave correta, um SQL com conteúdo cifrado pode ser íntegro e ainda assim não permitir ler os prontuários. Não copiar valores DEV para resolver isso.

### Reconstrução segura do serviço

1. Em incidente autorizado, preservar o banco atual e conter jobs/webhooks. Escolher destino isolado e obter aprovações de custo antes de criar projeto hospedado. Não apontar app público para ele durante a preparação.
2. Restaurar `public+auth` pelo procedimento aprovado e conferir função de claims, RLS, usuários e relacionamentos. Restaurar Storage por API e aplicar as políticas autorizadas; a prova dos bytes não recria automaticamente todas as políticas do serviço gerenciado.
3. No futuro host alternativo aprovado, recuperar a configuração por cópia portátil/cofre comprovado, com JSON somente em memória protegida. O caminho DPAPI histórico deste notebook não é dependência executável permitida. A disponibilidade atual da cópia portátil não foi comprovada; se faltar, interromper e aprovar recuperação específica fora deste procedimento, sem abrir secrets aqui. Não imprimir JSON nem colocá-lo em Git/artifact.
4. Revisar cada campo contra o [contrato oficial de atualização Auth](https://supabase.com/docs/reference/api/v1-update-auth-service-config). Não enviar cegamente toda a resposta GET para PATCH, pois pode conter campos não editáveis. Reconfigurar somente o projeto de destino explicitamente aprovado; adaptar URLs ao destino, sem remover confirmação, MFA ou validação para facilitar o teste. Recriar o hook apontando para a função restaurada.
5. Manter SMTP e integrações externas sem saída durante o drill; usar destinatários sintéticos e ambiente de e-mail isolado antes de habilitar entrega real. Não usar a senha SMTP real em um teste que possa enviar a pacientes. Reaplicar credenciais específicas do projeto recuperado e fazer novo deployment da aplicação autorizada.
6. Provar com contas sintéticas: login, confirmação, recuperação de senha, convite, claims/tenant, refresh, sessão expirada, revogação, redirects, MFA e logout. Mudança de chaves de assinatura pode invalidar sessões; exigir novo login controlado em vez de reaproveitar cookies de DEV. Se fatores MFA não puderem ser recuperados com segurança, seguir recuperação aprovada pelo provedor, sem desativar MFA como atalho.
7. Só liberar tráfego após readback das configurações, comparação de dados/arquivos, reconciliação financeira e autorização operacional. **Esse drill completo de Auth ainda é NOT RUN**; a prova desta rodada é inventário, snapshot cifrado e readback local.

A pasta e a chave DPAPI continuam no mesmo domínio de falha da estação. Definir cofre e cópia independente permanece pendente. O mínimo de senha gerenciado não foi modificado; eventual alinhamento com a política de senha do Qoro deve ser revisado em janela própria.

## Estado prevalente após ensaio funcional de 29/10

O `NOT RUN` do ensaio Auth acima foi superado para o escopo sintético local: `scripts/auth-local-recovery-drill.ts` concluiu **14 verificações**, usando GoTrue oficial v2.197.0, Postgres/Supabase 17.11, **133 migrations reais do Qoro**, hook de claims real, parser do backend e RLS real. Os sete campos não secretos recuperados do snapshot são expiração JWT, confirmação/e-mail, rotação de refresh, mínimo de senha e TOTP enroll/verify. URLs foram adaptadas ao destino local; SMTP real, templates externos, chaves e usuários reais não entraram nos contêineres.

Passaram: health, carga dos campos, migrations, cadastro sem sessão antes da confirmação, confirmação recebida no SMTP local, login/getUser, claims reconhecidas pelo parser Qoro, leitura da própria clínica e recusa de outra por RLS, token inválido, operação admin proibida, refresh com versão de claims atualizada, recuperação de senha por e-mail local, recusa de replay e de senha antiga, TOTP/AAL2 e logout com refresh recusado. O código nunca presume que logout revoga access tokens criptográficos ainda válidos: a revogação autoritativa por request do Qoro segue coberta pelos testes próprios de `tenant-context`.

Execução final após adequação ESM do SMTP: **103.893 ms** (a execução anterior completa levou 68.575 ms), incluindo inicialização, migrations e cleanup. Rede Docker interna, nenhuma porta publicada, logs desativados, dados Postgres em tmpfs e recursos removidos ao concluir. O primeiro ensaio encontrou a função gerenciada opcional `rls_auto_enable` ausente na imagem local; foi provisionado o corpo funcional do exemplo oficial, sem pular migration. Outra execução detectou body vazio no transporte de logout do próprio runner; o runner foi corrigido. As falhas pertenciam à infraestrutura de teste, não a um bug confirmado do Auth/Qoro.

**PASS:** Auth real recuperado com identidades inteiramente sintéticas, hook/parser/RLS e e-mail local. **PARTIAL:** reconstrução do serviço completo com todas as dependências externas/chaves em cofre e HTTP de uma instância Next recuperada. O ensaio não restaura fatores MFA de pacientes reais, não envia e-mail real e não mede RTO de produção. A comparação Auth/Storage/banco deve continuar respeitando snapshots de horários diferentes.

Pacote portável cifrado, prova de recuperação Linux sem DPAPI, rotina e monitor estão detalhados em [recuperação portável e rotina](recuperacao-portavel-e-rotina-2026-10.md). A exportação real e o agendamento Storage/Auth aguardam o destino independente aprovado. Não há ação de login administrativo pendente.

## Consolidação corrente — 30/10/2026

A nova [auditoria de fechamento](../quality/fechamento-definitivo-oferta-2026-10-30.md) encerrou a lacuna da 0133 no backup real: **15/15 migrations**, campos legados preservados e rollback/concorrência comprovados. O Auth real sintético passou 14 verificações com **134 migrations**. O E2E passou também com a sessão anterior ao downgrade, sem refresh e sem gravação. A configuração da IA tem fallback operacional já existente; corrigiu-se a leitura para que erro/corrupção não reative Gemini. As fotografias anteriores de 14 migrations e ausência de mecanismo identificado de fallback são históricas, não o estado corrente. Produção não foi alterada.

Cofre/cópia independente, configuração externa Auth, desafio real Turnstile, painel Gemini, RTO/contingência e aprovações seguem no [guia humano simplificado](../runbooks/acoes-manuais-pendentes-pricing-2026-10.md). A ausência de PITR e o aceite limitado do intervalo entre backups não encerram esses gates.
