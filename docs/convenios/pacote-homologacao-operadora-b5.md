# Pacote de homologação com operadora real (B5), pronto para executar

**Estado:** BLOCKED. Faltam a operadora, a clínica piloto e o acesso legítimo ao ambiente de homologação.
Nada aqui foi executado contra uma operadora. **O simulador não conta como homologação.** Production TISS
continua NO-GO.

Documentos de detalhe: [`homologacao-operadora.md`](homologacao-operadora.md) (pré-requisitos R1–R8, C1–C10,
perguntas e cenários) e [`conector-soap-homologacao.md`](conector-soap-homologacao.md) (adaptador SOAP).

## 1. O que o fundador e a clínica piloto fornecem

| Item | O que é | Quem |
| --- | --- | --- |
| Operadora | uma com ambiente de homologação TISS **4.03.00**; não inventamos operadora | fundador |
| Clínica piloto | real, com assinatura paga e ativa, credenciada nessa operadora | fundador |
| Responsável | quem fala com a operadora e assina o aceite de cada cenário | fundador ou clínica |
| Contrato | tabela TUSS × valor × vigência, regras de autorização, retorno e coparticipação (R5) | clínica + operadora |
| Manual da operadora | regras próprias além do Padrão TISS (R6) | operadora |
| Endpoint e WSDL | homologação e produção, separados (C1) | operadora |
| SOAP | versão, `SOAPAction`, codificação e se o reenvio é idempotente (C5) | operadora |
| Autenticação | usuário e senha no corpo, certificado cliente (mTLS) ou assinatura XAdES (C3) | operadora |
| Certificado | e-CNPJ ou e-CPF, A1 ou A3, só se exigido (R7, C4). A3 exige outro desenho, a decidir | clínica |
| Dados de teste | carteirinhas e beneficiários **sintéticos** do ambiente de homologação (C9) | operadora |
| Canal de evidência | contato técnico e onde registrar o resultado de cada cenário (C10) | operadora |

## 2. O que o Qoro já garante (provado sem operadora)

- **XML:** 4.03.00 validado no XSD oficial antes de sair, em dois motores (libxml2 e .NET). Também passou
  numa validação independente com a Voa `tiss`: 38/38 no XSD e 37/37 no hash
  (`validacao-independente-voa.md`). Hash do epílogo conferido.
- **Correlação:**
  - um envio por lote e por versão, com chave única no outbox;
  - o lote só vira "enviado" com o protocolo da operadora;
  - o recibo é conferido no XSD e no hash e guardado cifrado.
- **Recuperação:**
  - nunca reenvia sozinho;
  - sem deduplicação do lado da operadora, a segunda tentativa pede conferência no portal;
  - recusa e indisponibilidade nunca viram "enviado";
  - o envio manual registrado (canal, data, autor e comprovante) segue como contingência.
- **Segurança:**
  - credencial cifrada por clínica, decifrada só no envio, nunca em log, tela ou auditoria;
  - destino só IP público, conferido na conexão (H26);
  - limite de 20 s por chamada; circuito por operadora.
- **Registro de produção:** a lista de operadoras homologadas em produção está **vazia**. Nenhuma operadora
  entra nela sem o seu GO (P15.8).
- **Provas:** conector contra o simulador 7/7 (`health-insurance-batch-connector-db.ts`); `tiss-soap.test.ts`.

## 3. Cenários obrigatórios

| # | Cenário | Pré-condição | PASS | Evidência |
| --- | --- | --- | --- | --- |
| H22 | consulta sem efeito (elegibilidade e situação de protocolo) | credencial de homologação cadastrada | resposta válida no XSD, hash conferido, origem igual ao registro ANS | recibos guardados |
| H23 | envio de lote com protocolo real | lote sintético combinado com a operadora, validado no XSD | protocolo real; lote "enviado" pelo canal `connector` e "recebido" com o recibo guardado cifrado | protocolo, recibo e trilha |
| H24 | recusa combinada (ex.: carteirinha inexistente no ambiente de teste) | erro combinado com a operadora | o lote segue exportado; o job termina com "a operadora recusou" e o código; nada vira "enviado" | código da recusa e trilha |
| H25 | indisponibilidade (operadora fora ou lenta) | janela combinada ou endereço de teste lento | sem reenvio automático; o job pede conferência no portal; o envio manual exercitado | trilha `connector_unavailable` e registro manual |
| H26 | destino de rede | endereço da operadora resolvido | conexão só a IP público; endereço interno recusado | teste do conector e log sem segredo |

**PASS da P9.4:** H22 a H25 com evidência real na operadora piloto, nenhuma senha em log, resultado ou recibo,
e a contingência manual exercitada (H25).

**Interromper na hora se houver:**

- recusa de login;
- resposta sem hash conferível;
- protocolo de outro lote;
- qualquer dado real fora do combinado.

## 4. Perguntas à operadora antes do primeiro envio

As 15 perguntas de `homologacao-operadora.md` §3 (versão, canal, `schemaLocation`, XAdES, CNPJ alfanumérico,
numeração, limites do lote, código de validação, retorno, terapias seriadas, indicação clínica, autorização,
demonstrativo, glosa e recurso, coparticipação). Mais quatro: 16, 17 e 19 abaixo; a 18 (versão por transação)
está na pesquisa pública, no fim deste documento.

16. A operadora aceita item de guia com valor total zero? A Voa trata como erro; o XSD e o Qoro aceitam.
17. O `valorTotal` do item é conferido como unitário × quantidade × fator de redução/acréscimo? É a regra que o
    Qoro segue.

19. **Hash do epílogo (A1):** o sistema da operadora calcula o MD5 sobre o conteúdo **literal** das tags (com as
    entidades `&amp;`/`&lt;` como estão no arquivo, Componente Organizacional 202609, item 148) ou sobre o valor
    **decodificado**? Os bytes de entrada do MD5 são ISO-8859-1 (texto oficial) ou UTF-8? O Qoro usa literal e
    ISO-8859-1 e nunca altera o texto; com resposta "decodificado", a integração dessa operadora recebe
    `hashConvention: 'decoded'` (configuração explícita, só dela). Teste: enviar a sonda
    `A1-sadt-indicacao-clinica.literal.xml` (texto sintético com `<`, `>` e `&`) e registrar o resultado.

## 4.1 Canal de envio: portal ou webservice

| Canal | Quando | Como o Qoro participa | O que prova |
| --- | --- | --- | --- |
| **Portal da operadora (upload do XML)** | a operadora aceita lote por arquivo e a clínica tem acesso ao portal | o Qoro exporta o lote validado (XSD oficial + hash + regras); a clínica sobe o arquivo no portal e registra no Qoro o envio manual (canal, data, autor, protocolo e comprovante) | XML, hash (A1) e regras do manual da operadora com protocolo real, sem integração |
| **Webservice SOAP** | a operadora publica WSDL de homologação e o fundador autoriza | conector `TissSoapAdapter` com endpoint, SOAPAction, versão SOAP, forma da senha (`md5_hex`/`plain`), deduplicação e convenção do hash da operadora | H22–H26 com recibo conferido |

O portal é o primeiro passo recomendado: prova o arquivo sem credencial de webservice no Qoro. O webservice só entra
depois de o arquivo ser aceito pelo portal.

## 4.2 Suporte durante a homologação

- **Responsável técnico do Qoro:** acompanha cada cenário e é o único que altera a configuração da operadora (só no
  ambiente de homologação).
- **Recusa da operadora:** o código e a mensagem ficam na trilha do lote; nada vira "enviado". Classificar em (a) erro
  de conteúdo da clínica (corrige a guia e gera nova versão), (b) regra do manual da operadora ainda não implementada
  (vira tarefa e regra por operadora), (c) defeito do Qoro (corrige, regressão no corpus, reexecuta só o cenário).
- **Indisponibilidade:** sem reenvio automático; conferência no portal; envio manual registrado (H25).
- **Hash recusado:** conferir a pergunta 19 antes de qualquer mudança; nunca alterar o texto da guia para "passar".
- **Escalonamento:** Coordenador TISS da operadora (RN 501, art. 16, II), pelo canal informado no item C10.

## 4.3 Checklist documental (guardar por operadora)

- [ ] contrato da clínica com a operadora (tabela TUSS × valor × vigência, regras de autorização e retorno, R5);
- [ ] manual do prestador e regras próprias (R6), com a versão e a data;
- [ ] respostas às 19 perguntas, com nome de quem respondeu e data;
- [ ] código do prestador na operadora e CNES;
- [ ] endpoints e WSDL de homologação e de produção, separados (C1);
- [ ] forma de autenticação e, se houver, certificado (R7, C3, C4);
- [ ] beneficiários de teste fornecidos pela operadora (nunca dados reais);
- [ ] protocolo, recibo e demonstrativo de cada cenário H22–H26, com SHA do Qoro;
- [ ] documento de aceite da homologação emitido pela operadora;
- [ ] GO de produção do fundador (P15.8).

## 5. Ordem de execução (quando houver B5)

1. Cadastrar a operadora e a credencial **só no ambiente de homologação**. Gravar as respostas às 19 perguntas.
2. Rodar H26, depois H22.
3. Montar um lote sintético combinado e rodar H23.
4. Rodar H24 e H25.
5. Registrar cada execução: data, versão, SHA do Qoro, resultado e evidência, conforme §5 do documento de
   detalhe.
6. Marcar P9.4, P2.5 (C1–C10), P13.6, P15.3 e P15.4 conforme o resultado.
7. Pedir o GO de produção (P15.8). Nada vai para produção por este roteiro.

## 5.1 Piloto opt-in quando houver release (decisão 6 do fundador, 29/11/2026)

**Decisão:** não há clínica piloto agora. O fundador pretende pedir a um usuário que teste depois de um release
adequado em Production. A validação técnica com os schemas oficiais e os validadores independentes está **concluída
nos limites comprovados**: XSD em três motores, Salutem 52/52, Voa e A1. Os 52 XMLs não se repetem sem mudança do
gerador. **Homologação de operadora real: BLOCKED até o piloto autorizado.** Um validador gratuito, por mais
concordante que seja, não substitui o aceite da operadora.

**Ficha do piloto (preencher quando houver o usuário):**

| # | Item | O que precisa | Onde fica |
| --- | --- | --- | --- |
| 1 | Clínica voluntária | assinatura paga e ativa, aceite **opt-in** por escrito, interruptor `convenios.available` ligado **só para ela** (P1.13) | registro do piloto |
| 2 | Responsável técnico | nome e contato na clínica e no Qoro; quem assina o aceite de cada cenário | registro do piloto |
| 3 | Operadora credenciadora | uma em que a clínica **já fatura**, com TISS 4.03.00 e ambiente de homologação | §1 |
| 4 | Contrato aplicável | tabela TUSS × valor × vigência, autorização, retorno e coparticipação (R5); base do repasse da clínica (`payout_eligibility`) | contrato da operadora no módulo Convênios; base do repasse em Convênios › Repasses |
| 5 | Manual | regras próprias da operadora além do Padrão (R6) | checklist §4.3 |
| 6 | Ambiente de homologação | endpoint e WSDL **separados** dos de produção (C1); credencial só desse ambiente | §1 e §4.1 |
| 7 | Beneficiários de teste | carteirinhas **sintéticas** da operadora (C9); nunca paciente real nesta fase | §1 |
| 8 | Roteiro | H26 → H22 → H23 → H24 → H25 (§5) | `homologacao-operadora.md` |
| 9 | Perguntas técnicas | as 19 da §4, com a **19** (convenção e codificação do hash do epílogo: literal × decodificado) respondida **antes** do primeiro lote | §4 |
| 10 | Critérios de aceite | por cenário: resultado esperado de `homologacao-operadora.md`, evidência guardada (SHA-256 dos recibos), **documento de aceite da operadora** | registro do piloto |

**Estratégia combinada:**

1. Começar com a clínica opt-in e o ambiente de homologação da operadora.
2. Se a operadora permitir, mandar o **primeiro lote de teste pelo portal** (upload manual do XML gerado pelo Qoro).
   É o caminho com menos variáveis: XSD, hash e regras próprias, sem SOAP.
3. Depois, validar a integração direta pelo webservice (H22–H25).
4. Obter o documento de aceite da operadora. Sem ele não há "homologado".
5. Registrar as diferenças por operadora (`hashConvention`, limites de lote, campos obrigatórios próprios) no
   cadastro da operadora e no checklist §4.3.

**Estado:** **B5 TECHNICAL PACKAGE: PASS.** **B5 REAL OPERATOR HOMOLOGATION: BLOCKED** (sem operadora e sem piloto).

## 6. Limites

- nenhuma operadora inventada;
- nenhum dado real de paciente;
- nenhuma guia real transmitida;
- nenhum "homologado" com base em simulador ou validador externo.

## Pesquisa pública de operadoras (25/11/2026, noite)

Resumo (detalhe em `QORO-TISS-CONFORMIDADE-REGULATORIA.md`, seção 17):

- Saúde Petrobras (manual público, webservices em 4.01.00) e Saúde Caixa (webservices públicos em 4.02.00): **não
  servem**, o Qoro só emite 4.03.00;
- Unimed Planalto Médio e Copass Saúde: aceitam **só 4.03.00 desde 01/07/2026**; a Copass publica o Coordenador TISS
  e o suplente com contato;
- nenhuma publica ambiente de homologação aberto: todas exigem prestador credenciado; o canal oficial é o
  Coordenador TISS do Portal TISS da operadora (RN 501, art. 16, II).

**Pergunta 18 (nova):** "A operadora aceita a versão 4.03.00 em todas as transações (lote, recurso, demonstrativo,
elegibilidade, cancelamento)?" — várias versões convivem no pacote de set/2026 (04.00.00 a 04.03.00).

## Pesquisa de 27/11/2026: nenhuma via pública nova

Busca por ambientes de homologação TISS abertos a quem ainda não é prestador credenciado. Resultado:

- a ANS publicou o **TISS 4.03.00** (março/2026), obrigatório desde **01/07/2026** (Ofício-Circular nº 6/2025,
  citado pela Unimed Planalto Médio). O #55 já gera e valida nessa versão (`tiss/schemas/4.03.00`, XSDs oficiais);
- operadoras mantêm **homologação própria por prestador credenciado**: por exemplo, o WebC Prestador da Unimed
  Planalto Médio já recebe 4.03.00 em homologação antes da produção (Informativo TISS nº 04/2026). O acesso exige o
  código de prestador da própria operadora — o mesmo bloqueio de sempre: clínica piloto credenciada;
- nenhum ambiente público, sandbox aberto ou credencial de teste genérica foi encontrado.

Fontes: [Padrão TISS março/2026 (ANS)](https://www.gov.br/ans/pt-br/assuntos/prestadores/padrao-para-troca-de-informacao-de-saude-suplementar-2013-tiss/padrao-tiss-marco-2026),
[Informativo TISS nº 04/2026 (Unimed Planalto Médio)](https://www.unimed.coop.br/site/web/planaltomedio/informativo-tiss-n-04-2026).

**B5 continua BLOCKED por dependência externa legítima** (credenciamento de uma clínica piloto numa operadora e o
acesso dela ao ambiente de homologação). O pacote acima segue pronto para o primeiro credenciamento.
