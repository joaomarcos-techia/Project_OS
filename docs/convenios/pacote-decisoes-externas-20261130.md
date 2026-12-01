# Pacote único de decisões externas do Convênios/TISS (30/11/2026)

**Para:** o fundador (seções 1, 2, 5 e 6), o revisor jurídico (seção 3) e a operadora piloto (seção 4).
**Estado:** engenharia pronta para release; **TISS em Production = NO-GO** até o GO específico. Nada aqui é parecer
jurídico, resposta da ANS ou homologação de operadora. Cada item diz o que já está provado e o que falta decidir.

Estado lido em 30/11/2026, só leitura (atualizado às 14h UTC):
- `main` em `d475a3cd`;
- `app.qoro.dev` em `dpl_A26WSLDX…` (`dc094dcf`, comercial) até 18:12Z; desde então em `dpl_2x5E9jGY…` (`613fa7e6`,
  UI comercial, promovido pela frente comercial; **sem código TISS**: não contém o #55 nem o #72);
- ledger da Production com 169 linhas (última 0168); DEV com 173 (0172);
- PR #72 com os resíduos técnicos e a segurança do release.

## Atualização de 30/11 (noite): GO mestre de conclusão

| Item | Estado | Onde |
| --- | --- | --- |
| S6 | **variante S6-A**: diretriz empresarial do fundador, enviada por prompt em 30/11 (noite). Implementação conservadora feita: migration **0173**, tela, suporte e portão. **Não** é declaração de conformidade: a pergunta 4 segue na ANS | §1 e `s6a-documento-usuario.md` |
| S9-E1 (alcance) | **APROVADA** como exceção decidida, conferida contra o texto integral | §2.1 |
| S9-E4 (requisito 43) | **APROVADA** para o gerenciador de senhas. Achado novo, resolvido sem exceção: o botão "Mostrar senha" do login e da redefinição sai quando o perfil TISS estiver ligado | §2.2 |
| S9-E5 (requisito 77) | **CONDICIONAL**: bcrypt custo 10 conferido nos dois bancos; a consulta à ANS precisa ser enviada antes de passar da primeira clínica, e há condições de suspensão | §2.3 |
| ANS | **4 PREPARADAS / 0 ENVIADAS / 0 RESPONDIDAS**; o envio exige a identificação da empresa (é do fundador) | §2 |
| Data da resposta ao recurso de glosa | corrigida: o app confere no calendário da clínica, e a migration **0174** é a segunda camada no banco | `liberacao-p15-8-p15-9.md` §0 |
| Backup do release | decisão **B**: restauração não comprovada; risco específico e alternativa proporcional para o fundador decidir | §7 |
| Release | cadeia **0169–0174**, preparada e não aplicada; etapas A–D | §8 e `liberacao-p15-8-p15-9.md` §0 |

**Como ler "§1–§2":** o §1 é a **S6**. O §2 traz as **três exceções da S9** (perguntas 1, 4 e 5 à ANS), cada uma
agora com decisão e texto de aprovação próprios (§2.1 a §2.3). Não há uma "S9 §1" e uma "S9 §2" separadas: o
relatório anterior se referia às seções deste pacote.

---

## 1. S6 — documento do usuário (requisito 41) — proposta única

**O que a S6 é (e o que não é):** o requisito 41 do Componente de Segurança e Privacidade (202511) fala da **pessoa
usuária do sistema** (equipe da clínica e suporte), não do paciente. Nada desta proposta muda o cadastro do paciente:
o CPF do paciente segue a regra do cadastro de pacientes (obrigatório no Qoro; fora do requisito 41), a guia
identifica o beneficiário pela carteirinha e pelo nome, e a carteirinha
segue a minimização já aprovada (B6).

**Alternativa recomendada (b):**

| Usuário | Documento unívoco | Por quê |
| --- | --- | --- |
| Profissional de saúde | registro no conselho: conselho + número + UF (já cadastrado no perfil TISS e usado nas guias) | identidade profissional por lei (Lei 6.206/1975, art. 1º); nenhum dado novo |
| Demais usuários (recepção, financeiro, gestão sem conselho, suporte que acessa a clínica) | CPF, cifrado por clínica, com hash para unicidade | a Carteira de Identidade Nacional usa o CPF como número único (Decreto 10.977/2022); o RG estadual não é unívoco no país |

- **Onde vale:** só nas clínicas no alcance do perfil de segurança TISS (`tiss-scope.ts`: clínica com dado TISS).
  Fora dele, nenhum documento de usuário é coletado.
- **Unicidade:** o mesmo documento não pode estar ligado a dois usuários **ativos da mesma clínica**. Quem
  operou é inativado, nunca excluído (o `deleted_at` já existe).
- **Alternativas descartadas:**
  - (a) CPF de todos os usuários: coleta mais do que o necessário, porque o profissional já tem identidade por lei;
  - (c) nenhum documento: não atende o requisito 41.

| Dimensão | Avaliação |
| --- | --- |
| Clínica | nada muda no atendimento; o profissional não digita nada novo |
| Privacidade | CPF só de quem não tem conselho, só nas clínicas TISS, com finalidade escrita (R41 da RN ANS 501/2022: obrigação regulatória, LGPD art. 7º, II); cifrado; nunca inteiro na tela nem em log |
| Técnico | migration nova (colunas cifradas no perfil do usuário e índice de unicidade por clínica), campo no convite e no perfil, harness e E2E. Só DEV até o release. **Não implementado:** depende desta aprovação |
| Financeiro | nenhum custo externo |
| TISS | o XML não carrega documento do usuário; o executante já sai com conselho, número, UF e CBO |
| Risco residual | (1) a ANS pode ler o R41 como "CPF de todos" (pergunta 3, já pesquisada; interpretação sustentada); (2) profissional em duas clínicas tem dois usuários com o mesmo registro, um por clínica; (3) inscrição em mais de uma UF |

**Texto para aprovação (S6):**

> Aprovo a decisão S6 assim: (1) nas clínicas no alcance do perfil de segurança TISS, cada usuário fica vinculado a
> um documento unívoco: o profissional de saúde pelo registro no conselho (conselho, número e UF), e os demais
> usuários pelo CPF, cifrado e guardado só para atender o requisito 41 do Componente de Segurança e Privacidade
> do Padrão TISS; (2) o mesmo documento não pode estar ligado a dois usuários ativos da mesma clínica; (3) fora do
> alcance TISS nenhum documento de usuário é coletado; (4) o CPF do paciente continua opcional; (5) usuário que
> operou é inativado, nunca excluído; (6) a implementação fica no DEV até o release TISS, e o aviso ao usuário
> sobre a coleta é aprovado antes da Production.

**Correção factual (01/12/2026):** o item (4) partiu de uma premissa errada. No Qoro o CPF do paciente é obrigatório
no cadastro desde antes do TISS. O texto aprovado fica como foi aprovado; a leitura correta do item (4) é "a S6-A não
muda o CPF do paciente" (`s6a-documento-usuario.md` §4.1).

### 1.1 Análise complementar (30/11, tarde)

**Requisito (texto, Componente de Segurança e Privacidade 202511, requisito 41):** "toda pessoa usuária do sistema
deverá ser vinculada minimamente a um documento de identificação pessoal unívoco [...] o sistema não deve permitir
a associação de um mesmo documento de identificação a dois usuários no sistema."

| Ponto | Exigência regulatória | Escolha de arquitetura |
| --- | --- | --- |
| Vincular cada usuário a um documento unívoco | **sim** (requisito 41) | qual documento: conselho para o profissional e CPF para os demais |
| Não repetir o documento entre dois usuários | **sim, "no sistema"** | o escopo da unicidade (ver o achado abaixo) |
| CPF de todos | **não** está escrito; o texto pede "documento unívoco" | descartado: o profissional já tem identidade por lei |
| CPF do paciente | **fora** do requisito 41 (que trata de quem usa o sistema) | não muda (regra do cadastro de pacientes, onde é obrigatório) |
| Coleta fora das clínicas TISS | depende da pergunta 1 à ANS (§2.1) | só no alcance TISS |

**Achado que muda o desenho (precisa da sua escolha):**
- No modelo atual (ADR-032), cada login pertence a uma única clínica (`profiles.id = auth.users.id`, um
  `clinic_id`).
- Um profissional que atende em duas clínicas tem, portanto, **dois usuários** com o mesmo registro no conselho.
  O índice atual também é por clínica (`profiles_clinic_crm_unique`).
- A leitura literal do requisito ("dois usuários no sistema") não admite isso.

| Opção | Atende o texto literal? | Efeito na clínica | Efeito técnico |
| --- | --- | --- | --- |
| **S6-A (recomendada agora):** unicidade entre os usuários **ativos da mesma clínica**; o profissional em duas clínicas fica com um usuário em cada, com o mesmo registro, como **exceção decidida** até a decomposição pessoa → vínculo da ADR-032 | **não** no caso multiclínica (exceção registrada) | nenhuma: o profissional entra nas duas | migration pequena (colunas do documento e índice por clínica) |
| S6-B: unicidade na **plataforma inteira** já agora | sim | o profissional de duas clínicas é **bloqueado** no perfil TISS da segunda até a decomposição do modelo | índice global; fluxo de suporte para consolidar |
| S6-C: decompor já pessoa → vínculo (um login, várias clínicas) | sim | nenhuma | mudança grande de identidade (ADR-032), fora do release |

**Minimização (LGPD):**
- O profissional não informa nada novo (conselho, número e UF já estão no perfil TISS).
- O CPF só é coletado de quem não tem conselho, só nas clínicas TISS e com finalidade escrita (obrigação
  regulatória, LGPD art. 7º, II).
- Fica cifrado e é exibido mascarado (`***.***.***-12`) só a quem administra a clínica. Nunca vai para log,
  telemetria ou URL, e não serve de identificador público.
- A unicidade usa **HMAC com chave secreta**, não SHA simples: o espaço do CPF é pequeno, e um hash simples seria
  revertido por força bruta.

**Profissional × administrativo:**
- O registro no conselho é dado público, consultável no conselho.
- O CPF é dado pessoal com risco de fraude. Por isso só para quem não tem outro documento unívoco.

**Implementação:**
- **Ainda não feita.** O índice de unicidade depende da escolha S6-A/S6-B acima, e começar antes seria retrabalho
  na migration.
- Também entra numa migration nova, depois da 0172, cujo número precisa ser coordenado com as outras frentes, e
  exige o aviso ao usuário aprovado.
- **Logo depois da sua escolha:** migration candidata fora do journal, ensaio no cluster descartável (unicidade,
  cifra, máscara, RLS, recusa de CPF inválido, nada em log) e E2E do convite e do perfil.
- O release 0169–0172 **não depende disso**, porque o perfil TISS segue desligado na Production.

**Texto para aprovação (S6, com a variante):**

> Aprovo a decisão S6 assim: (1) nas clínicas no alcance do perfil de segurança TISS, cada usuário fica vinculado a
> um documento unívoco: o profissional de saúde pelo registro no conselho (conselho, número e UF), e os demais
> usuários pelo CPF, cifrado, exibido só mascarado a quem administra a clínica e guardado só para atender o
> requisito 41 do Componente de Segurança e Privacidade do Padrão TISS; (2) **variante S6-A**: o mesmo documento
> não pode estar ligado a dois usuários ativos da mesma clínica, e o profissional que atende em mais de uma clínica
> fica com um usuário por clínica como exceção decidida até a decomposição pessoa → vínculo da ADR-032, pergunta
> incluída na consulta à ANS; (3) fora do alcance TISS nenhum documento de usuário é coletado; (4) o CPF do
> paciente continua opcional; (5) usuário que operou é inativado, nunca excluído; (6) a implementação fica no DEV
> até o release TISS, e o aviso ao usuário sobre a coleta é aprovado antes da Production.

(Item (4): ver a correção factual de 01/12 acima; o CPF do paciente é obrigatório no cadastro e a S6-A não o muda.)

(Para a variante S6-B, troque o item 2 por: "o mesmo documento não pode estar ligado a dois usuários ativos na
plataforma; o profissional de mais de uma clínica só usa o perfil TISS em uma delas até a decomposição do modelo".)

**Estado em 30/11 (noite):**
- **Variante S6-A escolhida** por diretriz empresarial do fundador, enviada por prompt em 30/11 (noite). Fica
  registrada como diretriz, não como assinatura do texto acima.
- **Implementação técnica conservadora feita no DEV:** migration 0173, tela, suporte e portão. Detalhes, texto
  integral do requisito 41 e testes em `s6a-documento-usuario.md`.
- **Mudança em relação à proposta:** a unicidade conta também os usuários **inativos** da clínica, não só os ativos.
  O requisito fala em "dois usuários no sistema", sem distinguir, e assim o índice único fecha a corrida sem gatilho.
  Quem volta é reativado, não recadastrado.
- **Conformidade regulatória: não declarada.** O caso multiclínica é exceção decidida pela empresa, com a pergunta 4
  aberta na ANS.
- **Antes de usuário real** (§6 de `s6a-documento-usuario.md`): aviso de coleta aprovado, documentos registrados e
  perfil TISS ligado.

---

## 2. As três perguntas residuais à ANS (1, 4 e 5)

A redação completa das cinco perguntas está em `consulta-regulatoria-s9.md` §4. As perguntas 2 e 3 têm
interpretação sustentada e não dependem da ANS. Abaixo estão as três que ficam com incerteza.

| # | Pergunta (resumo fiel) | Fundamento | Evidência e medida já adotada | Dúvida que só a ANS resolve |
| --- | --- | --- | --- | --- |
| 1 | O componente vale para a plataforma inteira ou só para as clínicas que trocam dados TISS? | escopo da norma: "todos os sistemas e portais que tratam os dados que fazem parte do Padrão TISS" | requisitos de sistema valem na plataforma inteira; os de usuário (67, 81, 82, 83) valem nas clínicas com dado TISS e para o suporte nelas (`tiss-scope.ts`; modo `platform` pronto, desligado) | se 67/81/82/83 valem também para clínicas sem nenhum dado TISS |
| 4 | O requisito 43 obriga a bloquear gerenciadores de senha, ou basta o sistema não memorizar nem exibir credenciais? | requisito 43 (memorização e visualização de dados anteriores) | o Qoro não memoriza nem lista logins, a senha é mascarada e sai do campo depois do erro (3 testes); `autocomplete="off"` não adotado: navegadores o ignoram em login (MDN), a acessibilidade exige `current-password` (WCAG 2.1, 1.3.5) e o NIST SP 800-63B-4 manda permitir gerenciadores | se a leitura literal do 43 exige `autocomplete="off"` |
| 5 | bcrypt com custo adequado atende o requisito 77, ou ele exige um algoritmo com saída de 256 bits? | requisito 77 ("no mínimo igual a 256 bits") | senhas no Supabase Auth em bcrypt; o histórico da S4 já usa scrypt com saída de 256 bits | qual métrica os "256 bits" medem: saída, chave ou força |

**Pesquisa de 30/11:** não há FAQ nem orientação oficial publicada sobre os requisitos 43 e 77. O componente vigente
continua o **202511**: a página de setembro de 2026 traz o Componente Organizacional 202609 e mantém o de segurança.

**Canal oficial:** Central de Atendimento a Operadoras e Prestadores, no portal da ANS (gov.br/ans), formulário de
prestador; ou o Disque ANS, 0800 701 9656. O protocolo exige identificação da empresa, por isso quem envia é o
fundador. Eu não tenho acesso nem autorização para protocolar.

**Texto pronto para o formulário (copiar e colar):**

> Assunto: Padrão TISS — Componente de Segurança e Privacidade 202511: interpretação de três requisitos.
> Somos fornecedores de software de gestão para clínicas, com emissão de guias TISS 4.03.00 em uma plataforma
> SaaS com várias clínicas. Pedimos a interpretação da ANS para: (1) Alcance: os requisitos 67, 81, 82 e 83, que
> tratam do usuário (complexidade, expiração e histórico de senha, bloqueio por inatividade), valem para todos os
> usuários da plataforma ou só para os usuários das clínicas que tratam dados do Padrão TISS? (2) Requisito 43: ele
> exige impedir o uso de gerenciadores de senha do próprio usuário (por exemplo `autocomplete="off"`), ou é atendido
> quando o sistema não memoriza, não lista e não exibe credenciais digitadas antes? (3) Requisito 77: a expressão
> "algoritmo criptográfico no mínimo igual a 256 bits" se refere ao tamanho da saída do hash? Uma função de
> derivação de senha adaptativa com sal (bcrypt, com custo adequado) atende o requisito? (4) Requisito 41, em
> plataforma SaaS com várias clínicas: a vedação de associar "um mesmo documento de identificação a dois usuários
> no sistema" vale por clínica (o ambiente de cada clínica) ou na plataforma inteira, quando o mesmo profissional
> atende em duas clínicas com um usuário em cada?

(O item 4 do formulário é novo, de 30/11 à tarde: veio da análise da S6, §1.1. As perguntas originais 1, 4 e 5
seguem com o mesmo texto.)

**Correspondência e estado (30/11, noite):**

| Item do formulário | Pergunta de origem (`consulta-regulatoria-s9.md` §4) | Requisitos | Decisão enquanto não há resposta | Estado |
| --- | --- | --- | --- | --- |
| (1) Alcance | pergunta 1 | 67, 81, 82, 83 (escopo do componente) | S9-E1 aprovada (§2.1) | preparada, não enviada |
| (2) Gerenciador de senhas | pergunta 4 | 43 | S9-E4 aprovada (§2.2) | preparada, não enviada |
| (3) Armazenamento da senha | pergunta 5 | 77 | S9-E5 condicional (§2.3) | preparada, não enviada |
| (4) Unicidade multiclínica | nova (S6, §1.1) | 41 | S6-A (§1) | preparada, não enviada |

**ANS QUESTIONS: 4 PREPARED / 0 SUBMITTED / 0 ANSWERED.** Nenhum protocolo existe. O formulário de prestador da
Central de Atendimento exige identificar a empresa e quem responde por ela, então o envio é ato do fundador. Eu não
tenho acesso institucional nem autorização para me identificar como a empresa.

**Passo a passo do envio (até o último clique):**
1. Abrir gov.br/ans › Central de Atendimento a Operadoras e Prestadores › formulário de prestador (ou ligar 0800 701
   9656).
2. Identificação: razão social e CNPJ da empresa, nome e contato de quem responde.
3. Assunto e corpo: o texto do bloco acima, sem mudar.
4. Guardar o número de protocolo e a data na seção "Protocolo do envio" de `consulta-regulatoria-s9.md`. É a condição da S9-E5
   para passar da primeira clínica.

**Enquanto a ANS não responde (decisão do fundador):**

- P12.8 fecha com o critério do plano: "decisões S1–S9 aprovadas e cada obrigatório atendido **ou com exceção
  decidida**". A resposta da ANS não é pré-requisito se o fundador aceitar as interpretações acima como exceção
  decidida, com o risco residual registrado.
- As três exceções agora têm decisão separada (§2.1 a §2.3). Você pode aprovar uma e recusar outra.
- **Nenhuma das três cria privilégio, acesso ou permissão para alguém.** Todas tratam do alcance e da forma de
  controles de autenticação.

**Pesquisa de 30/11 (tarde), fontes oficiais da ANS:**
- o Componente de Segurança e Privacidade vigente continua o **202511**;
- o Organizacional é o **202609** (vigência a partir de 01/10/2026, implantação até 31/12/2026);
- não há versão posterior nem resposta ou FAQ publicada sobre os requisitos 41, 43, 67, 77, 81, 82 e 83.
- **Ausência de resposta não é autorização:** é interpretação técnica nossa, registrada como exceção decidida.

### 2.1 Exceção S9-E1 — alcance dos requisitos de usuário (pergunta 1)

| Dimensão | Avaliação |
| --- | --- |
| Regra original | o componente vale para "todos os sistemas e portais que tratam os dados que fazem parte do Padrão TISS" |
| Exceção | os requisitos de usuário 67, 81, 82 e 83 (complexidade, expiração e histórico de senha, bloqueio por inatividade) valem para os usuários das clínicas com dado TISS e para o suporte nelas, e não para clínicas sem nenhum dado TISS. Os requisitos de sistema valem na plataforma inteira |
| Necessidade | operacional: expiração de senha e bloqueio por inatividade em clínicas sem convênio trazem atrito sem proteger dado TISS, e o NIST SP 800-63B desaconselha expiração periódica |
| Segurança | as demais defesas valem para todos: limite de tentativas, MFA disponível, sessão revogável e trilha |
| LGPD | neutra (não coleta nada) |
| Risco | a ANS ler "a plataforma inteira" |
| Auditoria | o alcance é decidido pelo DADO (`tiss-scope.ts`): a clínica entra sozinha ao ter o primeiro dado TISS, sem passo manual que possa esquecer |
| Reversão | **imediata:** o modo `platform` está pronto e desligado |
| Alternativa mais restritiva | ligar o modo `platform` já. É possível, com atrito para quem não usa convênio |
| Revogação | resposta divergente da ANS, ou exigência de operadora em contrato |

**Recomendação:** aprovar.

> **Texto (S9-E1):** Aprovo como exceção decidida que os requisitos de usuário 67, 81, 82 e 83 do Componente de
> Segurança e Privacidade valham para os usuários das clínicas com dado TISS e para o suporte nelas, com o alcance
> decidido pelo dado (`tiss-scope.ts`), e que os requisitos de sistema valham na plataforma inteira. Se a ANS
> responder que valem para todos, o modo `platform` é ligado antes de ampliar o piloto.

### 2.2 Exceção S9-E4 — gerenciadores de senha (pergunta 4, requisito 43)

| Dimensão | Avaliação |
| --- | --- |
| Regra original | a interface "deve impedir a memorização e a visualização de dados anteriores (lista de logins já digitados, lembrança automática de senhas associadas a um login)" |
| Exceção | o Qoro não memoriza, não lista e não exibe credenciais: a senha é mascarada e sai do campo depois do erro (3 testes). O gerenciador de senhas **da própria pessoa** é permitido (`autocomplete="current-password"`) |
| Necessidade | segurança: gerenciador favorece senha forte e única (NIST SP 800-63B-4); acessibilidade: WCAG 2.1, 1.3.5 |
| Segurança | `autocomplete="off"` não daria controle real, porque os navegadores o ignoram em campos de login (MDN) |
| LGPD | neutra |
| Risco | um auditor ler o texto ao pé da letra |
| Auditoria | os testes de componente comprovam o comportamento |
| Reversão | trivial: um atributo |
| Alternativa mais restritiva | `autocomplete="off"`: mais restritiva no papel, sem efeito prático e pior para a segurança da senha |
| Revogação | resposta divergente da ANS |

**Recomendação:** aprovar.

> **Texto (S9-E4):** Aprovo como exceção decidida que o requisito 43 seja atendido pelo Qoro não memorizar, não
> listar e não exibir credenciais digitadas antes, permitindo o gerenciador de senhas da própria pessoa. Se a ANS
> exigir o bloqueio do gerenciador, o atributo é trocado antes de ampliar o piloto.

### 2.3 Exceção S9-E5 — armazenamento de senha (pergunta 5, requisito 77)

| Dimensão | Avaliação |
| --- | --- |
| Regra original | "a senha deve ser armazenada [...] codificada por algoritmo criptográfico no mínimo igual a 256 bits" |
| Exceção | as senhas de login ficam no Supabase Auth, com **bcrypt** (função adaptativa com sal; saída de 184 bits). O histórico de senhas da S4 já usa scrypt com saída de 256 bits |
| Necessidade | técnica: o provedor de autenticação gerenciado define o algoritmo; trocar exigiria migrar a autenticação |
| Segurança | bcrypt com custo adequado é recomendado pela OWASP para senha; o que protege senha é o custo adaptativo e o sal, não o tamanho da saída. Há ainda limite de tentativas, MFA e trilha. **Ressalva honesta:** bcrypt não está na lista de funções aprovadas do NIST (que cita PBKDF2/Balloon) |
| LGPD | neutra |
| Risco | **médio na leitura regulatória:** se "256 bits" for o tamanho da saída, o bcrypt não atende, e a correção tem custo alto e reversão baixa |
| Auditoria | o algoritmo do provedor é documentado |
| Alternativa mais restritiva | migrar a autenticação para outra solução (argon2id/scrypt de 256 bits): projeto grande, fora do release |
| Revogação | resposta divergente da ANS, que abre um projeto de migração de autenticação antes de ampliar o piloto |

**Recomendação:** aprovar **com prazo**: a consulta à ANS precisa ser enviada antes de ampliar o piloto além da
primeira clínica.

> **Texto (S9-E5):** Aprovo como exceção decidida manter as senhas de login no bcrypt do provedor de autenticação,
> com o histórico da S4 em scrypt de 256 bits, enquanto a ANS não responde à pergunta sobre o requisito 77. A
> consulta é enviada antes de ampliar o piloto além da primeira clínica, e uma resposta que exija saída de 256 bits
> abre o projeto de migração da autenticação antes dessa ampliação.

**Estado das três (até 30/11 à tarde):** RECOMENDADAS, não aprovadas. Substituído pelo §2.4.

### 2.4 Conferência integral e adoção (30/11, noite)

O fundador preferiu as três alternativas recomendadas, condicionando a adoção à conferência do texto integral, dos
riscos e das condições de cada uma. A conferência foi feita contra o texto oficial
(`data/tiss/seguranca/202511/requisitos.json`) e contra o código e os bancos, com leitura agregada e só leitura.
Registro como adotado só o que a conferência sustentou.

#### S9-E1: alcance dos requisitos de usuário

| Campo | Conteúdo |
| --- | --- |
| Texto original | escopo do componente: "todos os sistemas e portais que tratam os dados que fazem parte do Padrão TISS" (Organizacional 202609, item 123). Requisitos de usuário: 67 (mínimo de 8 caracteres com maiúscula, minúscula, número e símbolo), 81 (troca em até 90 dias), 82 (diferente das 10 últimas), 83 (bloqueio em até 10 min de inatividade, sem que o usuário possa desligar) |
| Regra | todos os usuários do sistema que trata dado TISS |
| Exceção | 67/81/82/83 valem para os usuários das clínicas com dado TISS (módulo ligado ou dado guardado) e para o suporte nelas; os requisitos de sistema valem na plataforma inteira |
| Justificativa | expiração e bloqueio por inatividade em clínica sem convênio trazem atrito sem proteger dado TISS; o NIST SP 800-63B desaconselha expiração periódica |
| Riscos | a ANS ler "a plataforma inteira" |
| Controles | alcance decidido pelo DADO (`tiss-scope.ts`): a clínica entra sozinha ao ter o primeiro dado TISS; desligar o módulo não tira do alcance; super admin herda o alcance da clínica; rastro ilegível = dentro do alcance; autenticação (limite de tentativas, MFA, revogação de sessão), isolamento e trilha valem para todos |
| Testes | `tiss-scope.test.ts`, `password-policy.test.ts`, `tiss-policies.test.ts`, harness `auth-password-history-db.ts` e o portão de inatividade (S2) |
| Dependência regulatória | item (1) do formulário à ANS |
| Estado | **APROVADA** (exceção decidida). Reversão imediata: `TISS_SECURITY_PROFILE_SCOPE=platform`. Se a ANS divergir, o modo `platform` é ligado antes de ampliar o piloto |

#### S9-E4: requisito 43 (memorização e máscara de credenciais)

| Campo | Conteúdo |
| --- | --- |
| Texto original | "A interface de usuário utilizada para digitação de credenciais [...] deve impedir a memorização e a visualização de dados anteriores (lista de logins já digitados, lembrança automática de senhas associadas a um login, etc.). Além disso, toda e qualquer digitação direta de senhas deve ser feita por meio de máscara de caracteres que impeça sua visualização por outras pessoas." |
| Regra | o sistema não memoriza nem mostra credenciais anteriores, e a senha é sempre digitada mascarada |
| Exceção | o gerenciador de senhas **da própria pessoa** continua permitido (`autocomplete="current-password"`). O Qoro não memoriza, não lista e não exibe credenciais |
| Justificativa | gerenciador favorece senha forte e única (NIST SP 800-63B-4); `autocomplete="off"` é ignorado pelos navegadores em login (MDN) e piora a acessibilidade (WCAG 2.1, 1.3.5) |
| Riscos | um auditor ler a primeira frase ao pé da letra |
| **Achado da conferência** | a segunda frase pede máscara em **toda** digitação de senha, e o login e a redefinição têm o botão "Mostrar senha" (senha mascarada por padrão; mostrar é escolha da pessoa). O pacote anterior não tratava disso. **Resolvido sem exceção:** com o perfil TISS ligado, o botão sai das duas telas (`PasswordRevealPolicy`, decidido no servidor). Com o perfil desligado, nada muda. As telas de cadastro de clínica nova continuam com o botão: clínica nova não tem dado TISS, e no modo `platform` elas entram na mesma regra antes da ativação |
| Controles | senha sai do campo depois do erro (3 testes); nada de credencial em storage do navegador; sessão só em cookie HttpOnly |
| Testes | `clear-password-field.test.ts`, `password-reveal-policy.test.ts`, `reset-password-form.test.tsx` (perfil ligado: sem botão, sempre mascarada) |
| Dependência regulatória | item (2) do formulário à ANS (só a parte do gerenciador) |
| Estado | **APROVADA** para o gerenciador de senhas. A máscara passa a ser atendida literalmente com o perfil ligado. Se a ANS exigir o bloqueio do gerenciador, o atributo é trocado antes de ampliar o piloto |

#### S9-E5: requisito 77 (armazenamento da senha)

| Campo | Conteúdo |
| --- | --- |
| Texto original | "a) A senha deve ser armazenada em banco de dados, de forma codificada por algoritmo criptográfico no mínimo igual a 256 bits. b) As codificações das senhas de acesso dos usuários devem ser protegidas contra acesso não autorizado." (mais itens de biometria e OTP, que o Qoro não usa como fator de senha) |
| Regra | codificação da senha com algoritmo "no mínimo igual a 256 bits", protegida contra acesso |
| Exceção | as senhas de login ficam no Supabase Auth em bcrypt. **Conferido em 30/11 (agregado, só leitura):** 77 contas no DEV e 20 na Production, todas `$2a$`, custo 10, 60 caracteres, nenhum algoritmo legado (`evidence/local-2026-11-30/s6a-glosa-noite/e5-hash-params-readonly.json`). O histórico da S4 usa scrypt com saída de 256 bits |
| Justificativa | o provedor de autenticação gerenciado define o algoritmo; bcrypt com custo ≥ 10 é recomendado pela OWASP; o que resiste a ataque é o custo adaptativo e o sal, não o tamanho da saída |
| Riscos | **médio na leitura regulatória:** se "256 bits" for o tamanho da saída, o bcrypt (184 bits de saída) não atende, e a correção (migrar a autenticação) é cara. Técnicos: bcrypt trunca em 72 bytes (a política TISS já recusa senha acima de 72 bytes); bcrypt não está na lista de funções aprovadas do NIST (PBKDF2/Balloon) |
| Controles | item b) atendido: `auth.users` fora do alcance dos papéis da aplicação; limite de tentativas no app (5 por e-mail e 10 por IP em 15 min) e no firewall; MFA; trilha de login |
| Testes | `password-policy.test.ts` (72 bytes), `auth-password-history-db.ts` (scrypt de 256 bits no histórico) |
| Dependência regulatória | item (3) do formulário à ANS. O requisito não prevê autorização prévia da ANS; a exigência mais restritiva aplicável é a condição abaixo |
| Condições e suspensão | (1) a consulta precisa estar **enviada antes de passar da primeira clínica**, e ausência de resposta não é aprovação tácita; (2) uma resposta que exija saída de 256 bits **suspende a ampliação** e abre o projeto de migração (argon2id/scrypt) antes dela; (3) qualquer conta fora de `$2a$`/`$2b$` com custo ≥ 10 numa leitura de pré-voo também suspende |
| Estado | **CONDICIONAL**: adotada como exceção decidida só sob as três condições acima |

**Resumo do §2.4:** E1 **APROVADA**, E4 **APROVADA** (com a correção da máscara), E5 **CONDICIONAL**. A consulta continua
pronta e não enviada: o protocolo exige identificar a empresa, então o envio é do fundador.

---

## 3. B6 — pacote para a revisão jurídica

**Já decidido pelo fundador (29/11):**

- minimização e exclusão seletiva de carteirinhas desnecessárias;
- 5 anos como referência inicial para documentos de cobrança;
- prazos maiores preservados;
- bloqueio por litígio e obrigação legal;
- nenhum descarte automático de prontuário.

**Já implementado e provado:**

- catálogo de 16 categorias (`src/lib/compliance/retention-catalog.ts`);
- política por classe (`retention-policy.ts`);
- simulação sem escrita, trava de descarte com termo humano, minimização da carteirinha em dry-run sob RLS, com o portão de execução desligado;
- 20 testes unitários e o harness de 8 provas.

**Nenhum descarte foi executado**, nem no DEV nem na Production.

### 3.1 Classes, prazos, início da contagem e fundamento (gerado do catálogo em 30/11)

| Categoria | Classes da operação | Prazo mínimo | Marco inicial | Fundamento | Certeza | Destino depois do prazo |
| --- | --- | --- | --- | --- | --- | --- |
| Prontuário | prontuário | 20 anos | último registro | Lei 13.787/2018, art. 6º; Res. CFM 1.821/2007, arts. 7º e 8º; Parecer CFM 19/2026; Res. CFP 01/2009 | expressa | revisão humana (eliminar com termo ou devolver ao paciente) |
| Registro do atendimento | — | 20 anos | atendimento | Lei 13.787/2018, art. 6º, por cautela | interpretação | revisão humana |
| Guia TISS | guia | 5 anos, do 1º/jan seguinte | último evento financeiro da guia | CC, art. 206, §5º, I e art. 1.194; CTN, arts. 173, I e 195, par. único | interpretação | revisão humana |
| Autorização | autorização | idem | idem | idem | interpretação | revisão humana |
| Demonstrativo | demonstrativo, glosa | idem | idem | idem | interpretação | revisão humana |
| Recurso de glosa | recurso | idem | idem | idem | interpretação | revisão humana |
| Documento fiscal (NFS-e) | — | 5 anos, do 1º/jan seguinte | fato gerador | CTN, arts. 173, I, 174 e 195, par. único | expressa | revisão humana |
| Recebível e lançamento | — | 5 anos, do 1º/jan seguinte | pagamento ou baixa | CTN, art. 195, par. único; CC, art. 1.194 | expressa | anonimizar com termo |
| Comprovante de pagamento | comprovante financeiro | idem | idem | idem | expressa | anonimizar com termo |
| XML TISS (lote, recurso) | lote | 5 anos, do 1º/jan seguinte | último evento financeiro das guias do arquivo | como a guia | interpretação | revisão humana |
| PDF da guia | — | idem | último evento financeiro da guia | como a guia | interpretação | revisão humana |
| Trilha de auditoria | — | 180 dias, sem remoção | evento | requisitos 85 e 58 (TISS 202511) | interpretação | revisão humana (append-only: nada sai) |
| Registro de acesso | registro de acesso | 186 dias | tentativa | Marco Civil, art. 15; requisito 84 | expressa | purga automática (única) |
| Backup | — | sem prazo afirmável | cópia | LGPD, arts. 6º, VII, 15, 16 e 46 | interpretação | revisão humana; eliminação reaplicada após restauração |
| Cadastro do paciente | — | sem prazo afirmável | fim da relação ou pedido do titular | LGPD, arts. 16 e 18, IV e VI | expressa | anonimizar com termo (sem documento retido: excluir) |
| Carteirinha | — | 5 anos, do 1º/jan seguinte | último evento financeiro da última guia que a usa | como a guia | interpretação | anonimizar com termo; sem guia: minimização |

**Contratos de operadora e política da clínica:** só **estendem** o mínimo e nunca encurtam (`ClinicRetentionPolicy`).
**Bloqueios** (litígio, obrigação legal, fiscalização, contrato) suspendem revisão e descarte enquanto ativos.

### 3.2 Procedimento de aprovação humana (já é o que a trava exige)

1. A simulação mostra os documentos com o prazo aplicável cumprido, sem bloqueio ativo e com fundamento de
   certeza `expressa`. Os de `interpretacao` continuam recusados até esta revisão.
2. O responsável pela clínica registra um termo de eliminação ou de anonimização: quem, quando, quais documentos e
   qual fundamento. O termo fica guardado permanentemente, como pede o Parecer CFM 19/2026 para o prontuário.
3. A execução só roda com o termo e com a trava, que confere prazo, bloqueio e certeza. A eliminação fica
   registrada e é reaplicada depois de qualquer restauração de backup.
4. Hoje o portão de execução está **desligado** em todos os ambientes.

### 3.3 Rascunho do texto de privacidade ao paciente (para o jurídico revisar; não publicado)

> **Convênio e seus dados.** Quando você é atendido pelo seu plano de saúde, a clínica registra os dados que a
> operadora exige para autorizar e pagar o atendimento: nome, número da carteirinha, os procedimentos realizados e
> as datas. Esses dados são enviados à sua operadora no padrão da ANS (Padrão TISS). A clínica guarda as guias e os
> comprovantes de cobrança pelo prazo exigido em lei para cobrança e prestação de contas (hoje, como referência,
> 5 anos depois do último pagamento ou resposta da operadora, ou mais, quando houver contrato, processo ou exigência
> legal). O prontuário segue o prazo próprio de 20 anos. Depois desses prazos, a clínica decide, com registro, se
> elimina ou anonimiza os dados. O número da carteirinha que não foi usado em nenhuma guia pode ser excluído a seu
> pedido. Para exercer seus direitos (acesso, correção, anonimização ou eliminação quando cabível), fale com a
> clínica.

### 3.4 Perguntas fechadas ao jurídico (responder "sim", "não" ou com o prazo)

1. Os 5 anos contados do 1º de janeiro seguinte ao último evento financeiro servem como prazo mínimo para guia,
   autorização, demonstrativo, recurso, XML, PDF e carteirinha? A pergunta é sobre esse prazo, não sobre descarte
   automático.
2. O registro de agenda e presença integra o prontuário (20 anos) ou é registro administrativo?
3. A trilha de auditoria da clínica, que é append-only, deve seguir o prazo do prontuário? O requisito 85 diz que
   "não desconsidera" esse prazo.
4. O rascunho do §3.3 pode ser publicado? Com quais ajustes?
5. A anonimização com termo atende o art. 16 da LGPD para recebíveis e comprovantes depois do prazo?

**P12.3 e P12.13 continuam PARTIAL:** o critério exige essa revisão. Sem ela, nenhum descarte é habilitado.

---

## 4. B5 — piloto real com operadora (pronto, sem falsificar homologação)

O pacote completo está em `pacote-homologacao-operadora-b5.md`. A ordem que se pede começa pelo portal, sem exigir
o projeto de integração antes do primeiro teste:

| Passo | O que | Pronto no Qoro | Quem fornece |
| --- | --- | --- | --- |
| 1 | clínica credenciada na operadora, com assinatura paga | interruptor por clínica com TOTP (P1.13) | fundador e clínica |
| 2 | operadora com ambiente de homologação 4.03.00, contrato (TUSS × valor × vigência) e manual próprio | cadastro de operadora, plano e contrato pela tela (R44) | operadora |
| 3 | beneficiários e carteirinhas **sintéticos** do ambiente de teste | carteirinha cifrada e minimizada | operadora |
| 4 | **lote pelo portal da operadora:** guia de Consulta, lote, XML validado no XSD oficial, hash conferido, upload manual e protocolo registrado no Qoro | provado de ponta a ponta no Preview (R44 26/26) | clínica envia; o Qoro registra |
| 5 | rejeição combinada (carteirinha inexistente) e retorno com glosa | estados com prova (H24); glosa, recurso e pagamento parcial (R44) | operadora |
| 6 | recurso de glosa pelo portal | XML de recurso no XSD (P8.6) | clínica |
| 7 | SP/SADT pelo portal (P15.4), depois Consulta (P15.3) | SP/SADT 10/10 no Preview | clínica |
| 8 | **webservice:** H26 → H22 → H23 → H24 → H25 (`pacote-homologacao-operadora-b5.md` §3) | conector SOAP com destino só público e sem segredo em log | operadora (endpoint, WSDL, credencial de homologação) |
| 9 | evidência de aceite de cada passo: data, SHA do Qoro, protocolo e resposta da operadora | registro §5 do pacote | responsável da clínica |

**Nunca:** paciente real sem necessidade e autorização, credencial de Production de outra clínica, aceite simulado.
**Resultado:** B5 técnica PASS; **homologação real BLOCKED** até existirem a clínica participante e a operadora.

---

## 5. GO do release (P15.8) — o que precisa ser verdade

O pacote está em `liberacao-p15-8-p15-9.md`, com a seção de 30/11. Resumo dos critérios **GO/NO-GO**:

| # | Critério | Hoje |
| --- | --- | --- |
| 1 | `main` com o #55, o #72 e o PR da S6-A/glosa, CI oficial verde no SHA do release | #55 e #72 na `main` (`c6eb918d`); o PR de 30/11 (noite) com CI próprio |
| 2 | **0169–0174** em ordem, com os hashes do manifesto, aplicadas no DEV com pós-voo | **DEV em 0174** (30/11 21:43Z): 0169–0172 (20/20) e 0173–0174 com o migrador limitado (lock 2 s), 173 → 175 em 7,3 s, nenhuma espera por lock; pós-voo com as duas recusas (`evidence/local-2026-11-30/s6a-glosa-noite/dev-0173-0174/`) |
| 3 | as 22 specs de Production compatíveis com a 0171 e travadas | feito no #72 (não executadas contra a Production) |
| 4 | backup da Production restaurado e conferido antes da DDL | **decisão B (§7)**: não comprovado; o fundador escolhe entre as duas saídas |
| 5 | GO escrito do fundador para a janela, com `--expect-to 0174_hi_gloss_appeal_answer_date` e `TISS_PRODUCTION_DDL_GO=release-tiss-<data UTC>` | **não dado** |
| 6 | promover para `app.qoro.dev` um build da `main` posterior ao merge (com o código TISS inerte) | decisão do fundador; o código novo degrada sem a 0173 (etapa A, §8) |
| 7 | P12.8 (S6 e exceções da S9) e a revisão jurídica B6, para usuários reais no perfil TISS | P12.8 no §1 e §2.4; B6 pendente (§3) |

---

## 6. Ações operacionais que dependem do painel do fundador

1. **Resend (chave DEV): PENDENTE, só pelo painel.** A API não mostra qual das 4 chaves é a de DEV, e a conta tem chave
   de Production. **Não revogue chave ambígua.** Procedimento exato:
   1. **Identificar:** no painel (API Keys), compare os primeiros caracteres de cada chave com os de
      `RESEND_API_KEY_DEV` no `.env.local`. Anote o nome da chave que bate. Se duas baterem ou nenhuma, pare.
   2. **Criar a substituta:** "Sending access" (não "Full access"), restrita ao domínio `qoro.dev`, com nome
      `qoro-dev-<data>`.
   3. **Limitar:** confira que a nova não tem permissão de leitura de e-mails, domínios ou chaves.
   4. **Atualizar:** `.env.local` (`RESEND_API_KEY_DEV`) e, só se a Vercel Preview usar a mesma chave antiga,
      a variável de Preview. A de Production não é tocada.
   5. **Testar:** um envio sintético do DEV para um endereço seu (ex.: redefinição de senha de uma conta de teste) e
      a entrega no painel.
   6. **Revogar a antiga:** só depois do teste.
   7. **Conferir a Production:** no painel, a chave de Production continua ativa e com envios depois da troca.
2. **Sentry: PENDENTE, só pelo painel.** O DSN (endereço público de envio de eventos) não é o token de gerenciamento e
   não muda.
   1. User Settings › Personal Tokens: revogue o token criado em 29/11 (escopos alerts:read/write, org:read,
      project:read). Nenhum código o usa.
   2. Issues: resolva o issue sintético `7873329968` ("Resolve", sem apagar).
   3. Não toque nos alertas válidos.
   4. Se precisar de token de novo: um com o menor escopo da tarefa e validade curta, revogado ao final.
3. **Firewall da Vercel, regra `rate-limit-login`: APLICADO em 30/11 14:20Z, com o GO de correção segura do
   firewall dado no mesmo dia (versão 6).**
   - **Agora:** conta só POST em `/login` (envio da credencial e "esqueci a senha") e em `/login/mfa` (código do
     segundo fator). Continua em 20 por minuto por IP, com negação, em todos os ambientes.
   - **Verificado:**
     - antes, o 21º GET da tela já levava 403;
     - depois, 30 GETs no Preview e 25 na Production deram 200;
     - o 21º POST ainda leva 403;
     - 5 logins reais seguidos da mesma conta, com a barra da Vercel ligada, sem nenhum 403;
     - a 6ª tentativa foi recusada pelo limitador do próprio Qoro (5 por e-mail em 15 min), que não mudou.
   - **Mensagem:** a tela de login nunca é bloqueada. Se o envio for negado, a pessoa vê "Não conseguimos concluir
     a entrada agora", com o que fazer (`login/error.tsx`, no #72).
   - **Reversão:** reaplicar a versão 5, guardada fora do repositório (regra com caminho começando em `/login`,
     qualquer método).
   - Texto original da proposta, mantido como histórico:
   - **Hoje:** nega com 403 tudo que começa com `/login` acima de 20 requisições por minuto por IP: página, RSC,
     redirecionamentos e o POST. Por isso o 4º login seguido dos E2E caía na página genérica "This request was
     blocked".
   - **Na Production:** uma clínica com várias pessoas atrás do mesmo IP, entrando no mesmo minuto (por exemplo,
     depois do bloqueio por inatividade), pode ver essa página sem explicação.
   - **Proposta, sem enfraquecer o limite de credencial:** manter 20 por minuto por IP, mas só para **POST** em
     `/login` (a tentativa de credencial). A página GET fica protegida pela proteção de borda da Vercel. O limitador
     do app (10 por IP e 5 por e-mail em 15 min, mensagem própria) não muda.
   - **Texto para aprovação:**

     > Autorizo mudar a condição da regra `rate-limit-login` do firewall da Vercel para "método POST e caminho
     > `/login`", mantendo 20 por minuto por IP e a negação.
4. **Segredo de bypass dos Previews (`VERCEL_AUTOMATION_BYPASS_SECRET`): ROTACIONADO em 30/11 13:58Z, com o GO de
   rotação coordenada.**
   - **Feito:**
     - chave nova gerada pela API oficial e marcada como a variável dos deploys;
     - a variável homônima definida à mão (sensível, Preview) foi atualizada;
     - o secret `PREVIEW_E2E_BYPASS` do GitHub foi atualizado;
     - o `.env.local` do repositório principal foi atualizado.
   - **Prova:** a chave antiga foi revogada e conferida: dá 302 (login da Vercel) nos Previews do TISS e do
     comercial, e a nova dá 200.
   - **Exposição:** a chave antiga nunca foi versionada (nenhum commit em nenhuma ref). Estava em dois transcripts
     locais de sessões anteriores, em traces locais de 15/11 da frente de UI e em três arquivos do meu scratchpad,
     que apaguei. Os demais ficaram, porque guardam uma chave que já não vale.
   - **Previews já construídos:** guardam o valor antigo no runtime. Um callback de pagamento num Preview antigo
     deixa de passar pela proteção. Quem precisar disso gera um deploy novo. O operador da AbacatePay lê a chave
     da API da Vercel e já pega a nova.
   - **Alternativa avaliada:** o "Trusted Sources" (OIDC de curta duração, todos os planos, sem custo) serve ao
     workflow do GitHub, mas não aos webhooks de pagamento nem às execuções locais. Não elimina a chave longa. Fica
     como melhoria.
   - Registro anterior, mantido como histórico:
   - **O que houve:** o valor apareceu no meu terminal local ao ler um trace do Playwright (30/11). Não foi
     versionado nem enviado a nenhum serviço externo, e os traces foram apagados.
   - **Por que não rotacionei:** ele só abre Previews ligados ao DEV, mas é compartilhado com o CI das outras
     frentes (`convenios-preview-e2e.yml`).
   - **Rotação:**
     1. Vercel → projeto → Settings → Deployment Protection → Protection Bypass for Automation → regenerar.
     2. Atualizar o `.env.local` e o secret do GitHub com o mesmo nome.
5. **Marco Civil, leitura depois do cron:**
   - **Quando:** depois de 01/12/2026, 05:00 UTC. Esta sessão não consegue agendar a si mesma para esse
     horário: a leitura precisa de uma sessão aberta depois dele.
   - **Comando, só leitura:**
     `node --use-system-ca evidence/local-2026-11-30/residuos-release/prod-marco-civil-voo.mjs pos`
     (cópia versionada do script; uma única transação READ ONLY; só agregados, sem e-mail, hash, IP ou id).
   - **Esperado:**
     - domínio no SHA lido pelo alias da Vercel. Em 30/11 21:20Z era `613fa7e6` (`dpl_2x5E9jGY`), que tem o cron
       `data-retention` (05:00 UTC do dia 1º) e os 186 dias; se mudar até lá, registrar o SHA lido;
     - heartbeat `data-retention` com `last_run_at` depois de 01/12 05:00 UTC e status ok;
     - o registro de acesso mais antigo continua em 10/08/2026, e o lote de 10/08 a 30/08 segue inteiro;
     - nada dentro dos 186 dias foi removido.
   - **PASS só com essa leitura.**
   - **Proibido:** purga manual e qualquer escrita.

---

## 7. Backup e recuperação do release TISS: decisão B (30/11, noite)

**Decisão operacional: B — restore não comprovado.** O gate do release (`liberacao-p15-8-p15-9.md` §0.3, item 3) pede
o backup cifrado da Production **restaurado e conferido num banco descartável** antes da DDL. Isso não foi feito e
não pode ser feito agora sem uma decisão sua. Eu não dispenso o gate.

| # | Pergunta | Resposta |
| --- | --- | --- |
| 1 | Qual backup existe | backups físicos diários do Supabase (plano Pro, 7 dias, PITR desligado). O último listado na leitura de 29/11 foi às 09:13 UTC, `COMPLETED`, e precisa ser lido de novo no dia. O `db:migrate:prod` também faz um `pg_dump` cifrado (GPG) antes de migrar, na máquina onde roda. O `db-backup.yml` do Actions está desligado (repositório público) |
| 2 | Qual recuperação já foi ensaiada | restore lógico real em outubro (histórico); Auth real com identidades sintéticas (29/10, 14 verificações); rotina de backup e restore só sintética no runner (`scheduled-backup-db.ts`); restauração de Storage de 29/10 (histórica) |
| 3 | Qual restore falta | restore **atual** do backup da Production num banco isolado, conferido (journal, Auth, RLS, contagens) |
| 4 | Risco próprio de 0169–0174 | as seis são **aditivas**: tabelas novas (0169, 0170, 0173), gatilhos e privilégios (0171, 0172, 0174), um índice único (0173). Tudo numa transação: falha no meio desfaz tudo |
| 5 | Operações destrutivas | **nenhuma**: nenhum DROP, DELETE ou UPDATE de linha existente |
| 6 | Alteração irreversível de dado existente | **nenhuma**. A 0171/0172 mudam o comportamento futuro (a trilha passa a recusar UPDATE/DELETE), sem mexer no que existe. A 0173 aborta sozinha se houver duplicidade, e a leitura de hoje deu 0 na Production |
| 7 | Indisponibilidade por lock | limitada pelo migrador: lock 3 s, instrução 60 s, transação 120 s. Pior caso medido: ~3 s de fila na trilha, e o migrador desiste sem aplicar nada |
| 8 | Risco financeiro ou clínico | nenhum direto: a Production tem 0 perfis TISS, 0 recursos de glosa e nenhuma clínica com o módulo. Nenhuma tabela financeira ou clínica muda |
| 9 | Alternativa segura sem custo | **sem custo e sem dado real:** o ensaio completo em banco descartável no CI (7 provas de lock e recuperação + 9 da S6-A + 17 de glosas), mais o pré-voo só de leitura no dia. **Com dado real:** só numa máquina aprovada para dado real. Hoje não há nenhuma: o notebook está excluído desde 15/11, o Actions fica fora enquanto o repositório for público, e host novo é gasto não autorizado |
| 10 | O gate exige restore físico | **não**: pede restaurar o backup **cifrado** (lógico) num banco descartável. Mas exige restaurar, e isso não está feito |

**Ponto a corrigir antes da janela, qualquer que seja a escolha:** o `db:migrate:prod` grava o `pg_dump` cifrado na
máquina onde roda. Se rodar no notebook, contraria a decisão de 15/11 (nenhum dump aqui). Defina a máquina do
operador antes do GO.

**Duas saídas, só suas (nenhuma está decidida):**

- **B1 — cumprir o gate:** aprovar uma máquina para dado real, com o custo à vista antes, e fazer a restauração lógica
  conferida antes da DDL (`docs/runbooks/disaster-recovery.md`, alternativa lógica).
- **B2 — aceitar o risco residual só para 0169–0174,** com controles compensatórios: transação única com limites,
  pré-voo só de leitura no dia (inclusive o backup físico do dia `COMPLETED`), reversão preferida por código
  (promover de volta o deployment que estava no domínio, hoje `dpl_2x5E9jGY`), nenhuma DDL destrutiva e nenhuma migration de dado. A aceitação de 29/11 do release
  comercial **não** se estende a isto: precisa de texto próprio.

> **Texto, se escolher B2 (não assinado):** "Aceito, só para as migrations 0169–0174 do release TISS, aplicar a DDL
> sem a restauração atual comprovada do backup, porque as seis são aditivas, não alteram dado existente, rodam numa
> transação única com limites de lock e tempo e têm reversão por código. Exijo o pré-voo só de leitura no dia, com o
> backup físico do dia COMPLETED, e a máquina do operador definida. A aceitação não vale para nenhuma outra migration."

## 7.1 Decisão registrada (fundador, 30/11/2026)

**BACKUP DECISION: B2 APPROVED BY FOUNDER — 30/11/2026.**
**PHYSICAL RESTORE: NOT VERIFIED.**
**RESIDUAL RISK: EXPRESSLY ACCEPTED FOR MIGRATIONS 0169–0174 ONLY.**

- **Fonte:** manifestação expressa do fundador no prompt "GO MESTRE EXECUTIVO — LIBERAÇÃO TÉCNICA EM PRODUCTION", de
  30/11/2026. Não há assinatura manuscrita ou digital, e nenhuma foi criada em nome dele.
- **Não vale** para nenhuma migration futura.
- **Como o migrador aplica:**
  - o `db:migrate:prod` mantém o dump cifrado local como padrão;
  - a única exceção é o modo `PROD_MIGRATION_BACKUP_MODE=managed-b2-0169-0174` (`scripts/prod-migration-target.ts`,
    `decideBackupMode`), que só aceita exatamente 0169–0174 pendentes e o instante de um backup físico gerenciado
    COMPLETED de até 36 h (`PROD_MANAGED_BACKUP_CONFIRMED_AT`);
  - motivo: a máquina do operador não pode receber dump da Production (decisão de 15/11), como no release comercial
    de 29/11.
- **Condições do fundador antes da DDL (15):** conferidas no pré-voo registrado em
  `evidence/local-2026-12-01/release-tiss/`.

---

## 8. Release TISS em etapas controladas (30/11, noite)

| Etapa | O que é | Estado | Depende de |
| --- | --- | --- | --- |
| A — código inerte | promover um build da `main` com o código TISS presente e sem efeito | **FEITA em 01/12 09:51:23Z** (`dpl_HQbJ9nA3`, `48a38a94`; evidência `evidence/local-2026-12-01/release-tiss/`). Antes: Conferido no código: perfil TISS desligado (nenhuma `TISS_*` na Production); módulo desligado em todas as clínicas e `convenios.available` desligado; entitlement no banco (`qoro_premium_denial`); selo S5 recusa sem o GO; deploy não roda migration; o código novo **degrada sem a 0173** (a tela avisa, a gravação recusa); a data da resposta ao recurso usa só o que existe em 0168; nada financeiro muda | GO de promoção |
| B — schema TISS | aplicar **0169–0174** com `--expect-to 0174_hi_gloss_appeal_answer_date` | **APLICADA em 01/12** (ledger 169 → 175, 10,7 s, pós-voo 17/17; B2) | GO escrito da DDL com a data do dia, gate de backup (§7) e CI verde do SHA |
| C — operação controlada | ligar o módulo para a clínica piloto | **bloqueada** | assinatura ativa com o módulo, P12.8 (§1 e §2.4), aviso de coleta do CPF, documentos registrados, perfil TISS ligado, operadora e homologação (B5), observabilidade |
| D — auditoria S5 | ligar o selo das âncoras | **bloqueada** | `AUDIT_ANCHOR_SEAL_PRODUCTION_GO=release-tiss-AAAA-MM-DD`, **não configurada** |

**Nenhuma clínica envia guia real por acidente:** o interruptor por clínica é do console da plataforma (super admin
com TOTP), o banco recusa operação com o módulo desligado (0164), e o conector exige credencial da operadora
cadastrada pela clínica.
