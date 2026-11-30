# Pacote único de decisões externas do Convênios/TISS (30/11/2026)

**Para:** o fundador (seções 1, 2, 5 e 6), o revisor jurídico (seção 3) e a operadora piloto (seção 4).
**Estado:** engenharia pronta para release; **TISS em Production = NO-GO** até o GO específico. Nada aqui é parecer
jurídico, resposta da ANS ou homologação de operadora. Cada item diz o que já está provado e o que falta decidir.

Estado lido em 30/11/2026, só leitura: `main` `f41a4b10`; `app.qoro.dev` `dpl_A26WSLDX…` (`dc094dcf`, comercial);
ledger da Production com 169 linhas (última 0168); DEV com 173 (0172). PR #72 com os resíduos técnicos deste ciclo.

---

## 1. S6 — documento do usuário (requisito 41) — proposta única

**O que a S6 é (e o que não é):** o requisito 41 do Componente de Segurança e Privacidade (202511) fala da **pessoa
usuária do sistema** (equipe da clínica e suporte), não do paciente. Nada desta proposta muda o cadastro do paciente:
o CPF do paciente continua opcional, a guia identifica o beneficiário pela carteirinha e pelo nome, e a carteirinha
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
> derivação de senha adaptativa com sal (bcrypt, com custo adequado) atende o requisito?

**Enquanto a ANS não responde (decisão do fundador):**

- P12.8 fecha com o critério do plano: "decisões S1–S9 aprovadas e cada obrigatório atendido **ou com exceção
  decidida**". A resposta da ANS não é pré-requisito se o fundador aceitar as interpretações acima como exceção
  decidida, com o risco residual registrado.
- **Texto para aprovação (exceções da S9):**

> Aprovo as interpretações das perguntas 1, 4 e 5 da S9 como exceções decididas, com o risco residual registrado
> em `pacote-decisoes-externas-20261130.md` §2: perfil de usuário só nas clínicas com dado TISS e no suporte
> nelas; gerenciadores de senha permitidos, sem memorização pelo Qoro; senhas no bcrypt do provedor. A consulta
> é enviada à ANS pelo canal oficial, e cada resposta que divergir vira tarefa de correção antes de ampliar o
> piloto.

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
| 1 | `main` com o #55 e o #72, CI oficial verde no SHA do release | #55 na `main`; #72 com o CI em andamento |
| 2 | 0169–0172 em ordem, com os hashes do manifesto, aplicadas no DEV com pós-voo | DEV 20/20 (30/11) |
| 3 | as 22 specs de Production compatíveis com a 0171 e travadas | feito no #72 (não executadas contra a Production) |
| 4 | backup da Production restaurado e conferido antes da DDL | pendente; é condição da frente comercial |
| 5 | GO escrito do fundador para a janela, com `--expect-to 0172_super_admin_actions_append_only` e `TISS_PRODUCTION_DDL_GO=release-tiss-<data UTC>` | **não dado** |
| 6 | promover para `app.qoro.dev` um build da `main` posterior ao merge (com o código TISS inerte) | decisão do fundador |
| 7 | P12.8 (S6 e exceções da S9) e a revisão jurídica B6, para usuários reais no perfil TISS | §1, §2 e §3 deste pacote |

---

## 6. Ações operacionais que dependem do painel do fundador

1. **Resend (chave DEV):**
   - A API não mostra qual das 4 chaves é a de DEV, e a conta tem chave de Production. **Não revogue nada sem
     identificar a chave pelo prefixo.**
   - No painel: compare o início da chave com o de `RESEND_API_KEY_DEV` no `.env.local`.
   - Crie uma chave nova "Sending access" só para o domínio `qoro.dev`.
   - Troque a variável no `.env.local` e na Vercel (Preview), se for a mesma.
   - Peça um envio de teste. Só então revogue a antiga.
2. **Sentry:**
   - Revogue o Personal Token criado em 29/11 (alerts:read/write, org:read, project:read).
   - Resolva o issue sintético `7873329968`.
   - Não toque nos alertas válidos.
3. **Firewall da Vercel, regra `rate-limit-login` (decisão sua; não alterei):**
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
4. **Segredo de bypass dos Previews (`VERCEL_AUTOMATION_BYPASS_SECRET`):**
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
     - domínio no SHA `dc094dcf`, lido pelo alias da Vercel;
     - heartbeat `data-retention` com `last_run_at` depois de 01/12 05:00 UTC e status ok;
     - o registro de acesso mais antigo continua em 10/08/2026, e o lote de 10/08 a 30/08 segue inteiro;
     - nada dentro dos 186 dias foi removido.
   - **PASS só com essa leitura.**
   - **Proibido:** purga manual e qualquer escrita.
