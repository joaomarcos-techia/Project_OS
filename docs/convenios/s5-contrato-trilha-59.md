# S5 — trilha da clínica append-only: contrato com a frente da ADR-075 (PR #59)

**Para:** o dono do PR #59 (trilha da plataforma append-only, ADR-075).
**De:** frente TISS (#55), 25/11/2026. **Não altera o #59.** Entrega uma candidata e provas locais para a frente
proprietária integrar, para não existirem dois sistemas de auditoria.

## Por que

Requisitos 58 e 85 do componente de segurança da ANS (202511): log completo, estruturado e auditável, disponível
por 180 dias, **sem alterar nem remover** nesse período. A trilha da clínica (`audit_events`, particionada por mês)
e o histórico da conta da guia (`hi_account_events`) hoje não têm política de UPDATE/DELETE para o app, mas o dono
do banco apaga e uma partição sai por DETACH.

## O que a candidata faz (`docs/convenios/migrations/0171_audit_trails_append_only.candidate.sql`)

O mesmo mecanismo da ADR-075 para `super_admin_actions`, aplicado às duas trilhas da clínica:

- REVOKE de UPDATE/DELETE/TRUNCATE dos papéis de aplicação; o pool administrativo mantém UPDATE em `audit_events`
  **só** para a anonimização LGPD;
- gatilho `BEFORE UPDATE OR DELETE` (linha) e `BEFORE TRUNCATE` (comando), `ENABLE ALWAYS`;
- **única alteração aceita:** a do expurgo LGPD (`anonymizePatientAuditTrail`) — `before`/`after` só podem perder
  as chaves `nome`, `email`, `dataNascimento`, `sexo`, `obitoEm`; todas as outras colunas idênticas. Isso concilia
  o requisito 85 (não alterar o registro) com a minimização da LGPD (art. 6º, III; art. 18, IV).

## Provas locais (`scripts/security/audit-trails-append-only-db.ts`, Postgres 17 descartável, cadeia do DEV)

**6/6**: INSERT continua (dono e sessão da clínica); UPDATE/DELETE/TRUNCATE recusados para o dono, inclusive com
`session_replication_role = replica` e direto na partição do mês; anonimização LGPD real passa e só retira dado
pessoal; "anonimização" que muda outra coluna ou chave fora da lista é recusada; `hi_account_events` travada;
gatilho em modo ALWAYS no catálogo; a reversão funciona.

## Limite honesto (o mesmo da ADR-075)

Um gatilho **não** impede um administrador com privilégio total: o dono pode desabilitar ou remover o gatilho por
DDL, ou fazer DETACH de uma partição. Contra isso, três camadas propostas (a frente proprietária decide):

1. **Detecção:** a checagem do catálogo no `/api/health` (parte 2 da ADR-075) passa a incluir os quatro gatilhos
   desta candidata (presentes, `tgenabled = 'A'`, função íntegra).
2. **DETACH antes de 180 dias:** o cron `/api/cron/audit-partitions` só provisiona (não desanexa). O único caminho
   que desanexa é o operador (`pnpm audit:partitions --retain N`), que **desde 26/11 recusa N < 6 meses**
   (`src/lib/db/audit-retention-floor.ts`, 2 testes).
3. **Evidência externa:** resumo diário com SHA-256 encadeado das linhas do dia (`id`, `created_at`, `action`,
   `resource_type`, `resource_id`, hash do `before`/`after`), enviado a um destino fora do banco (log externo). Uma
   linha alterada ou apagada depois quebra a cadeia. É o risco `auditoria-sem-hash-chain` já registrado.

## O que a integração precisa ajustar

- `scripts/security/tenant-isolation.ts` faz `DELETE FROM audit_events` na limpeza: com a candidata aplicada, esse
  harness precisa limpar antes dos gatilhos (ou recriar o cluster).
- Numeração: depois da 0169 (P4.7-b) e da 0170 (S4); a 0168 é a Pix do #64. A candidata do #59 (ainda chamada
  0165) vai para depois destas.
- Retenção: com a trilha travada, o descarte (quando houver prazo) é só por DETACH de partição com mais de 180
  dias, nunca DELETE.

## Atualização de 27/11/2026: partições e verificador do catálogo

**Defeito da própria candidata, corrigido.** Antes, a 0171 travava só o pai `audit_events`. Em Postgres:
- o gatilho de **linha** do pai é clonado nas partições;
- o de **comando** (`TRUNCATE`) não é clonado;
- privilégio não é herdado.

Resultado: o dono do banco esvaziava um mês inteiro com `TRUNCATE audit_events_AAAA_MM`, sem recusa (provado em
Postgres descartável). Em Production, pelo default ACL do Supabase, o `service_role` tem `TRUNCATE` e o
`authenticated` tem DML direto nas 13 partições (leitura só do catálogo, 27/11). A RLS das partições está
**ligada**, então não há leitura entre clínicas pela partição.

**Correção:**
- `public.clinic_audit_seal_partitions()`, idempotente: em cada partição, tira `UPDATE`/`DELETE`/`TRUNCATE` dos
  papéis do app e cria o gatilho de comando em `ENABLE ALWAYS`;
- a migration chama a função ao ser aplicada;
- os dois provisionadores de partição (`/api/cron/audit-partitions` e `pnpm audit:partitions`) chamam a função
  depois de criar partição, e só quando a barreira está instalada (`sealAuditPartitionsIfInstalled`);
- a reversão remove também os gatilhos das partições.

**Detecção pelo catálogo, um verificador só.** `src/lib/db/append-only-barrier.ts` (`inspectAppendOnlyBarrier`) lê
só o catálogo e acusa:
- gatilho ausente, fora de `ALWAYS` ou apontando para outra função, no pai **e em cada partição**;
- corpo da função diferente do SHA-256 fixado;
- `UPDATE`/`DELETE`/`TRUNCATE` devolvido a papel do app;
- partição dos últimos 6 meses desanexada.

O harness tem **11/11 provas locais** (`evidence/local-2026-11-27/`), com 7 adulterações do dono acusadas, cada uma
desfeita depois. Sem a barreira aplicada, o relatório sai `installed: false, ok: true`.

**Para a parte 2 da ADR-075 (#59):** usar o mesmo verificador nas duas trilhas, em vez de um segundo. A spec da
clínica já está pronta (`CLINIC_AUDIT_BARRIER`). A da plataforma, pelos nomes do `c6e91bf1`, é:

```ts
export const PLATFORM_AUDIT_BARRIER: AppendOnlyBarrierSpec = {
  id: 'platform_audit',
  schemaVersion: 'super-admin-actions-append-only',
  // SHA-256 do corpo de public.super_admin_actions_append_only(), fixado pelo #59 a partir da própria candidata
  // (mesmo teste de `append-only-barrier.test.ts`).
  functions: { 'public.super_admin_actions_append_only': 'd6011e513b59fa7db23671f30fdf386933b0d44f36b0fd9d054a720744f8d762' },
  trails: [{
    table: 'public.super_admin_actions',
    rowTrigger: 'super_admin_actions_append_only_row',
    stmtTrigger: 'super_admin_actions_append_only_stmt',
    triggerFunction: 'public.super_admin_actions_append_only',
    forbidden: { roles: ['anon', 'authenticated', 'service_role', 'qoro_runtime'], privileges: ['UPDATE', 'DELETE', 'TRUNCATE'] },
  }],
};
```

No `/api/health`, o executor pode ser `(t, p) => dbAdmin.$client.unsafe(t, p)`. O check degrada se algum relatório
vier `ok: false`; os limiares de volume da ADR-075 continuam com o #59. A `super_admin_actions` não é
particionada e não tem o defeito acima.

**Continua não feito**, como a ADR-075 decidiu: a ancoragem externa (hash encadeado ou cópia WORM), que é a única
defesa contra quem tem DDL e também mexe no catálogo.

## Revisão do #59 (26/11/2026, `c6e91bf1`, só leitura)

| Ponto | #59 (ADR-075) | 0171 (#55) | Responsabilidade |
| --- | --- | --- | --- |
| Tabela | `super_admin_actions` (trilha da plataforma) | `audit_events` (particionada) e `hi_account_events` (trilha da clínica) | disjuntas: nenhuma tabela nas duas |
| Privilégios | `REVOKE ALL` de PUBLIC/anon/authenticated/service_role/qoro_runtime | `REVOKE UPDATE/DELETE/TRUNCATE`; INSERT e SELECT ficam; service_role mantém UPDATE em `audit_events` só para a anonimização LGPD | cada uma no seu escopo |
| Gatilho | linha (UPDATE/DELETE) + comando (TRUNCATE), `ENABLE ALWAYS`, `search_path = ''` | o mesmo desenho; a função aceita só a anonimização LGPD que retira chaves de dado pessoal | mesmo padrão; **não há segundo sistema** |
| Detecção | parte 2 da ADR-075 (catálogo no `/api/health`) | a mesma checagem deve listar os 4 gatilhos da 0171 | **#59 (dono da parte 2)**, com a lista desta candidata |
| Reset de Production | `reset-prod-data.ts` passa a preservar `super_admin_actions` | o reset ainda apaga `audit_events` e `login_attempts` e faz `DELETE FROM clinics` | ajuste do reset no mesmo PR que promover a 0171 (prova 6 do harness) |
| Número | candidata `0165` (colide com a `0165_hi_guide_cancellations` aplicada no DEV) | 0171 | #59 renumera para **0172** (manifesto de 26/11) |

**Integridade contra privilégio total (limite honesto):** os gatilhos param a aplicação, o pool administrativo e até
o modo `replica`, mas o dono do banco ainda pode desabilitar o gatilho por DDL ou desanexar partição. Isso não é
"imutável". O que existe: (1) detecção pelo catálogo (gatilho presente, `tgenabled = 'A'`, função íntegra), que é a
parte 2 da ADR-075, ainda não feita; (2) piso de 6 meses no único caminho de DETACH; (3) evidência externa com hash
encadeado, proposta e **não implementada**. Sem (1) e (3), a classificação correta é "append-only contra a
aplicação, com adulteração privilegiada detectável só depois da parte 2". S5 segue **PARTIAL**.

**Sequência final proposta:** #64 (0168) → rebase do #55 → 0169, 0170, 0171 → #59 renumerado (0172) e parte 2 da
ADR-075 cobrindo as duas trilhas. Nenhuma política global aplicada neste ciclo.

## Atualização de 27/11 (tarde): a integração provada num descartável só

O hash acima é o do corpo da função na candidata do #59 (`c6e91bf1`, `0165_super_admin_actions_append_only`),
calculado do mesmo jeito que o `append-only-barrier.test.ts` calcula o da clínica. A prova de integração está no
#55: `scripts/security/migration-final-order-db.ts` (6/6 local; também no job de provas de banco no Linux) aplica a
cadeia do DEV + 0168 + 0169–0171 + a candidata do #59 na posição 0172 e passa as **duas** trilhas pelo **mesmo**
`inspectAppendOnlyBarrier`, com esta spec; 5 adulterações do dono na trilha da plataforma são acusadas, e a reversão da
0171 não toca a 0172.

**Handoff para o #59 (parte 2 da ADR-075), sem mexer na branch dele:**

1. renumerar a candidata para a próxima livre na hora do merge (hoje 0172; 0169 se entrar antes do #55);
2. copiar a spec acima para `append-only-barrier.ts` (`PLATFORM_AUDIT_BARRIER`) e o teste do hash (o mesmo padrão do
   `CLINIC_AUDIT_FUNCTION_SHA256`);
3. no `/api/health`, rodar `inspectAppendOnlyBarrier` com `CLINIC_AUDIT_BARRIER` e `PLATFORM_AUDIT_BARRIER`; degradar se
   algum `installed && !ok` (e avisar se a barreira esperada não estiver instalada no ambiente);
4. a ancoragem externa (hash encadeado ou cópia WORM) continua fora, como a ADR-075 decidiu: é a única defesa contra quem
   tem DDL e também mexe no catálogo.

## Atualização de 28/11/2026 (tarde): ancoragem por hash encadeado, a parte técnica

A "evidência externa" do item 3 acima saiu do papel, sem serviço novo e sem duplicar o #59:

| Peça | O que faz |
| --- | --- |
| `src/lib/db/audit-anchor.ts` | resumo por dia (UTC) de cada trilha: hash de cada linha (TODAS as colunas, datas em UTC fixo, jsonb canônico do Postgres) encadeado ao resumo do dia anterior a partir de um gênese versionado; `verifyAnchors` confere uma sequência guardada fora contra o banco de agora e diz o dia que mudou (com a quantidade, que separa apagar/inserir de alterar) ou onde a sequência foi editada |
| as duas trilhas | `audit_events` (clínica, particionada) e `super_admin_actions` (plataforma, a do #59) pela MESMA biblioteca; em `audit_events`, `before`/`after` entram sem as cinco chaves que a anonimização LGPD retira (a mesma lista do gatilho da 0171, com teste de drift): anonimizar não quebra a cadeia, adulterar qualquer outra coisa quebra |
| `scripts/security/audit-anchor.ts` | ferramenta do operador, **só leitura** (transação READ ONLY, sem SET de sessão, URL própria em `ANCHOR_DATABASE_URL`): `compute` imprime uma linha JSON por dia; `verify --file` confere e sai com código 1 se algo mudou |

**Provas:** `audit-anchor.test.ts` 7/7 e `scripts/security/audit-anchor-db.ts` (porta 55643, 7 provas, no workflow
sintético e no gate de cobertura). O harness cobre:
- resumos íntegros das duas trilhas;
- determinismo em outra sessão (fuso de São Paulo, outro `datestyle`, READ ONLY);
- anonimização LGPD real sem quebra;
- apagar, alterar a ação, inserir retroativo e mudar chave não pessoal, cada um acusado no dia certo;
- payload da trilha da plataforma reescrito;
- sequência guardada com um dia retirado;
- nenhuma escrita.

**Limite honesto (o mesmo):** isto DETECTA depois, não impede. E só vale se os resumos ficarem onde o dono do banco
não alcança.

**O que depende de decisão (titular), sem custo novo:**
1. **Destino dos resumos.** Opções grátis com o que já existe:
   - (a) o operador roda `compute` toda semana e guarda o arquivo no Google Drive ou no e-mail do titular;
   - (b) depois, automatizar com o cron e o e-mail que já existem. A ADR-075 evitou "cron novo", então a automação
     precisa dessa decisão.
2. **Quando começar a cadeia.** Recomendação: a partir do dia em que a 0171 for aplicada no ambiente, porque antes dela
   a trilha ainda aceitava UPDATE/DELETE da aplicação.

**Para o #59:** nada a mudar na branch dele. A trilha da plataforma já é coberta pela mesma biblioteca (spec
`PLATFORM_AUDIT_ANCHOR`), como o verificador do catálogo já era. S5 segue **PARTIAL** só pelo merge do #59, pela 0171
no ambiente e pela decisão do destino.

## Atualização de 28/11/2026 (noite): ancoragem VERIFICÁVEL, com selo por carimbo de tempo RFC 3161

**Objetivo (ADR-075, "Alternativas"):** a ancoragem externa é a única defesa contra o dono do banco com DDL. Ela
DETECTA adulteração depois; não impede. **Adversário considerado:** quem altera o banco principal (DDL, dono,
superusuário) e também os arquivos que o operador guarda. Guardar só os resumos no mesmo banco, num arquivo editável,
num Drive ou num e-mail da mesma identidade não prova nada contra esse adversário. Por isso entra o selo.

| # | Ponto | Decisão técnica |
| --- | --- | --- |
| 1 | Hash e formato canônico | SHA-256. Cada linha da trilha vira texto canônico calculado no próprio SQL: todas as colunas, datas em UTC fixo e jsonb canônico; em `audit_events`, sem as 5 chaves que a anonimização LGPD retira. O resumo do dia encadeia o anterior desde o gênese `qoro/audit-anchor/v1`. O enunciado do selo, `qoro/audit-seal/v1`, tem uma linha por trilha com o período e a cabeça da cadeia, que compromete todos os dias anteriores |
| 2 | Verificação independente | carimbo de tempo **RFC 3161** de uma Autoridade de Carimbo de Tempo (TSA) de terceiro, que assina "este hash existia no instante T". Ficam duas TSAs independentes, para a falta de uma não impedir o selo. Provado em 28/11 com **DigiCert** e **Sectigo**, gratuitas, sem conta: carimbo concedido e assinatura conferida com as raízes públicas (`evidence/local-2026-11-28/s5-tsa-interoperacao.txt`). Quem reescreve a trilha depois não consegue carimbo com data antiga para a cadeia nova |
| 3 | Destino | selo e âncoras em **duas cópias com donos diferentes**: (a) a do operador (Drive ou e-mail do titular) e (b) uma **fora da administração da plataforma**, com um segundo responsável. A integridade vem da assinatura da TSA; o lugar de guarda só precisa de disponibilidade. Nunca no repositório público |
| 4 | Frequência | **selo diário** do dia anterior (janela de reescrita sem selo ≤ 48 h, o `--max-delay-hours` padrão) e **conferência semanal** do banco contra as âncoras, e também antes de cada release e em incidente. Começar com selo semanal manual só vale com o risco aceito por escrito: janela de até 7 dias |
| 5 | Acesso | `compute` e `verify` usam uma URL só de leitura própria (`ANCHOR_DATABASE_URL`; recomendado um papel só leitura dedicado), numa transação READ ONLY; `seal` e `verify-seal` não abrem banco; nenhum segredo nos arquivos |
| 6 | Retenção | âncoras e selos ficam enquanto a trilha existir, e nunca são apagados antes dela. O prazo da trilha é decisão de B6 |
| 7 | Detecção | `verify-seal`: 0 íntegro; 1 selo não confere (arquivo editado, trilha reescrita); 3 **sem selo** (lugar de guarda perdido: nunca "ok"); 4 nenhum carimbo válido. `verify` contra o banco: o dia e a quantidade de linhas |
| 8 | Resposta operacional | não "corrigir" a trilha; congelar e preservar as cópias; abrir incidente de integridade (`runbooks-operacionais.md` §5); delimitar trilha e dias; comparar com o backup; avaliar comunicação (LGPD/ANS) se houver dado afetado |
| 9 | Dado pessoal | à TSA vai só o SHA-256 do enunciado (32 bytes); as âncoras têm hashes e contagem por dia, sem dado pessoal; nenhum evento bruto sai do banco |

**Provas:**

| Prova | Resultado |
| --- | --- |
| `audit-anchor-db.ts` (banco descartável) | **8 provas**, entre elas a nova: apagar a partição inteira (`DETACH` + `DROP` pelo dono) é acusado em cada dia |
| `audit-anchor-seal-tsa.ts` (duas TSAs locais do OpenSSL no loopback, sem banco e sem rede) | **8/8**: selo com duas TSAs (só o resumo vai à TSA); trilha reescrita com âncoras recalculadas acusada; arquivo guardado editado acusado; selo forjado com o carimbo antigo recusado; TSA não confiável recusada; TSA fora do ar (com a outra no ar sai um carimbo; sem nenhuma, nada é gravado); recuperação com selo atrasado visível; sem selo = código 3 |
| unitários | `audit-anchor-seal.test.ts` 6/6 e `audit-anchor.test.ts` 7/7 |

**Limite honesto:**
- isto detecta, não impede;
- quem apaga TODAS as cópias apaga a prova. O código 3 deixa isso visível, mas não reconstrói nada; por isso a
  segunda cópia fora da administração é parte do desenho;
- o que existiu antes do primeiro selo não fica provado. Começar a cadeia no dia em que a 0171 for aplicada;
- não há imutabilidade absoluta: o administrador ainda pode alterar o banco. O que ele não consegue é fazer isso
  sem que a conferência acuse.

**O que falta para a S5 virar PASS:**
1. merge do #59 (0172). A trilha da plataforma já é coberta pelo mesmo código, sem mudança na branch dele;
2. a 0171 no DEV, depois do comercial, e a primeira cadeia selada a partir dela;
3. decisão do titular:
   - quem guarda a segunda cópia;
   - onde roda o selo diário. Rodar um workflow com segredo de leitura de Production num repositório PÚBLICO não é
     recomendado. As opções são o computador do operador ou um workflow quando o repositório voltar a ser privado.

## Atualização de 28/11/2026 (fim da tarde): selo DIÁRIO no servidor

**Decisões do fundador (ordem de 28/11):** RFC 3161 aprovado como base; execução **diária**, server-side, por
mecanismo já existente e sem custo novo; nada de workflow público com credencial de Production.

**Escolha técnica (delegada):** cron da Vercel, que já roda 21 crons do produto com `CRON_SECRET`, em vez do GitHub
Actions (repositório público). Só depois do release: até lá, nada muda em Production.

| Peça | Onde | Prova |
| --- | --- | --- |
| Carimbo RFC 3161 em JS puro (pedido DER, resposta, assinatura CMS, `messageDigest`, nonce, uso "timeStamping", validade no instante, cadeia até as raízes embutidas do Node) | `src/lib/db/audit-anchor-tsp.ts` | 9/9 com tokens REAIS da DigiCert e da Sectigo (offline); adulteração de assinatura e de instante, outro hash, raiz não confiável, nonce e lixo recusados |
| Selo diário (refaz os últimos 7 dias selados; encadeia até 31 dias novos; sela; guarda; copia) | `src/lib/db/audit-anchor-daily.ts` | 6/6: primeira execução, continuidade, já selado, divergência retroativa, autoridade fora do ar (uma basta; nenhuma = nada guardado), cópia falhou, atraso longo |
| Cron | `src/app/api/cron/audit-anchor-seal/route.ts`, `vercel.json` (03:30 UTC) | 4/4: desligado por padrão, só leitura (`BEGIN READ ONLY`), divergência = `audit.anchor.divergence` + heartbeat de erro + 500, sem token = falha |
| Cópia principal | bucket PRIVADO `audit-seals` (`src/lib/storage/audit-seals.ts`), um arquivo por dia, sem sobrescrever | — |
| Segunda cópia | e-mail para `AUDIT_SEAL_COPY_TO` (pelo Resend já contratado), com o JSON do selo e o comando `openssl ts -verify` | — |

**Sobre a segunda cópia:** o e-mail fica fora do Supabase e da Vercel: quem administra a plataforma não apaga a
caixa do destinatário. Nem o e-mail nem o bucket são imutáveis por si; a imutabilidade **verificável** vem do token
assinado pela autoridade de terceiro (uma trilha reescrita não consegue um token com data antiga). As cópias só dão
disponibilidade. Não declaro imutabilidade absoluta.

**Para ligar no release:** criar o bucket privado `audit-seals` no Supabase Storage (sem SQL), definir
`AUDIT_SEAL_COPY_TO` (endereço fora da administração da plataforma) e `AUDIT_ANCHOR_SEAL_ENABLED=true`. O primeiro selo
começa da gênese no dia anterior; os dias antes dele ficam só com a barreira append-only (0171).

**S5 EXTERNAL ANCHOR: PARCIAL** até a operação verificada no ambiente exigido (Production, depois do release), com
o #59 integrado e a 0171 aplicada.

## Atualização de 29/11/2026: configuração conferida e trava de release

- **Bucket `audit-seals` na Production (leitura `BEGIN READ ONLY`):** privado (`public = false`), RLS ligada em
  `storage.objects`, **nenhuma política** que o alcance (só a chave de serviço do servidor lê e grava), 0 objetos,
  nenhum heartbeat do selo (nunca rodou). Recomendação para o release: limitar `allowed_mime_types` a
  `application/json` e `file_size_limit` a 1 MB (escrita em Production não feita aqui).
- **Variáveis na Vercel:** `AUDIT_ANCHOR_SEAL_ENABLED` e `AUDIT_SEAL_COPY_TO` existem só em Production, com valor
  protegido (não legível pela CLI). O `CRON_SECRET` (Production e Preview) autentica o cron pelo `withCron`. O e-mail
  sai pelo Resend já contratado (`RESEND_API_KEY`, `EMAIL_FROM`).
- **Trava nova:** na Production, `AUDIT_ANCHOR_SEAL_ENABLED=true` **não basta**; o cron só roda com
  `AUDIT_ANCHOR_SEAL_PRODUCTION_GO=release-tiss-AAAA-MM-DD`, definido no release TISS autorizado. Sem ele, heartbeat
  `skipped` (`awaiting_production_go`) e nenhuma leitura do banco. Hoje o cron nem existe no deploy de Production
  (`079754d8`), e mesmo depois do merge do #55 continua parado até o GO. Leitura tolerante das variáveis: valor fora do
  formato desliga, em vez de derrubar o app.
- **Testes novos:** cron 7/7 (Production sem GO não roda; com GO roda; Preview não exige; cópia com destino inválido
  falha sem enviar); selo diário 8/8 (+ duas execuções simultâneas = um arquivo só, a outra "já selado"; armazenamento
  fora do ar = falha relatada, nada copiado, a execução seguinte recupera o dia).
- **Verificação no futuro:** o token guarda a cadeia (pedido com `certReq`) e o arquivo diário guarda o resumo SHA-256
  de cada dia. Expiração ou revogação do certificado da autoridade depois do carimbo não invalida o que já foi
  carimbado enquanto ele era válido; obsolescência do SHA-256 ou da chave da autoridade se trata com novo carimbo sobre
  os selos antigos (carimbo de arquivo, RFC 3161 encadeado), a decidir quando houver aviso do NIST/ICP.
- **#59:** sem mudança desde `c6e91bf1` (28/11). O selo lê as duas trilhas pela função única `audit-anchor.ts`; o #59
  não cria verificador paralelo.

## Atualização de 29/11/2026 (tarde): prova operacional no DEV

**Fato novo:** o fundador criou o bucket `audit-seals` também no DEV (decisão 5) e autorizou usá-lo nas provas de
persistência, verificação RFC 3161, recuperação e segunda cópia. O bucket da Production **não** autoriza ligar a
ancoragem antes do release TISS.

**Ferramenta:** `scripts/ops/audit-seal-dev-proof.ts`. Usa o mesmo código do cron: `runDailySeal`,
`supabaseAuditSealStore` e `requestVerifiedTimeStamp`. Recusa rodar se o banco ou o Supabase não forem o DEV
(`pqhkirrszzpwezdaqrai`). O banco é só lido, em transação READ ONLY conferida por `transaction_read_only = on`. Os
carimbos vêm de DigiCert e Sectigo (gratuitos). A 2ª cópia sai pelo Resend do DEV para `AUDIT_SEAL_COPY_TO`. O
armazenamento ganhou `opts.prefix`/`opts.bucket` só para os cenários de falha ficarem fora de `daily/`; o cron segue
no padrão (5 testes novos em `audit-seals.test.ts`).

**Resultado (29/11/2026 ~17:36 UTC, evidência em `evidence/local-2026-11-29/s5-dev/`):** 1ª execução com 21 PASS e
1 FAIL de **expectativa do script**: o bucket inexistente devolve lista vazia em vez de erro, e a execução termina em
`failed/store`, sem selar nem enviar. O check foi corrigido; a 2ª execução deu **21/21 PASS**.

| # | Verificação da ordem | Resultado no DEV |
| --- | --- | --- |
| 1–2 | bucket correto, acesso privado | `audit-seals` com `public=false` |
| 3 | RLS | `storage.objects` e `storage.buckets` com RLS; **0 políticas** em `storage.objects` |
| 4–5 | identidade de escrita e de leitura | só a chave administrativa do servidor; a chave pública (anônima) não lê, não lista e não grava |
| 6 | integridade do armazenamento | o Storage **recusa sobrescrever** (`upsert: false`); a chave administrativa **apaga** (limpeza da prova): por isso a integridade vem do carimbo e da 2ª cópia, nunca do bucket |
| 7–9 | cadeia, selo RFC 3161 real, assinatura | selo do dia **2026-11-28** (`clinic_audit` e `platform_audit` do DEV), resumo `12abbdba…`, **2 carimbos** (DigiCert SHA256 RSA4096 Timestamp Responder 2026 1 e Sectigo Public Time Stamping Signer R37, 17:36:04Z), conferidos em JS |
| 10–12 | guardar, ler, validar de novo | `daily/2026-11-28.json` lido de volta; tokens, enunciado e cadeias reconferidos; os dias refeitos do banco batem |
| 13–14 | evento modificado → divergência | linha inserida com data retroativa no dia selado → divergência em `clinic_audit 2026-11-28`; arquivo de âncoras editado → `statement_mismatch`; outro resumo → o token não vale |
| 15 | falha de envio | o selo principal fica guardado e `copyFailed` é relatado |
| 16 | falha do bucket | gravação fora do ar → `failed/store`, sem 2ª cópia; bucket inexistente → `failed/store`, nada selado |
| 17 | recuperação | a execução seguinte sela e guarda |
| 18 | duas execuções simultâneas | `sealed` + `already_sealed`, 1 cópia, 1 objeto |
| 19 | e-mail da 2ª cópia | Resend (DEV) aceitou, id `01a22860-dcff-7991-b40b-0936a4411135`. **Entrega a confirmar pelo destinatário** (a API não informa a entrega) |
| 20 | evidência | `s5-dev-proof-run1-resumo.md` e `s5-dev-proof-run2.txt` (sem segredo nem endereço) |

**Integração #59:** o HEAD segue `c6e91bf1` (draft, sem mudança). O verificador continua único: a ancoragem lê
`super_admin_actions` (trilha da plataforma) e `audit_events` (trilha da clínica) e não cria segundo sistema. A 0171
e a candidata do #59 (0172) seguem fora do DEV, esperando o merge do comercial.

**Production:** `AUDIT_ANCHOR_SEAL_PRODUCTION_GO` **não** foi configurada; o cron continua `awaiting_production_go`.
**S5 DEV INTEGRATION: PASS** no alcance acima. Falta a confirmação de chegada do e-mail para fechar o item 19 por
completo. **S5 PRODUCTION ENABLED: NO.** A P12.10 só fecha com a 0171 aplicada e a operação depois do release.

## 30/11/2026 — #59 integrado, 0171 e 0172 no DEV, segunda cópia entregue

- **Integração:** o #59 entrou no #55 por merge (`d8705d02`, com os commits do autor intactos). A candidata 0165 virou
  a **0172** com os mesmos bytes (`76ae66a4…`), com pin no manifesto de composição e depois da 0171.
- **Verificador único (parte 2 da ADR-075):** `PLATFORM_AUDIT_BARRIER` entrou em `src/lib/db/append-only-barrier.ts`, ao
  lado da trilha da clínica, na mesma `/api/health?deep=1`. A trilha da plataforma também acusa INSERT devolvido aos
  papéis do app. Não existe segundo sistema de auditoria.
- **DEV:** 0171 e 0172 aplicadas em 30/11 02:19 UTC, com pós-voo 20/20 (`evidence/local-2026-11-29/dev-0171-0172/`).
- **Ancoragem com a barreira:** o harness de ancoragem agora prova as duas coisas. Primeiro, a barreira recusa o dono.
  Depois de desligar os gatilhos por DDL (o limite honesto), as adulterações são acusadas no dia certo (8/8 no CI).
- **Segunda cópia:** o Resend DEV marca o envio `01a22860…` como `delivered`. O conteúdo confere com o selo: dia
  2026-11-28, cabeças `944e417e…` e `1d6ac01f…`, carimbos DigiCert e Sectigo. O corpo não tem dado pessoal
  (`evidence/local-2026-11-29/s5-dev/s5-segunda-copia-entrega.md`). Só a confirmação de que a mensagem está na caixa de
  entrada continua humana.
- **Production:** nada aplicado. A 0171/0172 e o selo esperam o release TISS (`--expect-to` +
  `TISS_PRODUCTION_DDL_GO`, `AUDIT_ANCHOR_SEAL_PRODUCTION_GO`).
