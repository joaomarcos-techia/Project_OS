# S6-A: documento de identificação do usuário (requisito 41), implementação de 30/11/2026

**Origem da decisão:** diretriz empresarial do fundador, enviada por prompt em 30/11/2026 (noite): "S6-A: unicidade do
documento no âmbito de cada clínica, com exceção controlada para o mesmo profissional que atende em clínicas
distintas". O prompt autoriza também a implementação técnica conservadora e uma migration adicional no DEV.

**O que esta página NÃO é:** declaração de conformidade com a ANS. O conflito com a leitura literal do requisito 41
("dois usuários no sistema") continua aberto como a pergunta 4 da consulta à ANS (`pacote-decisoes-externas-20261130.md`
§2). A escolha S6-A não é dispensa regulatória.

## 1. Texto integral do requisito (Componente de Segurança e Privacidade 202511, requisito 41, obrigatório desde 2018)

> a) Identidade única: toda pessoa usuária do sistema deverá ser identificada individualmente. b) Vinculação a número
> legal e único: toda pessoa usuária do sistema deverá ser vinculada minimamente a um documento de identificação
> pessoal unívoco. c) Unicidade de identificação de usuários: a informação de identificação de tal documento deverá
> ser validada na inclusão ou alteração de pessoas para garantir a unicidade, ou seja, o sistema não deve permitir a
> associação de um mesmo documento de identificação a dois usuários no sistema. d) Exclusão de usuários: Para fins de
> responsabilização, não deve ser possível remover o cadastro ou vínculo de usuários e profissionais de saúde do
> sistema, caso alguma operação tenha sido realizada pelo mesmo. Que seja possível inativar usuário, apesar de não
> poder excluir, e que o inativo não consiga fazer login/acessar.

Fonte: `data/tiss/seguranca/202511/requisitos.json` (id 41), extraído do pacote oficial da ANS.

## 2. Item a item

| Item | Como o Qoro atende | Estado |
| --- | --- | --- |
| a) identidade individual | cada login é um `auth.users` + `profiles` próprio (ADR-032); nada de usuário compartilhado | atendido (já existia) |
| b) documento unívoco | profissional de saúde: registro no conselho do perfil TISS (conselho, número, UF; Lei 6.206/1975, art. 1º). Demais usuários das clínicas no alcance TISS e o suporte da plataforma: CPF, cifrado | **implementado em 30/11 (0173)**; exigido na operação de Convênios quando o perfil TISS for ligado |
| c) unicidade validada na inclusão/alteração | o banco recusa o mesmo documento em dois usuários da **mesma clínica**, contando os inativos: índice único do conselho normalizado (`012345` = `12.345` = `12345`) e índice único do HMAC do CPF. A mensagem diz o que fazer (reativar o usuário existente). Dois registros simultâneos: um entra, o outro é recusado | **implementado**, com a **exceção S6-A** abaixo |
| d) não excluir quem operou; inativo sem acesso | inativar (`ativo = false`) bloqueia o login (`USER_DISABLED`); exclusão lógica (`deleted_at`). O documento fica preso ao usuário e não muda de dono nem de autor (gatilho da 0173) | atendido (já existia) + reforço da 0173 |

**Inclusão de pessoas (item c):** no Qoro, a pessoa é convidada antes de ter documento. Com o perfil TISS ligado, ela não
opera Convênios enquanto não estiver vinculada a um documento (portão `gate()` de `actions.ts`), e a unicidade é
conferida no momento do vínculo e em cada troca. Leitura adotada: no recorte TISS, a "inclusão" da pessoa é o vínculo
ao documento. Isso fica registrado como interpretação nossa, não como texto da ANS.

## 3. A exceção S6-A (o que fica diferente da leitura literal)

- **Regra literal:** um documento, um usuário "no sistema".
- **Exceção:** o mesmo profissional que atende em duas clínicas tem um usuário em cada uma (o modelo atual é um login
  por clínica, ADR-032), com o mesmo registro no conselho. Em cada clínica, o registro identifica um único usuário.
- **Por que:** bloquear o profissional na segunda clínica (S6-B) impede o atendimento sem ganho de segurança dentro
  de cada clínica; decompor pessoa → vínculo (S6-C) é mudança grande de identidade, fora do release.
- **Salvaguardas entre clínicas:**
  - permissões independentes (cada usuário tem os papéis da sua clínica);
  - trilha segregada (`audit_events` por clínica, append-only desde a 0171);
  - prontuário e financeiro isolados por RLS (nenhuma consulta junta clínicas);
  - o CPF usa **HMAC com domínio por clínica**: o mesmo CPF em duas clínicas gera hashes diferentes, então nem o
    banco associa as identidades entre clínicas. O registro no conselho é dado público e não é cruzado pelo app.
- **Risco residual:** a ANS responder que a unicidade vale na plataforma inteira. Nesse caso: índice global (S6-B)
  ou decomposição (S6-C) antes de ampliar o piloto. Para a S6-B, o CPF pode ser recalculado a partir da cifra, sem
  pedir de novo.
- **Outros riscos residuais:** inscrição do profissional em mais de uma UF (são inscrições diferentes); a mesma
  pessoa com conselho num usuário e CPF noutro, na mesma clínica (documentos de tipos diferentes não são comparáveis
  sem pedir CPF a todos, o que a minimização descarta).

## 4. Implementação (branch `feat/convenios-s6a-glosa-resposta-20261130`)

| Peça | Onde |
| --- | --- |
| Migration | `drizzle/migrations/0173_user_identity_documents.sql`: função `hi_council_number_key` (IMMUTABLE), conferência de duplicidade que **aborta sem corrigir nada**, índice único do conselho por clínica, tabela `user_identity_documents` fora do alcance dos papéis da aplicação (sem GRANT a `anon`/`authenticated`; o `qoro_runtime` bloqueado pela RLS forçada sem política, provado no DEV; o pool administrativo lê e grava), CHECK que recusa CPF em claro, gatilho que prende o documento ao usuário e à clínica |
| Reversão | `docs/convenios/migrations/0173_user_identity_documents.rollback.sql` (apaga os CPFs registrados: preferir reverter o código) |
| Serviço | `src/contexts/health-insurance/internal/user-document-service.ts`: `decideUserDocument`, `registerMemberCpf`, `registerPlatformStaffCpfTx`, `listMemberDocumentStatus`, `memberHasDocument` |
| Tela da clínica | Convênios › Configuração › "Documento dos usuários (requisito 41 da ANS)", só para quem administra Convênios (owner e gestor); CPF mostrado como `***.***.***-NN` |
| Suporte da plataforma | `/admin/documento` (super admin com AAL2 registra o próprio CPF; trilha em `super_admin_actions` só com o tipo) |
| Portão | `actions.ts` `gate()`: com `TISS_SECURITY_PROFILE_ENFORCE=true`, quem não tem documento não opera Convênios. Desligado = nenhum efeito |
| Antes da DDL | sem a 0173 no banco (Production em 0168, etapa A do release), a tela avisa "chega com o release" e a gravação recusa com mensagem clara, sem quebrar |

**Proteção do CPF:** cifra AES-256-GCM com chave derivada por clínica (`encryptForTenant`, ADR-012); HMAC de busca com
o sal de busca existente (nenhum segredo novo, nenhum custo); só os 2 dígitos verificadores em claro; a trilha guarda
apenas "registrado/substituído" e o tipo; nenhuma mensagem de erro repete o que foi digitado; nada em URL, log ou
telemetria. O CPF do paciente não é tocado (regra própria no cadastro de pacientes, onde é **obrigatório**; ver a
correção de 01/12 no §4.1).

### 4.1 Aviso de coleta do CPF (01/12/2026, autorizado pelo fundador; revisão jurídica PENDENTE)

`src/components/shared/cpf-collection-notice.tsx`, mostrado **antes** de qualquer campo de CPF:

| Tela | Variante | Quando aparece |
| --- | --- | --- |
| Convênios › Configuração › Documento dos usuários | `member` (quem administra registra o CPF de outra pessoa) | registro instalado, clínica no alcance TISS e ao menos um usuário **ativo** sem conselho; nunca para recepção/financeiro/médica (a situação nem é lida) |
| `/admin/documento` | `self` (o suporte registra o próprio) | registro instalado; o guard de super admin AAL2 vem antes |

Conteúdo, conferido contra o código: **para quem** (só sem conselho, só no alcance TISS; suporte só o próprio);
**por que** (requisito 41, só para isso); **o que depende** (com o perfil TISS em vigor, sem documento não opera
Convênios; agenda e pacientes não dependem); **como é protegido** (cifrado com a chave da clínica/plataforma, busca
por código próprio de cada clínica, unicidade na clínica, fora de log, trilha, URL, erro e monitoramento, não vai à
operadora nem vira identificador público); **quem vê** (só a máscara de 2 dígitos; a trilha guarda "registrado",
nunca o número); **alternativa** (profissional pelo conselho, número e UF; o aviso não trata do CPF de paciente);
**direitos** (art. 18 da LGPD; clínica controladora e Qoro operador, como diz a Política; correção pela própria tela);
link para a Política de Privacidade. Na variante `member`, pede que a pessoa seja informada antes do registro.

**Correção factual (01/12/2026, tarde):** textos anteriores (este documento, o pacote de decisões de 30/11, o
cabeçalho do serviço e um parágrafo da tela de configuração) diziam que o CPF do paciente "continua opcional". No
Qoro ele é **obrigatório** no cadastro do paciente (`CreatePatientSchema`, formulário rápido da agenda e agente; colunas
`cpf_encrypted` e `cpf_hash` NOT NULL, únicas por clínica). A S6-A não muda isso. Os textos foram corrigidos; tornar
o CPF de paciente opcional seria decisão de produto (e DDL), fora desta frente.

**Política de Privacidade:** a seção 3 dizia "CPF (armazenado com hash)" e "CPF" de toda a equipe. Correção preparada
no repositório da landing (PR #8 de `landing_page`, sem merge): cifra + código de verificação (HMAC) só para
comparar, CPF da equipe só do titular da cobrança e dos usuários do Padrão TISS sem conselho. A publicação depende do
fundador (a Política promete aviso de 15 dias para alteração relevante).

Fora do aviso, de propósito:

- **Base legal:** o texto não declara base legal e não tem caixa de consentimento (o tratamento não depende de
  consentimento). A base legal é decisão jurídica (B6), ainda não tomada; a sugestão técnica antiga (art. 7º, II) não
  foi validada e não aparece na tela.
- **Comunicação a terceiros:** nenhum e-mail ou mensagem em massa; quem administra informa a pessoa.

Pontos para a revisão jurídica (B6), sem alteração nesta rodada:

1. A Política de Privacidade publicada descreve o CPF como "armazenado com hash" (seção 3) e "cifrado, com código de
   busca (HMAC)" (seção 7). O sistema faz o segundo; a seção 3 merece ajuste.
2. A Política não menciona o Padrão TISS nem o CPF de usuários para o requisito 41.
3. A Política não nomeia o encarregado; o canal é o WhatsApp oficial.
4. Base legal do CPF de usuários no alcance TISS e prazo de retenção depois que o usuário sai da clínica.

Testes: `cpf-collection-notice.test.tsx` (itens exigidos, link, sem consentimento, fidelidade ao sistema, variantes),
`convenios/configuracao/page.test.tsx` (aviso antes do campo; conselho, inativo, fora do alcance, sem 0173 e perfis
sem configuração não veem campo nem aviso; sem módulo/assinatura nada é lido) e `admin/documento/page.test.tsx`.

## 5. Testes

- **Unitários** (`user-document-service.test.ts`, 15): política por alcance, máscara, recusas antes do banco sem
  repetir o CPF, trilha só com o tipo, leitura sem a coluna cifrada, estrutura da 0173 e da 0174, portão só com o
  perfil ligado.
- **Banco descartável** (`scripts/security/user-identity-documents-db.ts`, 9 provas, no CI):
  1. 0173 sobre banco em 0172 com registro repetido escrito de outro jeito: aborta sem aplicar nada; resolvido por
     uma pessoa, aplica;
  2. conselho único por clínica (4 grafias, dono inativo), aceito em outra clínica, outra UF é outra inscrição;
  3. CPF cifrado (a chave de outra clínica não abre), HMAC diferente entre clínicas, trilha sem o documento;
  4. recusas: inválido, fora do alcance, outra clínica, profissional com conselho, repetido (também de inativa);
  5. banco: `authenticated`/`anon` sem acesso, CPF em claro recusado, documento preso a usuário e clínica;
  6. concorrência do CPF e do conselho;
  7. situação por usuário e portão;
  8. suporte da plataforma;
  9. reversão, e o comportamento sem a 0173.
- **Pré-voo real, só leitura (30/11, 18:37 e 20:57 UTC):** DEV 29 perfis TISS em 25 clínicas e Production 0. Grupos
  repetidos: **0** nos dois bancos. A 0173 aplica sem abortar
  (`evidence/local-2026-11-30/s6a-glosa-noite/precheck-readonly.json`).

## 6. Antes de ligar o perfil TISS para usuário real (checklist; nada disto é feito agora)

1. ~~Aplicar 0173 na Production com o release (GO específico).~~ **Feito em 01/12/2026** (ledger 175).
2. Aviso ao usuário sobre a coleta do CPF: **implementado em 01/12/2026** (§4.1, exibição autorizada pelo fundador);
   **revisão jurídica pendente** (base legal, retenção e ajustes da Política). Coletar CPF de usuário real só com o
   aviso publicado na Production e a clínica piloto escolhida.
3. Registrar o documento de todos os usuários ativos da clínica piloto: a tela mostra quem falta.
4. Registrar o CPF do suporte em `/admin/documento`.
5. Só então `TISS_SECURITY_PROFILE_ENFORCE=true`.
