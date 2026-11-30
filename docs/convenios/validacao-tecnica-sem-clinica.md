# Validação técnica do TISS sem clínica piloto (28/11/2026)

**Decisão do fundador (28/11/2026):** não há clínica piloto nem operadora disponível. A engenharia é validada com
entidades 100% sintéticas, os arquivos oficiais da ANS, validadores independentes, Postgres descartável, Playwright e
GitHub Actions. Isto **não** substitui a homologação real com uma operadora (seção 4).

Repetir quando surgir uma clínica piloto: os comandos da coluna "Evidência" rodam de novo sem reconstruir nada.

## 1. Versão aplicável (fonte: página oficial da ANS, lida em 28/11/2026)

| Componente | Versão vigente | Arquivo e SHA-256 | Aplica-se ao Qoro? |
| --- | --- | --- | --- |
| Página do padrão | **setembro/2026** (nenhuma publicação mais nova em 28/11) | `…/padrao-tiss-setembro-2026` | — |
| Organizacional | 202609 | `PadroTISS_ComponenteOrganizacional_202609.pdf` `fc973a68…d63d2d3` (igual ao registrado) | sim |
| Conteúdo e Estrutura | 202511 | `PadroTISS_ComponentedeContedoeEstrutura_202511.zip` `6a720ed2…0b1019a3a4d3b` (igual) | sim (modelos impressos, regras de preenchimento) |
| Comunicação | **04.03.00** e 01.06.00 | `PadroTISSComunicao_202511.zip` `db8640e1…8c13d62d` (igual) | **04.03.00 sim** (mensagens prestador ↔ operadora). **01.06.00 não**: é o Monitoramento TISS (`mensagemEnvioANS`, operadora → ANS) |
| Representação de Conceitos (TUSS) | 202609 | `Padrao_TISS_Representacao_de_Conceitos_em_Saude_202609.zip` `7f3d7a97…` (conferido em 25/11) | sim |
| Segurança e Privacidade | 202511 | `PadroTISS_segurana_202511.zip` `09af1423…` (conferido em 25/11) | sim |

Os **7 XSD do 04.03.00** do pacote baixado em 28/11 são **idênticos byte a byte** aos de
`src/contexts/health-insurance/tiss/schemas/4.03.00` (`tissV4_03_00`, `tissGuiasV4_03_00`, `tissComplexTypesV4_03_00`,
`tissSimpleTypesV4_03_00`, `tissWebServicesV4_03_00`, `tissAssinaturaDigital_v1.01`, `xmldsig-core-schema`).

## 2. Validadores web avaliados (procedimento da ordem, itens 1–10)

| Ferramenta | Acesso, custo e termos | O arquivo vai ao servidor? | Versões | Resultado com o corpus sintético (52 arquivos) | Uso |
| --- | --- | --- | --- | --- | --- |
| **Salutem** (`validador.sistemasalutem.com.br`, API `/api/validate`) | acessível, gratuito, sem conta | **sim**, e o resultado fica guardado em link compartilhável | 2.01.03 a **4.03.00**; o 4.03.00 deles é **igual ao oficial** (conteúdo idêntico, só os acentos dos comentários corrompidos) | **XSD: concorda 52/52** com libxml2 e .NET (16 recusas, 36 aceites). **Hash:** lido em Latin-1, concorda em todos, exceto a convenção de entidades (achado A1); a leitura do navegador (UTF-8) acusa hash errado em todo arquivo com acento (defeito da ferramenta, igual ao B3 do TISS Manager) | **segundo motor web** (só XSD e hash; não confere regras de conteúdo) |
| **OAZEZ** (`cbhpm.com.br/validatiss`) | acessível, gratuito, "sem limites", sem conta | **sim** ("analisado e IMEDIATAMENTE apagado") | detecta "automaticamente" | recusa lixo e TISS sem cabeçalho, mas diz "validado com sucesso" para **XML truncado (M21)**, **namespace errado (M19)**, **hash errado (M20)** e para os 25 arquivos que o XSD recusa | **inutilizável como motor** (falso negativo em controles básicos) |
| **Validador TISS** (`validadortiss.com.br`) | programa Windows, plano grátis "1 máquina" | — | — | não executado | **fora**: é o validador C, cuja instalação o fundador vetou (B7: telemetria e licença grátis que veda uso comercial) |

Nenhum dado real foi enviado: o corpus é gerado pelo construtor do Qoro com identificadores sintéticos
(`registroANS` 123456, carteira `0000000000000001`, CNES 9999999, "Profissional Teste"), sem credencial.
Validação estrutural, por qualquer ferramenta, **não** garante o aceite de uma operadora específica.

**Achado A1 — revisto em 29/11/2026 (fidelidade clínica).** O Salutem calcula o hash do epílogo sobre o conteúdo
literal (`&amp;` como está no arquivo); o Qoro e o Voa calculavam sobre o valor decodificado. A primeira correção
(`7df7aa9c`, `tissText`) trocava `&`→`e`, `<`→`(`, `>`→`)` no texto antes de gerar o XML: igualava os hashes, mas
**mudava o sentido de texto clínico** (`SpO2 < 90%` virava `SpO2 ( 90%`). Foi **removida**. A correção definitiva:

- **Regra oficial lida na fonte.** O Componente Organizacional de setembro/2026, item 148, manda considerar o conteúdo
  das tags "de forma literal, desde o primeiro caracter à esquerda até o último caracter à direita, sem qualquer
  inserção, supressão, modificação ou ajuste", em ISO-8859-1. O documento técnico da ANS sobre o mesmo cálculo (Radar
  TISS 2011) inclui expressamente as "seqüências de escape" nesse conteúdo. O Qoro passou a calcular o hash sobre o
  **conteúdo literal** (a leitura do Salutem).
- **Texto íntegro.** O valor de todo campo vai ao XML sem troca. Só `&` e `<` viram entidade, porque o XML exige; `>`
  fica cru (só `]]>` vira `]]&gt;`), então `Glicemia > 200` dá o mesmo hash nas duas leituras. Caractere fora do
  ISO-8859-1 (ex.: `≤`) continua **erro claro com o campo**, para correção supervisionada; nunca troca em silêncio.
- **Campos afetados** (qualquer folha de texto; os de conteúdo clínico em negrito): **`indicacaoClinica`** (SP/SADT e
  solicitação), **`observacao`** (consulta, SP/SADT, solicitação), **`descricaoProcedimento`**, **`justificativaItem`,
  `justificativaGuia`, `justificativaProtocolo`** (recurso de glosa); administrativos: `nomeProfissional`, `nomeProf`,
  `nomeContratado`, `nomeContratadoSolicitante`, `nomeOperadora`. Campos codificados (`indicacaoAcidente`,
  `motivoEncerramento`, datas, valores, códigos) não têm esses caracteres.
- **Convenção explícita por integração.** `tissEpilogueHash(msg, 'literal' | 'decoded')`: o padrão é `literal`;
  `decoded` só por configuração da integração SOAP de uma operadora que o confirme na homologação
  (`TissSoapConfig.hashConvention`, pergunta 19 do pacote B5). Arquivo RECEBIDO de operadora (demonstrativo, resposta
  do webservice) é conferido pelas duas leituras e o resultado diz qual bateu; arquivo do próprio Qoro, só pela regra
  da ANS. A exportação do lote registra na auditoria `hashDependsOnConvention` quando algum texto tem `&` ou `<`.
- **Provas (29/11):** 8 textos clínicos de regressão (`SpO2 < 90%`, `Glicemia > 200 mg/dL`, `Dose < 5 mg`, `A & B`,
  `]]>`…) voltam idênticos da leitura do XML e o hash confere pela regra literal (`xml.test.ts`); o mesmo pelo
  webservice, com o XSD do webservice (`tiss-soap.test.ts`). Corpus regenerado (só o V1e mudou): libxml2 38/38 e
  14/14, .NET 38/38, **Salutem 52/52** (V1e em Latin-1: XSD e hash aceitos). Sondas
  `evidence/local-2026-11-29/a1-fidelidade` (observação, indicação clínica e descrição com `<`, `>` e `&`): os 3
  arquivos do gerador passam no XSD (libxml2) e no **Salutem com hash aceito**; os 3 controles com o hash da leitura
  decodificada são **recusados no hash** pelo Salutem, o que prova a convenção literal dele. A Voa (decodifica) acusa
  o hash do V1e: registrado como divergência de convenção (`hashConventionDivergences`), fora da contagem 36/36.
- **Resíduo:** qual convenção cada operadora usa só ela confirma (pacote B5, pergunta 19). A biblioteca comunitária
  `tiss-hash` (PyPI) afirma, sem fonte pública, que o MD5 usaria UTF-8; o texto oficial diz ISO-8859-1, que o Qoro
  segue e o Salutem e a Voa confirmam. Também vai como pergunta à operadora.

## 3. Matriz substitutiva

| Camada | Ferramenta e versão | SHA | Entrada | Resultado | Evidência | Limitação |
| --- | --- | --- | --- | --- | --- | --- |
| Estrutura XML | libxml2 (`xmllint-wasm` 5.3.0, integridade do lockfile) | `7df7aa9c` | corpus c1 (38) + c2 (14) | 0 divergência da expectativa | `data/tiss/corpus/4.03.00/c*/XSD_RESULTS.json`; `validate-xsd.ts` | — |
| Estrutura XML, 2º motor | .NET `System.Xml.Schema` 4.0.30319.42000 | `7df7aa9c` | c1 (38), c2 (14) | 0 divergência | `XSD_RESULTS_DOTNET.json`; `validate-xsd-dotnet.ps1` | — |
| Estrutura e hash, 3º | Voa `tiss` 0.5.0 (lxml/libxml2) | `7df7aa9c` | c1 (38) | XSD 38/38, hash 36/36 + 1 divergência de convenção (V1e: a Voa decodifica; a ANS manda o literal, A1) | `VOA_RESULTS.json`; CI `convenios-voa-tiss.yml` (PASS no `5417e3ea`) | mesmo motor de base (libxml2); falso positivo conhecido no `reducaoAcrescimo` |
| Independência web | Salutem (API pública) | corpus do `7df7aa9c` | 52 arquivos | XSD 52/52; hash ok em Latin-1 | `evidence/local-2026-11-28/validacao-web/SALUTEM_RESULTS.json` | motor do servidor não declarado; não confere conteúdo |
| Negativos estruturais | os 3 motores + Salutem | idem | 16 arquivos | todos recusados: obrigatório ausente (N14), domínio (N08, N09, R06, G06), tamanho (N07, N12, R03), formato (N06, N13, G05), casas decimais (N16a), namespace (M19), truncado (M21), lote misto ou acima de 100 (N23, N05) | idem | — |
| Semântica (ANS/TUSS) | validador do Qoro + TUSS 202609 | `7df7aa9c` | 21 arquivos com defeito de conteúdo | todos recusados pelo Qoro: TUSS inexistente e vencido, valor negativo, datas, senha vencida, DV de CPF e CNPJ, operadora diferente do destino, guia duplicada, versão 4.02.00, terapia sem indicação, quantidade, procedimento repetido, total divergente, justificativa curta, forma trocada | `corpus.test.ts`, suíte TISS 525 testes | as regras próprias de cada operadora não são conhecidas |
| Hash e codificação | Qoro + Voa + Salutem | idem | M20, M17, V18 | hash errado e UTF-8 declarado como ISO detectados; acento Latin-1 correto | idem | convenção de entidades: A1 |
| Fidelidade clínica (A1, 29/11) | Qoro (regra literal, item 148) + libxml2 + Salutem | working tree de 29/11 (ver commit A1) | 8 textos clínicos de regressão, 3 sondas + 3 controles, corpus 52 | texto lido de volta idêntico; hash literal aceito pelo Salutem; controle decodificado recusado; XSD válido | `xml.test.ts`, `tiss-soap.test.ts`, `evidence/local-2026-11-29/a1-fidelidade`, `evidence/local-2026-11-29/validacao-web` | convenção de cada operadora: B5 |
| Comunicação (SOAP/WSDL) | operadora stub P6.5 (`stub-operator.ts`), XSD oficial do webservice | CI do `5417e3ea` | 7 operações | envelope válido, `tissFault` (login, hash, schema), recusa de negócio, tempo esgotado sem reenvio do envio, reenvio só com deduplicação declarada, circuito por operadora, resposta adulterada nunca aceita, rede interna recusada | `tiss-soap.test.ts` (50 testes), `health-insurance-batch-connector-db.ts` | WSDL e URL reais de cada operadora |
| Backend | Vitest | `5417e3ea` | suíte inteira | ver CI | `ci.yml` | — |
| Banco | Postgres descartável do runner | `5417e3ea` | 45 harnesses + 24 legados | ver CI | `convenios-synthetic-db*.yml` | — |
| Permissões e isolamento | RLS forçada + harnesses | idem | clínicas A e B sintéticas | A não lê nem altera B; guias, glosas, autorizações e auditoria não atravessam clínicas; operadora é da clínica | matriz I.2 (0162, 12 provas), `authorization-db` (3, 8), `glosses-payments-db` | — |
| Interface | Playwright no Preview | `03cba3f5` e composição | contas sintéticas | P1.13 4/4, S2 3/3 (27/11); composição 30/30 (25/11) | `e2e/convenios-*.spec.ts` | P4.7, S3 e S4 esperam as migrations no DEV |
| Segurança | Semgrep (check do PR); Snyk CLI 1.1309.0 | `5417e3ea`, composição `c63f516d` | código e lockfile | ver seção 5 | `C:\dev\qoro-snyk-audit-tiss-20261128` (fora do repositório) | check integrado do Snyk sem cota |
| Auditoria | RFC 3161 (DigiCert, Sectigo) | `7dce2759` | cadeia sintética | selo 8/8, cadeia 8/8, interoperação real | `s5-contrato-trilha-59.md` | operação diária ainda não ligada |
| Financeiro | harness da P15.6 | legado no `5417e3ea` | jornada sintética | 13/13, diferença R$ 0,00 | `roteiro-revisao-financeira-p156.md` | aceite formal do fundador |
| Performance | runner | — | fila XSD, outbox | XSD 31,6 guias/s isoladas; outbox ~15 atend./min sustentado | `r41-xsd.md`, `outbox-capacidade.md` | Vercel não medida |
| IA (P11) | roteiro determinístico; Gemini real | `5417e3ea` | 8 jornadas | determinístico PASS; **Gemini real NOT RUN** (seção 6) | `agent-insurance-*-db.ts` | — |

## 4. B5 — pacote técnico × homologação real

**B5 TECHNICAL PACKAGE: PASS.** Os 16 itens da ordem estão cobertos por prova executável: XML nos schemas oficiais
(seção 3), validação web independente (seção 2), simulador de operadora (stub P6.5), autorização (`authorization-db`,
12 provas; `series-authorization-db`), envio e recebimento sintéticos (7 operações do webservice, protocolo a partir
da resposta conferida), glosas e recursos (`glosses-payments-db`: glosa parcial e integral, recurso, revertida e
definitiva, pagamento parcial e integral, duplicados, estorno; corpus c2 G01–G08), rejeições (`tissFault` e recusa
de negócio), tempo esgotado, retransmissão e idempotência (envio não repetido sem deduplicação declarada; consulta
repetida até o limite), protocolos sintéticos e divergências de conteúdo (hash, outra operadora, fora do XSD, lote
trocado, DTD). Dossiê: este arquivo e `pacote-homologacao-operadora-b5.md`.

**B5 REAL OPERATOR HOMOLOGATION: BLOCKED.** Só uma operadora participante prova:

1. credenciamento do prestador e o código dele na operadora;
2. URL, WSDL e credenciais reais do webservice (e se a senha vai em texto ou em hash);
3. regras próprias do manual do prestador (campos que a operadora torna obrigatórios além do XSD);
4. a convenção de hash que o sistema dela usa (A1) e a exigência ou não de assinatura digital XMLDSig;
5. protocolo, demonstrativo de análise e de pagamento reais;
6. prazos, janelas e limites de lote do ambiente dela;
7. o aceite formal de homologação (documento da operadora).

## 5. Snyk e Semgrep

- **Snyk Open Source (CLI, org `joaomarcos-techia`):** no #55 sozinho (`5417e3ea`, base main antiga `5620a098`),
  459 dependências de produção com 15 IDs (1 crítico `esbuild`, 2 altos `next`, 20 médios), **todos de `next@15.5.28`
  e de transitivas do `@sentry/nextjs` da main**; o TISS acrescenta só o `xmllint-wasm` (13 linhas do lockfile).
  Na **composição #68 + #55 (`c63f516d`): 0 achados em 459 dependências**. Depois do rebase sobre o comercial, o TISS
  não traz vulnerabilidade de dependência.
- **Snyk Code (CLI) na composição:** 916 resultados; contra os 611 já classificados da base comercial
  (`code-247dd038.json`), 450 novos por impressão digital. Nos arquivos do TISS, 15 HIGH: 12 literais SINTÉTICOS de
  harness (chaves fixas para reprodutibilidade, nunca credencial), 1 SQLi na rota CSV do relatório (falso positivo:
  todos os valores são parâmetros do `sql` do Drizzle; datas por regex e operadora por `z.uuid()`), 2 ReDoS no
  executor local de workflow (a expressão é o argumento `--only` do próprio operador). MEDIUM do código do app: SQLi
  em consultas parametrizadas (`sql.raw` só com constantes internas: carência, colunas, tabelas da retenção,
  partições), MD5 do hash TISS (exigido pela norma, não é proteção), DOMXSS em link `blob:` do próprio download,
  HTTP no stub de teste em loopback. **Nenhum achado explorável confirmado**; os alertas continuam no scanner (sem
  ignore). JSONs com SHA-256 em `C:\dev\qoro-snyk-audit-tiss-20261128` (não publicados).
- **Checks integrados do PR:** há dois. O da org `joaomarcos-techia` continua ERROR **antes do scan** ("You have used
  your limit of private tests"). O da org **`joaomarcosrodduarte`** (associado pela frente comercial) **RODOU e
  passou** no `5417e3ea` (18:55 UTC) e no `b73bdd87` (19:31 UTC): "1 security test has passed", o teste de
  dependências do PR contra a base. Snyk Code não tem check integrado; a triagem dele é a da CLI acima.
- **Semgrep:** check do PR (ver o PR no SHA final).

## 6. P11 com o Gemini real

Pronto e NÃO executado. O harness `agent-insurance-gemini-real-db.ts` e o workflow manual `convenios-gemini-real.yml`
rodam as 8 jornadas da seção 24 com o modelo do projeto (`gemini-3.6-flash`), sem roteiro para o modelo, com teto
de custo (preço da tabela cheia, US$ 1,50 / 7,50 por 1M; a promocional até 31/12/2026 é a metade) e registro de
tokens, custo, ferramentas, texto cru e veredito por jornada.

**Bloqueio:** a única chave do Gemini é a da Production (projeto `qoro-510304`, "Gemini API Key"); usá-la num pipeline
público está vetado, e o Postgres descartável não roda no notebook. A criação de uma chave de teste restrita foi
recusada pela política de permissões desta sessão. **Para destravar (fundador, 2 minutos):** no Google Cloud do
projeto Qoro, criar uma chave restrita à "Generative Language API", gravá-la como segredo `GEMINI_API_KEY_P11_TEST` do
repositório e disparar `gh workflow run convenios-gemini-real.yml --ref feat/convenios-tiss-20261110 -f only=1,2 -f
max_usd=1` (amostra) e depois sem `only`, com `max_usd=3`. Estimativa: US$ 1–2 a bateria inteira. Apagar a chave
e o segredo ao fim.
