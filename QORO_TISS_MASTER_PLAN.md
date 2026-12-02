# QORO_TISS_MASTER_PLAN — Convênios e Guias TISS (produção)

> **Fonte única de verdade** do módulo Qoro Convênios — Guias TISS Inteligentes.
> Comece pela seção [ESTADO ATUAL](#estado-atual-da-implementação) e siga o
> [Protocolo de Retomada](#protocolo-de-retomada). O status escrito não basta:
> confira o repositório e as evidências.

| Campo | Valor |
| --- | --- |
| Revisão | **rev.2: plano de produção** (10/11/2026). A rev.1 (MVP) está no commit `62b53f4e`. |
| Objetivo | **Production Ready.** Não é MVP nem prova de conceito. |
| Repositório | `joaomarcos-techia/Project_OS` |
| Worktree | `C:/dev/Qoro_convenios_tiss_20261110` |
| Branch | `feat/convenios-tiss-20261110` (de `origin/main` `5620a098`); no GitHub desde 11/11 como backup, com **PR draft [#55](https://github.com/joaomarcos-techia/Project_OS/pull/55)** (não mergear) |
| Versão TISS de referência | Padrão TISS **setembro/2026**; Comunicação **4.03.00**; TUSS **202609** |

**Legenda**

- **[VERIFICADO]**: lido no código ou em fonte oficial, com caminho citado.
- **[HIPÓTESE]**: falta comprovar.
- **[DECISÃO]**: ver seção L.1.

**Estados de maturidade** (não confundir; cada capacidade avança por eles em ordem, ver A.5):

| Estado | Significa |
| --- | --- |
| **Implementado** | o código existe |
| **Testado** | os testes rodaram e o resultado está registrado |
| **Validado** | os critérios funcionais e técnicos foram aprovados |
| **Homologado** | o fluxo foi aceito no ambiente externo exigido (operadora) |
| **Pronto para produção** | os requisitos técnicos, operacionais, de segurança e de liberação estão satisfeitos |
| **Publicado** | implantado e habilitado, com autorização |

---

## ESTADO ATUAL DA IMPLEMENTAÇÃO

> Seção permanente. Atualize a cada tarefa concluída, bloqueada ou interrompida.

| Campo | Valor |
| --- | --- |
| Data da última atualização | 29/11/2026, tarde (**P12.6 e P15.6 concluídas**; Gemini real com a chave de teste; execução da minimização da carteirinha; S5 provada no DEV; #68 não mergeado: ver o checkpoint de 29/11, tarde) |
| Fase atual | **P1 concluída**; P9 (lotes, XMLs, recurso) e P12 (armazenamento) validadas; ponte financeira (P1.10/P10.2/P10.3) pronta como candidata 0153; interface (P7.7/P9.9) implementada e testada; P9.5, P8.7/P6.2, P10.4 e P10.5 pendentes |
| Tarefa em andamento | **25/11 (noite):** missão de conformidade concluída no #55 (`022063b0` + docs); à espera da consolidação #53 → #56 (agora no #64, `92363ef1`) para o rebase final; **CI bloqueada pela cobrança do GitHub Actions**; patch do Marco Civil para o #53 com prazo em 01/12/2026 05h UTC |
| Última tarefa concluída | **P15.1** (20/11): ajuda do TISS na central de documentação existente (5 tópicos, categoria Financeiro, testes 18/18), além de runbooks, domínio e known-limitations. Mesmo ciclo: P9.4 no teto "Testado" (envio pelo conector com recibo conferido, 7/7), destino do conector só público (P15.5), benchmark do outbox (25 rodadas no runner) |
| Progresso | **110 de 117 tarefas concluídas (94,0%)** (02/12, 06h UTC: nenhuma nova; **monitor automático da P15.9 publicado** — Production `ffc75d9c` (`dpl_98NC…`) desde 06:13:26Z, cron em espera até a clínica piloto ser ligada; ver o checkpoint) (02/12, manhã: nenhuma nova; **monitor agendado da P15.9 pronto no PR #90** (cron de hora em hora, só leitura, registro diário em `system_metrics_daily`; aguarda GO de deploy); guia operacional do piloto pelo portal; #89 mesclado; ver o checkpoint) (02/12, madrugada: nenhuma nova; **disponibilidade de Convênios ligada pelo fundador** às 04:20:39Z, auditada, com TOTP sem reuso; **nenhuma clínica com o módulo**, 0 guias; P15.8 PARTIAL e P15.9 NOT STARTED; Production `f9fc689c`, promovida pela frente do AbacatePay; ver o checkpoint) (01/12, noite: **+P12.3 e +P12.13** pela decisão empresarial conservadora do fundador sobre a B6, sem parecer externo; Política de Privacidade corrigida publicada em qoro.dev; aviso às clínicas pronto, entrega pelo fundador; Resend DEV sem chave existente recuperável; ver o checkpoint) (01/12, 16h UTC: nenhuma nova; **#82 e #84 publicados** — Production `37fa6dbf`, aviso de CPF e trava de reuso do TOTP no impersonate e na revisão do AbacatePay; Convênios segue desligado; ver o checkpoint) (01/12, fim da tarde: nenhuma nova; #82 mesclado (aviso de CPF, sem promoção); Política corrigida em PR da landing; Sentry lido (0 erro de Production desde o release); reuso de TOTP no impersonate e na revisão do AbacatePay confirmado e corrigido no #84 (sem merge); piloto aguardando o aceite do cliente real; ver o checkpoint) (01/12, tarde: nenhuma nova; **interruptor de disponibilidade publicado** — PR #80 com TOTP não reutilizável, estado anterior/posterior e lock, promovido às 13:49Z em `d3801139`; TISS segue desligado; P15.8 com o bloqueio técnico resolvido e PARTIAL pela ativação; aviso de CPF no PR #82, sem merge; ver o checkpoint) (01/12, manhã: nenhuma nova; estabilização sem erro, TISS inerte em 10 cenários, piloto interno pronto, procedimento da P15.8 e monitor da P15.9 prontos; achado: faltava o interruptor de disponibilidade no console, corrigido no PR #80 e não publicado; ver o checkpoint) (01/12: nenhuma nova; **release técnico do TISS em Production executado**, com 0169–0174 aplicadas, `48a38a94` promovido e TISS inerte; P15.8/P15.9 seguem PARTIAL pela ativação piloto) (30/11, noite: **P12.8 entrou** — S6-A implementada, S9 conferida contra o texto integral, com a ressalva de que não é conformidade declarada pela ANS; vale com o merge do PR com CI verde; ver o checkpoint) (30/11, tarde: nenhuma nova; segredo rotacionado, firewall corrigido, lock da 0171 limitado e ensaiado; ver o checkpoint) (30/11, manhã: nenhuma nova; resíduos técnicos fechados no PR #72 e decisões externas em pacote único) (30/11, madrugada: **P12.9, P12.10, P14.3, P14.5, P15.2 e P15.5 entraram**, com a 0171 e a 0172 do #59 no DEV e a regressão E2E no código integrado) (29/11, noite: **P4.7 e P12.12 entraram**, depois do merge do comercial, das 0169–0170 no DEV e dos E2E) (29/11, tarde: **P12.6 e P15.6 entraram**) (28/11, noite: **P11.1 e P11.2 entraram**; 28/11: P1.13 era a 95ª; ver os checkpoints de 28/11) (26/11: **P13.5 entrou** pela política composta autorizada pelo fundador; P4.7, P12.9, P12.10 e P12.12 em PASS TÉCNICO LOCAL; ver o checkpoint de 26/11) (25/11: **P3.3, P5.2, P8.4, P10.6, P12.11 e P12.15 entraram**; matriz no checkpoint de 25/11) (20/11: **P15.1 entrou**; P9.4 no teto "Testado", não contada; 19/11, madrugada: **P6.5, P12.5 e P14.4 entraram** — P6.5 e P12.5 no alcance sem operadora, P14.4 com um desvio registrado; 18/11, 2º ciclo: **P9.10 e P5.1 entraram**; P4.7 e P15.5 PARCIAIS; achado da P4.7 corrigido; ver o checkpoint de 18/11, 2º ciclo) (P8.6 entrou em 15/11, noite, 2ª rodada: XML SP/SADT do fluxo real validado no XSD oficial no job sintético; ver a linha da P8.6): P0.1–P0.9, P1.1–P1.10, P4.5, P6.2, P7.1, P7.2, P7.3, P7.4, P7.6, P7.7, P8.1, P8.2, P8.3, P8.5, P8.6, P8.7, P9.1, P9.2, P9.3, P9.5, P9.6, P9.7, P10.1, P10.2, P10.3, P10.4, P10.5, P12.7, P12.14, P13.1, P13.2, P13.3, P13.4, P13.7, P14.1, P15.7, P2.1, P2.3, P2.4, P2.6, P3.1, P4.1, P4.4, P9.8, P9.9, P2.2, P4.3, P2.7, P5.3, P12.1, P3.2, P14.2, P4.6, P6.1, P6.4, P7.5, P1.12, P6.3, P6.6, P12.2, P0.10, P1.14, P4.2, P12.4, P9.10, P5.1, P6.5, P12.5, P14.4, P15.1. P10.5 **homologada no alcance do Asaas Sandbox** (13/11). P4.3, P2.7, P3.2 e P4.6 **validadas no Preview DEV**. R54 provado em banco descartável com o Asaas simulado; **homologação de estorno no Sandbox não executada** (procedimento em docs/convenios/homologacao-r54-sandbox.md). P6.5 e P12.5 contadas no teto "Testado" (sem operadora); a homologação de cada operadora segue em L.2 (B5). Nada em produção; nenhuma homologação com operadora real. |
| CI oficial (GitHub Actions) | **Liberada em 14/11** (GitHub Pro; o job voltou a iniciar). `0d2aa4f3` reexecutado: **CI e ADR advisory verdes** (run 43591045113, 15 min 28 s, 25 passos). SHA final do ciclo: ver o registro M de 14/11 (noite). Até `1b09267e` verde; `e6e91139`…`a77e0aea` não iniciaram por cobrança (não reexecutados: a CI do HEAD cobre a mesma árvore e mais) **Fim da noite de 14/11:** CI 43672065842 verde no `4078a474`, com o passo novo da P12.1 em Postgres temporário (5/5); também verdes `2d3c79e6` (43667255805) e `e552a692` (43669520460). **15/11 (manhã):** CI 43711988363 verde no `2273f96d` e CI 43714907677 verde no `c5fce3fa` (todos os passos, inclusive isolamento entre clínicas e de todas as tabelas de Convênios em Postgres temporário, build e E2E público). **15/11 (tarde):** verde em `6de3c14e` (43745643994) e `a87fbded` (43746993053); vermelha em `0206d7d1` (inventário desatualizado, corrigido) |
| Capacidades em produção | nenhuma (ver A.5) |
| Testes aprovados | Ver o registro de 12/11 (tarde): suíte completa com cobertura e harnesses (bloqueio comercial 11/11, cadeia unida 10/10, ponte 18/18, glosas 16/16, lotes 16/16, bucket real 13/13, leituras da interface 6/6, XML do recurso 6/6, demais Convênios verdes) |
| Bloqueios ativos | B4 (integração: #53 primeiro, depois reconciliar o #55, D22; **colisão de migrations**: ver o aviso abaixo), B5 (operadora e clínica piloto), B6 (retenção legal), B7 (Validador TISS para Windows: **instalação não autorizada**), **B10** (segurança ANS: direção do fundador para S1–S10 em 11/11; **nada ligado para usuários reais**), **B11** (AbacatePay: com o agente do #53; Asaas: sandbox ok) |
| Decisões | D1–D12 aprovadas ou adotadas; D13–D17 adotadas no escopo delegado; D18 aprovada; D19 adotada e mantida, **com o ensaio no DEV substituído pela D23**; **D20 aprovada em direção técnica em 11/11** (arquivos cifrados em armazenamento privado; o alcance do requisito 56 segue em consulta formal); **D21** adotada; **D22 corrigida em 11/11** (L.1); **D23 do fundador em 11/11 (noite):** nenhum ensaio de DDL no DEV compartilhado sem aprovação específica |
| Arquivos alterados | este documento; `docs/adr/072-convenios-e-tiss.md` (era 067); `src/contexts/health-insurance/**`; `src/lib/xlsx/**`; `src/lib/validation/cnpj.ts`, `document.ts`; `src/lib/masks.ts`; campos de CNPJ do perfil, fornecedores e `/join`; `scripts/tiss/**`; `data/tiss/**`; `evidence/tiss-validadores-2026-11-10/**`; `docs/architecture/*` |
| Próxima ação exata | **Fundador:** enviar o pedido ao suporte do Asaas (R54); decidir P4.7-b, B6, B7, S1–S9; sessão da revisão financeira (P15.6). **Dono do #56:** aplicar os quatro patches de `docs/convenios/patches/56-*` (consultório, agenda, Financeiro, P-19 do Caixa). **Dono do #53:** nota da P12.15 (conexão Asaas/WhatsApp) e leitura final do R61-B. **Merge real:** #53 → #56 → #55, sem habilitar TISS para clínicas reais (produção NO-GO) |

> **⚠ Risco de colisão de migrations (registrado em 11/11; leia antes de criar qualquer migration).**
> - **Ledger real** (DEV, só leitura, conferido por SHA-256): 144 linhas. 0000–0135 da `main`; 0136–0142 do #53 (**aplicadas**); 0143 `tiss_catalog` do #55 (**aplicada**, última linha, `when` 1794330000000).
> - **Não aplicadas, todas do #55:** 0144–0150 (a 0149 e a 0150 entraram em 11/11 à noite, depois de reconferir o ledger e o #53 em `b6965447`). Nenhum número fica "reservado" enquanto não for aplicado no DEV. **Nenhum ensaio de DDL no DEV sem aprovação (D23).**
> - O gate do #53 (`assertMigrationJournalOrder`) exige `idx` contíguo. Por isso, **qualquer migration nova do #53 antes do merge colide com a faixa do convênio**: 0143 já está aplicada, e 0144+ deixa buraco no branch dele.
> - **A orientação de 11/11 de "começar em 0146 ou acima" estava errada e foi retirada.**
> - Estratégia única e mensagem ao agente do #53: `docs/convenios/coordenacao-migrations.md`.
> - Prova offline de que a união `main` + #53 + #55 passa no gate do #53: `src/contexts/health-insurance/migration-ledger.test.ts`.
> - Nenhuma aplicação persistente no DEV até a ordem ser resolvida (D19, D22).

---

### Checkpoint de 14/11/2026 (noite)

| Item | Estado |
| --- | --- |
| HEAD | commit da P12.1 sobre `8bc331e8` (`feat/convenios-tiss-20261110`) |
| PR | #55 **draft**; sem merge; #53 também draft (`f94248ef`) |
| GitHub Actions | liberado (GitHub Pro, 14/11); o token local não lê a cobrança (falta escopo `user`), por isso a prova é a execução |
| Última CI aprovada | `8bc331e8`: CI 43652860044 e ADR advisory verdes; `2dbe2359`: CI 43648393690 verde (17 min); `0d2aa4f3` reexecutado verde (43591045113). O SHA seguinte (P12.1) tem a CI acompanhada no PR |
| Migrations | DEV 161 linhas (0159 do #53 e 0160 do #55 aplicadas); **0161 (P4.6) candidata, só local e descartável** (coordenacao-migrations.md §17); guarda de composição nos migradores; produção intocada, ledger de produção não lido |
| Progresso | ver "Progresso" acima (contagem só de tarefas Concluídas) |
| Jornada E2E | P3.2 no Preview pendente (ver o registro M de 14/11, noite) |
| Dependências de outros agentes | UI: menu (entrada pronta), moldura das telas, causa do R51 no shell; AbacatePay: composição da 0159 no lançamento e D24 em Asaas/IA (P12.15) |
| Riscos ativos | R51 (hidratação rara), R56 (composição até o lançamento), R57 (deriva histórica de hash), B5 (operadora), B6 (retenção), B7, B10 |
| Próximo passo exato | P12.2 → P14.2 → P6.4 (classe A abaixo), em paralelo com a UI no menu |

**Classificação das tarefas abertas (14/11, noite).**

- **A. Implementáveis agora (sem operadora, pagamento, produção, credencial de terceiro ou aprovação):**
  - fundação e segurança: P1.12, P1.13 (interruptor por clínica, sem ligar para clínica real), P1.14, P12.2, P12.4,
    P12.6;
  - fluxos começados: P7.5, P8.6, P13.6, P12.13 (parte técnica);
  - regras e financeiro: P4.2, P4.6, P4.7, P5.1, P8.4, P9.10, P10.6;
  - autorizações sem conector: P6.1, P6.4 (porta + adaptador manual; fecha a P12.5), P6.6;
  - IA: P11.1 e P11.2, com a decisão D24 do #53 para IA;
  - qualidade e documentação: P14.2, P14.3, P14.4, P14.5, P15.1, P15.2 (homologação interna no Preview), P15.5.
- **B. Dependentes da UI** (contrato pronto em docs/convenios/handoff-ui.md): entrada do menu (R39), P3.3 (selo na
  agenda), P5.2, P6.3, P12.11.
- **C. Dependentes de homologação externa:** P2.5 (parte externa: C1–C10), P6.5, P9.4 (webservice), P15.3, P15.4.
- **D. Dependentes de decisão humana:**
  - P12.3 (B6), P12.8/P12.9 (S1–S4), P12.10 (S5), P12.12 (S8), P13.5 (B7), P15.6 (revisão financeira), P15.8,
    P15.9;
  - homologação do R54 no Sandbox (autorizar o pagamento de teste e o estorno);
  - leitura só leitura do ledger de produção e confirmação do backup gerenciado;
  - P12.15 é do dono do #53.

**Ordem dentro da classe A** (critério do ciclo: risco financeiro, inconsistência clínica, segurança):

1. P12.2, matriz de permissão por action (a P12.1 foi concluída em 14/11, noite);
2. P14.2, concorrência;
3. P6.4, porta do conector, que fecha a P12.5;
4. P4.6 (retorno contratual) e P10.6 (Caixa separa paciente × operadora);
5. P7.5, P8.6 e P13.6;
6. P12.6, observabilidade.

### Checkpoint de 15/11/2026 (madrugada)

| Item | Estado |
| --- | --- |
| HEAD | `4078a474` (`feat/convenios-tiss-20261110`); PR #55 **draft**, sem merge; #53 draft (`10e5d43b`) |
| CI | CI 43672065842 verde no `4078a474`, com o passo novo da P12.1 em Postgres temporário (5/5); também verdes `2d3c79e6` (43667255805) e `e552a692` (43669520460) |
| Migrations | DEV 161; 0161 candidata (P4.6), não aplicada no DEV; produção intocada; cauda 0143–0158 fixada; pré-voo do ledger de produção pronto (só leitura provada), não executado; com a 0161, o pré-voo espera `pending=26` |
| Backup | ativado (informado); garantias técnicas a verificar no painel (§14) |
| Jornada E2E | etapas da ficha 2/2 no Preview `e552a692` (teclado, outra clínica 404, vazio, duas carteirinhas com uma vencida, rótulo "Guia de consulta nº", trial, suspensa; desktop, celular, médica sem a aba), depois da jornada r4 com 21 etapas verdes no `1291e8fc`; jornada completa no SHA final pendente (o encaixe é recusado depois das 23h30 pela agenda) |
| P14.2 | harness 5/5; lote de harnesses 27/27; mensagem da ação corrigida em 15/11 (local) |
| P4.6 | implementada; 0161 candidata provada em descartável (9/9); lote de harnesses 27/28 na primeira rodada (o de composição contava 161 fixo), 14/14 depois do ajuste; commits locais até a 0161 estar no DEV |
| Progresso | **68 de 117 (58,1%)** |
| Coordenação | UI: janela de testes pesados aceita e usada (23:33–00:10); terminologia de guias decidida pela UI e aplicada; títulos de página nas 13 telas; divisão de arquivos (handoff-ui.md §8). #53: release congela a cauda TISS do `4d0ed1d5` |
| Próximo passo exato | ver "Próxima ação exata" acima |

### Checkpoint de 02/12/2026, 06h UTC — monitor da P15.9 publicado (GO mestre executivo final)

| Item | Estado |
| --- | --- |
| PR #90 | mesclado (`ffc75d9c`), CI verde; candidato `dpl_98NC…` com smoke e cron ok; **promovido às 06:13:26Z**; reversão `dpl_ExNT…` (`f9fc689c`) |
| Pós-voo | ledger 176; disponibilidade ligada; 0 clínicas com o módulo; só heartbeats mudaram; Sentry 0 erro; logs sem 5xx, erro ou aviso |
| Monitor | `/api/cron/tiss-pilot-monitor` de hora em hora, em espera (`skipped`); os 7 dias começam no `enabled_at` da piloto |
| Resend DEV | chave existente inválida; nenhuma nova por decisão do fundador |
| Sentry | filtro do alerta pelo painel (token só lê) |
| Privacidade | comunicado e e-mail não enviados; prazo não começou |
| Contagem | **110/117**. P15.8 PARTIAL; P15.9 NOT STARTED (monitor publicado) |

### Checkpoint de 02/12/2026, manhã — reta final: monitor agendado, guia do piloto e pendências humanas

| Item | Estado |
| --- | --- |
| PR #89 | mesclado (`79d95e32`), CI verde; Production inalterada (`f9fc689c`) |
| P15.9 | **monitor agendado pronto** no PR #90: `/api/cron/tiss-pilot-monitor`, de hora em hora, só leitura, piloto pelo `enabled_at`, registro diário em `system_metrics_daily`, alerta pelo fluxo de Convênios no Sentry; script manual com a mesma coleta (saída idêntica na Production); 25 testes; gates ok. **Não mesclado:** levar à Production pede GO de deploy |
| B5 | `guia-operacional-piloto-portal.md`: ciclo da guia pelo portal, travas de duplicidade do banco, rejeição e reversão; o roteiro de webservice (H22–H26) segue no pacote B5 |
| Piloto | elegibilidade comercial sem atalho (`piloto-cliente-real.md` §2.1); aceite e GO pendentes |
| Pendências só do fundador | comunicado e e-mail de privacidade; chave Resend DEV só de envio; filtro de ambiente do alerta no Sentry; GO de deploy do #90; GO de ativação da clínica |
| Contagem | **110/117**, sem mudança. P15.8 PARTIAL; P15.9 NOT STARTED |

### Checkpoint de 02/12/2026, madrugada — verificação da ativação de Convênios

| Item | Estado |
| --- | --- |
| Escopo | só `convenios.available = true` (04:20:39Z); 0 clínicas com o módulo; 46 tabelas `hi_*` vazias; nenhuma exposição às clínicas |
| Auditoria | `health_insurance.availability.enable` do super admin do fundador, `false` → `true`, motivo, referência de TOTP sem reuso, mesma transação da flag |
| Production | `f9fc689c` (`dpl_ExNT…`, alias de 04:02:50Z, frente do AbacatePay); ledger 176; logs sem 5xx, erro ou aviso; Sentry: QORO-3Q (anterior, sem relação) |
| Piloto | aceite não recebido; situação comercial da clínica piloto no registro privado |
| Privacidade | comunicado e e-mail não enviados; prazo de 15 dias não começou; texto ajustado para "em fase piloto e liberado clínica a clínica" |
| Contagem | **110/117**, sem mudança. P15.8 PARTIAL; P15.9 NOT STARTED |

### Checkpoint de 01/12/2026, noite — Política publicada, aviso às clínicas, B6 decidida, Resend e Sentry

| Item | Estado |
| --- | --- |
| Production do app | `37fa6dbf` (`dpl_3KCR…`), sem mudança. A `main` (`645e1371`) traz o #76 e não é promovida por esta frente |
| Ledger | **176**: a 0175 (recibos do AbacatePay) foi aplicada pela frente do AbacatePay, fora desta rodada; aditiva e compatível com o `37fa6dbf` |
| Política | landing_page #8 mesclado (`1fc8d560`, 18:03:59Z) e servido em qoro.dev (`dpl_FtQv…`, 18:04:10Z), conteúdo conferido; correções extras: data ISO e AbacatePay |
| Aviso às clínicas | textos do comunicado e do e-mail prontos (`rodada-20261201-noite-politica-b6.md` §3); entrega pelo fundador; coleta de CPF de usuário real só 15 dias depois da entrega |
| B6 | P12.3 e P12.13 decididas pelo fundador (`consulta-juridica-b6.md` §7); catálogo e teste atualizados; nada descartado |
| Resend DEV | BLOCKED: nenhuma chave existente tem valor recuperável |
| Sentry | alerta de erro sem filtro de ambiente; token só de leitura; filtro pelo painel |
| PR #86 | mesclado (`645e1371`), sem promoção |
| Contagem | **110/117** (+P12.3, +P12.13). Restam P2.5, P9.4, P13.6, P15.3, P15.4 (B5) e P15.8, P15.9 (piloto) |

### Checkpoint de 01/12/2026, 16h UTC — publicação do #82 e do #84 (GO do fundador)

| Item | Estado |
| --- | --- |
| Merge | #84 em `37fa6dbf` (15:53Z), CI verde no SHA exato |
| Production | promovida às 16:04:25Z: `dpl_3KCRak7koz9iHKMYYQZNEtLkZj4Y` (`37fa6dbf`); sem migration; ledger 175 |
| Pós-voo | smoke e health profundo ok; banco sem mudança (interruptor desligado, Convênios zero, financeiro inalterado); monitor com saída 0; Sentry 0 erro de Production de 13:49Z a 16:05Z |
| Fora deste GO | Política (landing_page #8), à espera da decisão sobre o aviso de 15 dias |
| Contagem | **108/117**, sem mudança |

### Checkpoint de 01/12/2026, fim da tarde — #82, Política, Sentry, Resend, TOTP e piloto com o cliente real

| Item | Estado |
| --- | --- |
| PR #82 | mesclado em `3badb85f` (15:07Z), CI verde no head exato, S6-A 9/9; **sem promoção** (Production segue `d3801139`) |
| CPF do paciente | textos diziam "opcional"; no Qoro é **obrigatório** no cadastro. Corrigido nos textos; mudar a regra seria decisão de produto com DDL |
| Política | correção preparada (landing_page #8, sem merge): cifra × HMAC, CPF da equipe só nos casos reais; aviso de 15 dias a decidir |
| Sentry | `SENTRY_PERSONAL_TOKEN` válido (escopos de leitura); 0 erro de Production de 09:51Z a 15:12Z; 4 issues de Production em 14 dias, todos resolvidos (comercial) |
| Resend DEV | revogação da antiga confirmada pelo fundador; a chave do `.env.local` parou de autenticar às 14:43Z (a conferir no painel) |
| TOTP | reuso confirmado no Supabase real de DEV e corrigido no impersonate e na revisão do AbacatePay (PR #84, sem merge); MFA do login como risco residual |
| Piloto | aguardando o aceite do único cliente real; checklist (`piloto-cliente-real.md`), roteiro de demonstração (`demonstracao-interface.md`), leitura diária do Sentry e avaliação de agendador prontos |
| Contagem | **108/117**, sem mudança |

### Checkpoint de 01/12/2026, tarde — publicação do interruptor de Convênios (PR #80) e preparação do piloto

| Item | Estado |
| --- | --- |
| PR #80 | endurecido antes do merge (TOTP não reutilizável sem DDL, `before`/`after`/`changed` em `super_admin_actions`, advisory lock da chave; provas de banco 11/11); mesclado em `d3801139` (13:33:37Z) com CI verde no head exato |
| Production | promovida às 13:49:10Z: `dpl_AVowYodkBaohuDJBR5qFD51nWEZ4` (`d3801139`); sem migration; ledger 175; pós-voo verde (smoke, health profundo, banco, monitor com saída 0, logs sem erro) |
| Interruptor | publicado e **desligado** (`platform_settings` vazio); nenhuma mudança de estado na Production; conferência visual no checklist do fundador |
| Piloto | clínica escolhida pelo fundador, que conversa com ela; nada ligado; `ativacao-piloto-p15-8.md` atualizado (11 passos, código novo a cada mudança, participação voluntária, dados de ensaio, sem faturamento real) |
| Aviso de CPF | PR #82 (aviso antes da coleta, sem consentimento nem base legal declarada), CI e **sem merge**; revisão jurídica pendente (B6) |
| Sentry | `SENTRY_AUTH_TOKEN` do `.env.local` não é token (URL de relatórios de segurança); monitoramento BLOCKED até um token pessoal de leitura |
| Resend DEV | chave nova verificada de ponta a ponta; revogação da antiga não verificável sem ambiguidade (PARTIAL) |
| Contagem | **108/117**, sem mudança: P15.8 exige a ativação na clínica piloto; P15.9, 7 dias depois dela; B5 e B6 pendentes |

### Checkpoint de 01/12/2026, manhã — pós-release: estabilização, inércia, piloto interno e preparação da P15.8/P15.9

| Item | Estado |
| --- | --- |
| Autorização | GO mestre de estabilização do fundador (01/12): leituras só de leitura, testes sintéticos, merge documental do #78, preparação do piloto e do monitoramento. **Não** autoriza migration, promoção, ativação do TISS, S5 nem contato externo |
| GitHub | PR #78 integrado (`cabb7f52`, 10:42:21Z; CI verde no head `b7429841`; lint da cópia do script de evidência corrigido e os 3 logs publicados). `main` = `cabb7f52`; **Production = `48a38a94`** (`dpl_HQbJ9nA3`); a diferença entre as duas é só documentação |
| Estabilidade (09:51–10:44Z) | 0 linhas 5xx, de erro, fatais ou de aviso nos logs da Vercel; ledger 175; RLS em 166/166; trilhas íntegras; 0 locks; 6 crons com sucesso no build novo; financeiro sem mudança; outbox limpo; Marco Civil intacto (`docs/convenios/pos-release-estabilizacao-20261201.md`, `evidence/local-2026-12-01/pos-release/`) |
| TISS inerte | 10 cenários (trial, sem assinatura, sem módulo, sem perfil, sem permissão, URL, API, financeiro, lote, ativação sem GO) no estado real e na prova sintética do SHA da Production; 27/27 rotas barradas sem sessão; `PRODUCTION_HOMOLOGATIONS` vazio; nenhuma `TISS_*`, sem GO da S5. **Nenhum defeito de segurança** |
| Comercial | **PARTIAL:** nada mudou nos dados, e o código dos webhooks da assinatura é idêntico ao anterior; o webhook de paciente mudou, mas tem 0 uso na Production. Faltam o aceite humano autenticado e o primeiro webhook real no build novo |
| Achado | **não havia caminho no console para ligar `convenios.available`**: a P15.8 era inexecutável pelo caminho auditado. Corrigido no PR #80 (AAL2 + TOTP + motivo + `super_admin_actions`), pronto para revisão e **não publicado** |
| Piloto interno | **READY** (`piloto-interno-sintetico.md`): item → prova; CI da `main` 9.525 testes e 45 harnesses; Voa 38/38 no `48a38a94`; disparo manual do workflow sintético acrescentado |
| P15.8 / P15.9 | procedimento exato (`ativacao-piloto-p15-8.md`) e método de 7 dias (`monitoramento-p15-9.md`) com o monitor `scripts/ops/tiss-pilot-monitor.ts` (só leitura; saída 0 na Production às 10:24 e às 10:43). Seguem **PARTIAL** |
| 0175 (AbacatePay) | handoff no PR #76 (10:19:48Z): baseline real, descrição desatualizada, backup próprio, promoção a partir de commit que contenha o `48a38a94` |
| Contagem | **108/117**, sem mudança: nenhum critério original foi alterado nem fechado por publicação técnica |

### Checkpoint de 01/12/2026 — release técnico do TISS em Production (GO mestre executivo)

| Item | Estado |
| --- | --- |
| Autorização | GO técnico do fundador (decisão de 30/11): B2 para 0169–0174 e promoção manual. Sem ativação operacional, S5, contato externo ou migration além da 0174 |
| Banco | Marco Civil ok (cron de 01/12 05:00:24 UTC, 0 removidos, lote de 10/08 inteiro); pré-voo limpo; `db:migrate:prod` (`main` `48a38a94`, GO `release-tiss-2026-12-01`, backup B2 de 30/11 ~09:13 UTC confirmado pelo fundador, sem dump local) em **10,7 s**, 0 esperas por lock; **ledger 169 → 175**; pós-voo **17/17** (verificador único nas duas trilhas, RLS sem regressão, contagens financeiras iguais) |
| Vercel | `app.qoro.dev`: `dpl_2x5E9jGY` (`613fa7e6`) → **`dpl_HQbJ9nA3` (`48a38a94`)** às 09:51:23Z, promoção manual; reversão de código disponível (`613fa7e6` convive com 0174) |
| Operação | smoke não destrutivo: login/cadastro 200, rotas privadas exigem sessão, health raso e profundo ok (com `audit_trails`), Auth Hook ok; `SIGNUP_ENABLED=false`, novos checkouts desligados; TISS sem dado nem módulo; S5 sem GO; nenhuma guia nem envio |
| Contagem | **108/117**, sem mudança: P15.8 exige também a ativação por flag numa clínica piloto (não autorizada) e P15.9, 7 dias de monitoramento depois dela. B5 e B6 continuam pendentes |

### Checkpoint de 30/11/2026, noite — GO mestre de conclusão: S6-A, S9 conferida, data da resposta ao recurso, release 0169–0174

| Item | Estado |
| --- | --- |
| Lido (só leitura) | `main` `c6eb918d` (#72 integrado; CI 883/883, ramos 61%, E2E 48/48). Production: PG 17.6, ledger 169, 0 perfis TISS, 0 recursos, 0 guias, nenhuma linha de módulo, `convenios.available` ausente. DEV: ledger 173, 29 perfis TISS, 0 conselhos repetidos, 9 recursos respondidos sem data futura nem anterior ao envio. Senhas do Auth: bcrypt `$2a$` custo 10 em 77 contas (DEV) e 20 (Production) |
| S6 | **variante S6-A** por diretriz empresarial do fundador (prompt de 30/11, noite). Migration **0173**: índice único do conselho normalizado por clínica (conta inativos; aborta sem corrigir nada se houver repetido) e `user_identity_documents` (CPF cifrado por clínica, HMAC por clínica, só o `service_role`). Tela da clínica, `/admin/documento` para o suporte, portão de Convênios com o perfil TISS ligado, e degradação sem a 0173. 15 unitários e harness de 9 provas. Conformidade com a ANS **não declarada** (pergunta 4) — `docs/convenios/s6a-documento-usuario.md` |
| S9 | conferidas contra o texto integral: **E1 APROVADA**, **E4 APROVADA** (achado: o "Mostrar senha" do login e da redefinição feria a 2ª frase do requisito 43; sai com o perfil TISS ligado, decidido no servidor), **E5 CONDICIONAL** (bcrypt custo 10 conferido; consulta enviada antes da 2ª clínica; suspensão se a ANS exigir saída de 256 bits ou se aparecer conta fora do padrão) — pacote §2.4 |
| ANS | **4 preparadas / 0 enviadas / 0 respondidas**; correspondência dos itens com as perguntas 1, 4 e 5 e a nova (41); seção "Protocolo do envio" em `consulta-regulatoria-s9.md` |
| Data da resposta ao recurso de glosa | **corrigida:** o app confere no calendário da clínica antes de gravar (`answerAppealInTx`), e a **0174** é a segunda camada (gatilho com `hi_clinic_today`, em qualquer caminho, só para data nova ou alterada; nada é corrigido sozinho). A tela limita a data entre o envio e hoje. Harness de glosas: prova 17 (viradas de dia, mês e ano em SP e Fortaleza; amanhã recusado pelo app, pela função e pelo dono do banco; anterior ao envio recusado; valores intactos depois das recusas; ontem e hoje aceitos com reversão parcial, total e negativa; resposta antiga não corrigida nem bloqueada) |
| Release | cadeia **0169–0174** (`--expect-to 0174_hi_gloss_appeal_answer_date`); manifesto, journal e ensaio de lock (ledger 175) atualizados; **DEV em 0174** (30/11 21:43Z, 7,3 s, sem espera por lock, pós-voo com recusas); backup **decisão B** (pacote §7); etapas A–D (pacote §8). Nada aplicado na Production |
| CI | PR #75, head `8e88eeed`, run 46517105050: **886/886 arquivos, 9.519 testes**, ramos 60,93% (piso 58%, inalterado), Typecheck, Lint, gates, isolamento, build e **E2E 48/48**; Snyk e Semgrep verdes. As rodadas anteriores acharam e corrigiram: tipo com `exactOptionalPropertyTypes`, lista estreita do `dbAdmin` no lint e o gate das leituras privilegiadas (§6 da auditoria) |
| Contagem | **108/117** (+P12.8: decisões S1–S9 tomadas, cada obrigatório atendido ou com exceção decidida, testes por requisito; vale com o merge deste PR com CI verde). Não é declaração de conformidade com a ANS. Restam P12.3 e P12.13 (jurídico), P2.5, P9.4, P13.6, P15.3 e P15.4 (operadora) e P15.8/P15.9 (release real) |

### Checkpoint de 30/11/2026, tarde — GO mestre de conclusão técnica: segredo rotacionado, firewall corrigido, lock da 0171 limitado

| Item | Estado |
| --- | --- |
| Lido (só leitura) | `main` `3312223a` → `d475a3cd` (#73 comercial integrado: a fixture do `plan-selection-form` tinha prazo fixo de 30/11 12:00Z, sem mudança de produto); `app.qoro.dev` inalterado em `dc094dcf`; Production PG 17.6, ledger 169 (0168); DEV 173 (0172) |
| Segredo de bypass dos Previews | **rotacionado** às 13:58Z: chave nova pela API oficial; variável dos deploys, variável homônima (sensível) e secret `PREVIEW_E2E_BYPASS` do GitHub atualizados; a antiga revogada e conferida (302) nos Previews do TISS e do comercial. Nunca esteve em commit. "Trusted Sources" (OIDC) avaliado: não cobre webhooks nem execuções locais |
| Firewall `rate-limit-login` | **corrigido** às 14:20Z (versão 6): conta só POST em `/login` e `/login/mfa`, com o mesmo limite (20/min por IP, deny). Antes: o 21º GET da tela já levava 403. Depois: GETs 30/30 (Preview) e 25/25 (Production) com 200; o 21º POST ainda leva 403; 5 logins reais seguidos com a barra da Vercel ligada, sem 403; a 6ª tentativa foi recusada pelo limitador do Qoro (5 por e-mail em 15 min). `login/error.tsx` com mensagem própria |
| Lock da 0171 | `db:migrate:prod` sem a CLI do drizzle-kit: o migrador do Drizzle numa conexão única com `lock_timeout` 3 s, `statement_timeout` 60 s, `idle_in_transaction` 30 s e `transaction_timeout` 120 s, conferidos e desfeitos com RESET; sem retry; 6543 recusado. Valores medidos (DEV 6,6 s + 7,5 s; Production com 112 gravações da trilha em 14 dias). Ensaio de 7 provas no cluster descartável, no CI. Pacote §0.1-b e §0.1-c |
| Trava das specs de Production | 28 testes da trava, mais a prova 7 no banco com as barreiras (10 formas recusadas no cliente; o banco recusa TRUNCATE também em modo réplica). **Destino de banco dos E2E:** `playwright.config` recusa `DATABASE_URL`/`DATABASE_URL_DEV` apontando para a Production e `DATABASE_URL_PROD` que não seja ela, pelo ref do projeto. As 22 specs **não foram executadas** |
| Datas no futuro (resíduo de fuso) | os 4 guardas UTC do banco tratam datas administrativas (apresentação do recurso, recebimento, pedido e recibo de cancelamento). A regra é o calendário da clínica: o app passa a recusar antes de gravar (`isAfterClinicToday`), sem migration. O efeito antigo nunca era permissivo em prazo (adiantar a apresentação só piora o prazo). Testado com instantes fixos (22h30 de 30/11 e virada de ano) e em Kiritimati e Pago Pago sob RLS |
| CI | `0ebd9934` (sobre a `main` `d475a3cd`): **881/881 arquivos, ramos 61,00%**; Typecheck, Lint e gates verdes; faltava o teste gerado do harness novo (gate `db-coverage`), incluído no commit seguinte. O head final só é integrado com CI completo verde (registrado no PR #72) |
| Decisões | S6 com o achado do requisito 41 ("dois usuários no sistema" × um login por clínica, ADR-032) e variantes S6-A/S6-B; as **três** exceções da S9 (E1, E4, E5) com análise e texto próprios; pergunta nova (unicidade multiclínica) no formulário da ANS. Tudo **recomendado, nada aprovado** |
| Contagem | **107/117**, sem mudança. P12.8 continua dependendo da sua aprovação (S6 e exceções) e da implementação da S6 depois da variante escolhida |

### Checkpoint de 30/11/2026, manhã — GO mestre de encerramento da engenharia: resíduos fechados no PR #72, release preparado

| Item | Estado |
| --- | --- |
| Lido (só leitura) | `main` `f41a4b10`; `app.qoro.dev` `dpl_A26WSLDX…` (`dc094dcf`, comercial); ledger da Production 169 (0168); DEV 173 (0172); `authenticated` com SELECT em `clinics` e `profiles` nos dois bancos |
| 22 specs `production-*` | não apagam mais `audit_events` (DELETE → SELECT; a trilha fica fora do zero de resíduo); trava `guardProtectedTrails` no cliente postgres (DML e DDL na trilha, modo réplica, DELETE de `clinics` e INSERT forjado recusados antes do banco); `clinic-profile-a` sem modo réplica; varredura do repositório no vitest, com contraprova. **Não executadas:** só rodam na Production, com contas da clínica A ausentes aqui |
| S2 entre abas (R4) | líder espera as outras salvarem e só então encerra; as seguidoras vão ao login com o motivo sem chamar a action. 15/15 unitários (6 novos falham no guarda antigo); **R4 1/1** no Preview dedicado |
| 4º login seguido | **causa encontrada:** a regra `rate-limit-login` do firewall da Vercel (20/min por IP em `/login*`, desde 16/11) devolve o 403 genérico; a barra da Vercel no Preview triplica as requisições a `/login*` por login. Teste: `x-vercel-skip-toolbar`. Production: proposta de ajuste da regra (só POST de credencial) para o fundador; limite não alterado |
| Vigência no fuso da clínica | `clinicTodaySql` em 5 consultas que usavam a data UTC e 3 com fuso fixo; varredura no vitest; harness descartável (virada de dia, mês e ano, horário de verão de 2019, RLS, consultas reais em Kiritimati e Pago Pago). O CI achou e o #72 fechou a lacuna do cluster (SELECT em `clinics`/`profiles`). Resíduo baixo: 4 guardas "data no futuro" em funções do banco (permissivas em até 1 dia; exigem migration) |
| UI integrada | varredura 4/4 no Preview: 32 visitas da gestora (11 listas + 5 detalhes, desktop e celular) sem erro, sem rolagem lateral e sem violação crítica no axe; recepção com "Sem acesso" em lotes, relatórios e repasses; trial bloqueado; outra clínica sem acesso aos detalhes. Achado sério corrigido: botão "Menu" do celular (painel e console) com nome sem o texto visível (WCAG 2.5.3) |
| CI | `ba5b626c`: **879/879 arquivos, 9.478 testes, ramos 60,99%**, Snyk e Semgrep verdes. `760630a2` sobre a `main` `3312223a`: sintéticas verdes; 878/879, com a única falha no teste comercial `plan-selection-form`, que falha igual na `main` depois do #71 (avisado no #71) |
| Pacotes | `pacote-decisoes-externas-20261130.md` (S6 com texto de aprovação, as 3 perguntas à ANS com canal e texto prontos, exceções da S9, B6 para o jurídico com tabela gerada do catálogo e rascunho ao titular, B5 começando pelo portal, GO do release, ações de painel); `liberacao-p15-8-p15-9.md` §0 (0169–0172 com hashes, locks, pré-voo, pós-voo, reversão, GO/NO-GO) |
| Contagem | **107/117**, sem mudança: P12.8 depende da aprovação da S6 e das exceções da S9; P12.3 e P12.13, do jurídico; P2.5, P9.4, P13.6, P15.3 e P15.4, de clínica e operadora; P15.8 e P15.9, do release real |

### Checkpoint de 30/11/2026, madrugada — GO mestre de conclusão final: 0171 + 0172 (#59) no DEV, regressão E2E no código integrado

| Item | Estado |
| --- | --- |
| HEADs | `main` `dc094dcf`; #55 ``4f54a930` + documentos` (CI 877/877 arquivos, 9.440 testes, ramos **60,92%** sob Vitest 4 com piso 58; Snyk e Semgrep verdes); #59 `c6e91bf1` integrado por merge (`d8705d02`) |
| **Production (lido agora, só leitura)** | `app.qoro.dev` está no `dpl_A26WSLDX…`, o build Git da `main` `dc094dcf`. O alias foi atualizado em 29/11 às 21:33Z por promoção manual (`autoAssignCustomDomains` continua `false`); **não foi o #55**. O ledger tem 169 linhas, com a última na **0168**: a janela comercial 0160–0168 foi aplicada. Nenhuma variável `TISS_*` e nenhum `AUDIT_ANCHOR_SEAL_PRODUCTION_GO` na Production |
| **0171 (limpezas)** | inventário completo em `coordenacao-migrations.md` (29/11, noite): 11 rotinas que rodam contra o DEV deixaram de apagar `audit_events` e tiraram a trilha do resíduo; `seed-c9-test` recusa o wipe com a barreira; `tenant-isolation` e `audit-anchor-db` não eram afetados (schema próprio); 22 specs só de Production ficam como pré-condição do release da 0171 na Production |
| **#59 / 0172** | merge da branch; candidata 0165 promovida como 0172 com os mesmos bytes; harness do #59 10/10 sobre o arquivo promovido; `PLATFORM_AUDIT_BARRIER` no verificador único (`/api/health?deep=1`); nenhuma rotina apaga `super_admin_actions` |
| **DEV** | 0171 + 0172 aplicadas em 30/11 02:19 UTC, depois do CI verde no `62fc7161`: pré-voo 6/6, backup proporcional 5/5, ensaio a seco, 171 → 173 em 7,5 s sem espera por lock, **pós-voo 20/20** (`evidence/local-2026-11-29/dev-0171-0172/`) |
| **Production protegida no merge** | `db:migrate:prod` exige `--expect-to` (nada além do alvo) e, da 0169 em diante, `TISS_PRODUCTION_DDL_GO=release-tiss-<hoje UTC>` (achado alto da revisão, corrigido; testes 6/6) |
| **S5** | segunda cópia **entregue** pelo provedor (Resend `delivered`; conteúdo conferido, sem dado pessoal); ancoragem prova a barreira recusando o dono e acusa a adulteração depois de desligar os gatilhos por DDL (8/8) |
| **Defeito achado pela regressão** | "Convênios de hoje" na agenda e `/convenios/atendimentos` cortavam o dia à meia-noite UTC: das 21h às 24h em Brasília os atendimentos de hoje sumiam. Corrigido para o fuso da clínica (`62fc7161`). Resíduo baixo registrado: `current_date` (UTC) na vigência de contrato e tabela, em 5 consultas |
| **Regressão E2E no código integrado** (Preview `62fc7161`, mesmo código do head) | jornada R44 completa **26/26** (configurar do zero → guia → lote → XML/XSD → protocolo → glosa → recurso → pagamento → estorno → demonstrativo → repasse → coparticipação → ficha → histórico); SP/SADT **10/10**; matriz I.2 por papel **13/13**; autorizações **4/5** (o 5º, celular com axe, caiu no limite de login); consultório da P8.4 **5/5**; relatórios **5/5**; P1.13 **4/4** (admin com TOTP; as duas trilhas registram com a 0172); P7.5 não repetida. Preview dedicado com o perfil TISS (`dpl_GRE8…`, `637b1ce8`): S2: inatividade **3/3** e rascunho R1–R4, com o pendente salvo, R5/R6 ok. Correções de teste (não de produto): dia que vira o mês na R44 (P4.3), botão "Confirmar" da MFA integrada, relatório numa clínica reaproveitada. **Segundo defeito de produto, também da regressão:** o guarda da S2 contava a rolagem do layout e o ponteiro parado como atividade, e o aviso não saía com o autosave caído (R2); corrigido no `bfc442fa` com teste |
| Contagem | **107/117** (+P12.9, +P12.10, +P14.3, +P14.5, +P15.2, +P15.5). Restam 10: P12.8 (decisão S6 + ANS), P12.3 e P12.13 (revisão jurídica), B5 (P2.5, P9.4, P13.6, P15.3, P15.4) e a liberação (P15.8/P15.9) |

### Checkpoint de 29/11/2026, noite — #55 sobre a `main` (#68), 0168–0170 no journal, 0169–0170 aplicadas no DEV, E2E S3/S4 e P4.7

| Item | Estado |
| --- | --- |
| Base comercial | **#68 mergeado** pelo dono (`409b02e0`, + #69 `dc094dcf`), com `autoAssignCustomDomains=false` (autorização expressa ao dono); build da `main` em estágio, `app.qoro.dev` no `dpl_EEWp…` (`079754d8`) |
| Integração do #55 | **merge** da `main` no #55 (`0aee73bf`, sem force push), com as resoluções revisadas da composição #65; 0159 pelo integrador; lockfile e journal idênticos aos da composição; **CI, sintéticas e legado verdes** no merge |
| Migrations | 0168 (Pix, frente comercial) integrada por `scripts/integrate-pix-0168.ts` conferindo o `pix-release-manifest.json` do dono; **0169 (P4.7-b) e 0170 (S4) promovidas** com os bytes do manifesto; **0171 continua candidata** (quebraria limpezas de outras frentes no DEV: lista em `coordenacao-migrations.md`); gate anti-DROP reconhece `REVOKE … TRUNCATE` em `DO`/`EXECUTE` e o evento `BEFORE TRUNCATE` (testes) |
| CI do código final | **verde no `0f147671`**: CI, provas sintéticas (P4.7-b 9/9, S4 7/7, S5 11/11, ordem final 6/6, ensaio da 0167) e legado (B6 13/13, P15.6 13/13). Correções do caminho: ensaio da 0167 cortado por idx; inventário regenerado |
| **DEV** | **0169 e 0170 aplicadas** (20:39 UTC) com os gates do procedimento da 0167: provas e CI no commit, pré-voo 6/6 só leitura, backup proporcional (estrutura + ledger), aplicador guardado (169 → 171 em 6,6 s, transação única, `lock_timeout` 2 s, nenhuma sessão esperando lock), **pós-voo 7/7** (hashes, objetos, RLS, grants, 0171 ausente). Evidência: `evidence/local-2026-11-29/dev-0169-0170/` |
| **S3 / S4** | **E2E 5/5** no Preview dedicado (`dpl_4RoRvqeY…`, `b96a072a`, perfil TISS só no deployment): regra TISS no alcance, troca e revogação da sessão antiga, reuso das 10 últimas recusado, vencimento aos 90 dias, fora do alcance só a regra base; histórico gravado no DEV pelo fluxo real (2 linhas na conta que trocou, jsonb, sem texto de senha). **S3: PASS. S4: PASS** |
| **P4.7** | **PASS.** E2E pela tela `/agenda/importar` no Preview do `0f147671` (`e2e/convenios-p47-historico-preview.spec.ts`), **3/3**: P47-1 convênio histórico só como referência (0 guia, pendência, cobertura ou lançamento), P47-2 o mesmo pedido reenviado devolve o MESMO lote (nada duplicado), P47-3 outra clínica usando os ids e o registro ANS da A é recusada e nada é gravado em nenhuma das duas. Séries com cobertura e consumo da autorização já provados (18/11). Harness da 0169 9/9 (trial e módulo desligado recusados) |
| **P12.12** | **PASS.** R42 no shell integrado (`layout.tsx` da main + o aviso do #55): E2E **2/2** no Preview dedicado `dpl_C2gPdcwF…` (perfil só no deployment): último acesso e a tentativa sem sucesso depois dele aparecem; fora do alcance, nenhum aviso. R69 (≤ 5 sem Upstash, recuperação com limite próprio) PASS técnico desde 26/11; R43 decidido tecnicamente (`consulta-regulatoria-s9.md`). Perfil desligado por padrão para clínicas reais |
| Ainda PARTIAL | P12.9 (S1–S4 provados tecnicamente com E2E; "ligado" depende da P12.8 e de aprovação), P12.10 (0171 + #59), P14.3, P14.5, P15.2, P15.5 |
| Contagem | **101/117** (+P4.7, +P12.12) |

### Checkpoint de 29/11/2026, tarde — GO mestre "conclusão total": P12.6 e P15.6 concluídas, Gemini real, B6 executável, S5 no DEV

| Item | Estado |
| --- | --- |
| HEADs | #55 `9f9f4e46` (último código, CI completa verde) + o commit de docs deste checkpoint; #68 `54838088` (só docs desde `1d627ad4`, checks verdes); #59 `c6e91bf1`; `main` `5620a098`; Production `079754d8` (`dpl_EEWp…`) |
| **P12.6** | **PASS.** O fundador confirmou o e-mail do alerta "Convênios — falha da manutenção TISS"; workflow `6424502` reconferido (ativo, disparo 15:04:13Z, e-mail ao usuário `4724393`); o token temporário saiu do `.env.local`. A revogação e o issue de teste `7873329968` ficam com o fundador: a Sentry só revoga pela sessão do painel e o token mínimo não resolve issue (403, sem contorno) |
| **P15.6** | **PASS.** Seção 7 do roteiro marcada **APROVADO** em 29/11/2026 por manifestação expressa do fundador nesta conversa (sem assinatura manuscrita nem digital); escopo F2, F3, F4, F6, F7–F9 e F10, com as ressalvas (base do repasse por contrato; operacional ≠ contabilidade formal); 13/13 e R$ 0,00 no `640a353f` (run 46280255996); caminhos do dinheiro sem mudança de valor desde `022063b0` |
| **P11 Gemini real** | **PASS (8/8 na rodada 3)**. Chave de teste separada confirmada (GCP `7b287e26`, criada 29/11 16:24Z, restrita à Generative Language API; a da aplicação é a `7fd057d7`; a `GEMINI_API_KEY` da Production na Vercel não muda há 151 dias), segredo `GEMINI_API_KEY_P11_TEST` gravado por stdin. Modelo `gemini-3.6-flash` (`3.6-flash-07-2026`, US$ 0,75/3,75 por 1M até 31/12/2026; o harness conta o dobro). Rodada 1 (run 46289293852, `4577c212`): 7/8. A J4 caiu por defeito do HARNESS: depois da passagem para humano, a IA fica calada. Rodada 2 (46291930407, `f0d63250`): 7/8, com J4 PASS e a fala seguinte provando o silêncio. A J8 caiu porque o harness aplicava "informa valor" ao preço do PARTICULAR, fora de conversa de convênio, mais estrito que a guarda aprovada. **Rodada 3 (46293475046, `9f9f4e46`): amostra 2/2 e bateria 8/8**, 0 guias, 0 cobranças, 0 envios externos recusados. Ferramentas reais chamadas: `prepare_appointment`, `list_insurance_options`, `request_human_handoff` e `provide_clinic_info`. Custo pela tabela cheia: US$ 0,2651 + 0,2942 + 0,2741 = **US$ 0,8334** (≈ US$ 0,42 no preço vigente). Evidência em `evidence/local-2026-11-29/p11-gemini-real/` |
| B6 | decisões 7 e 8 registradas (§22.1 do dossiê). **Defeito evitado:** a FK da autorização é `ON DELETE CASCADE`; agora autorização, cobertura ou SP/SADT ENCERRADAS bloqueiam. Execução do operador (`card-minimization-execute.ts`): lista nomeada, lote ≤ 50, portão antes de ler, `FOR UPDATE`, reavaliação, auditoria sem número, idempotente; na Production só com `janela-AAAA-MM-DD` do dia. Harness de retenção 8 → **13 provas** (execução, protegidas, idempotência e isolamento, concorrência com autorização simultânea, travas). Nenhuma exclusão no DEV nem na Production. **TECHNICAL: PASS quando o CI passar; LEGAL REVIEW: PENDING** |
| S5 | `audit-seals` do DEV: `scripts/ops/audit-seal-dev-proof.ts` **21/21** (bucket privado, RLS e 0 políticas, anônimo não lê/lista/grava, selo real DigiCert + Sectigo do dia 28/11 guardado, lido e reconferido, adulteração detectada, falhas de envio e de bucket, recuperação, concorrência, 2ª cópia aceita pelo Resend). Falta a confirmação de chegada do e-mail. **S5 DEV INTEGRATION: PASS; PRODUCTION ENABLED: NO** (GO de release não configurado) |
| B5 | piloto opt-in preparado (§5.1 do pacote: ficha de 10 itens e estratégia portal → webservice → aceite). Técnico **PASS**; real **BLOCKED** |
| **#68** | **NOT MERGED.** Checks verdes, `CLEAN`, sem review exigida (a `main` não tem branch protection). O projeto Vercel é ligado ao Git (produção = `main`, domínio atribuído automaticamente): o merge publicaria a `main` na Production. O controle oficial (desligar "Auto-assign Custom Production Domains", deploy *staged*; os crons ficam no deployment que serve o domínio) foi **negado pela política de permissões desta sessão**. O dono do #68 registrou o mesmo bloqueio em `54838088`. Precisa do fundador: desligar o toggle no painel (Settings › Environments › Production › Branch Tracking) ou liberar a ação |
| Dependentes do #68 | 0169–0171 no DEV, P4.7, S3, S4, P14.3, P15.2, P15.5, rebase do #55: **não executados** |
| CI final | **PASS no `9f9f4e46`**: CI 46293478929 (767/767 arquivos, ramos 82,58%, piso 74%), sintéticas 46293474736, Gemini real 46293475046, Semgrep e Snyk `joaomarcosrodduarte`; legado com a **B6 13/13** e a P15.6 13/13 no `f0d63250` (46291930428), sem mudança depois nos caminhos dele. O `f0d63250` caiu só no inventário de segurança (linhas de `process.env` dos scripts novos), regenerado no `9f9f4e46` |
| Contagem | **99/117** (+P12.6, +P15.6) |

### Checkpoint de 29/11/2026 — A1 com fidelidade clínica, P12.6 disparada, B6 técnica, trava de release da S5

| Item | Estado |
| --- | --- |
| Configurações do fundador (conferidas sem imprimir valor) | Sentry: Personal Token válido (`alerts:read/write`, `org:read`, `project:read`), org `qoro-1v`, projeto `qoro`; `SENTRY_TEST_DSN` não é DSN (usado o `SENTRY_DSN` do projeto). S5: bucket `audit-seals` privado, RLS, nenhuma política, 0 objetos; `AUDIT_ANCHOR_SEAL_ENABLED` e `AUDIT_SEAL_COPY_TO` só em Production, valor protegido. **Gemini: `GEMINI_API_KEY_P11_TEST` é a MESMA chave do `GEMINI_API_KEY` e a única chave Gemini da conta (`7fd057d7`, projeto `qoro-510304`, 01/10/2026)**: não é chave de teste separada; não usada |
| A1 (prioridade clínica) | `tissText` (trocava `&<>` por `e()`) **removida**: o texto clínico vai íntegro. Hash pela regra **literal** do Componente Organizacional 202609, item 148 (e Radar TISS 2011: "seqüências de escape"); `>` cru, só `&`/`<` como entidade; fora do latin1 = erro com o campo. Convenção `decoded` só explícita por operadora (`hashConvention`, B5 pergunta 19); arquivo recebido conferido pelas duas leituras. Provas: 8 textos clínicos de regressão, SOAP com XSD do webservice, libxml2 38/38 + 14/14, .NET 38/38, Voa 38/38 XSD e 36/36 hash (+1 divergência de convenção registrada), **Salutem 52/52**; sondas: 3 arquivos do gerador aceitos (XSD e hash) e 3 controles decodificados recusados no hash pelo Salutem. **A1 CLINICAL DATA FIDELITY: PASS** |
| P12.6 | workflow Sentry `6424502` criado pela API nova (a de regras por projeto responde 404), evento sintético `902b9b8e…`, **disparo 15:04:13Z**; falta a confirmação do e-mail pelo destinatário. **PARCIAL** |
| P11 Gemini real | **BLOCKED**: sem chave de teste separada (acima). Gasto: US$ 0 |
| P15.6 | regras de produto do fundador registradas (seção 11 do roteiro): F2, F3, F4, F6 (repasse sobre o recebido como padrão; `on_approval`/`on_completion` por clínica para contratos com outra base, já implementado e provado), F7–F9, F10; financeiro operacional × contabilidade formal. Recomendação técnica **APROVAR**; aceite formal **PENDENTE** (seção 7) |
| B6 | política por classe documental (prazo aplicável = maior entre catálogo, clínica e contrato; bloqueios; dry-run; trava) e minimização da carteirinha (elegibilidade, dry-run sob RLS, portão de execução desligado); 20 testes unitários + harness 8 provas (CI). Nenhuma exclusão. Revisão jurídica **PENDENTE** |
| S5 | trava de release: na Production a flag sozinha não liga (`AUDIT_ANCHOR_SEAL_PRODUCTION_GO`); leitura tolerante das variáveis; testes de concorrência e de armazenamento fora do ar. **PARCIAL** (operação no ambiente exigido depois do release, #59, 0171) |
| B5 | pacote finalizado: pergunta 19 (convenção e codificação do hash), canal portal × webservice, suporte, checklist documental. Técnico **PASS**; real **BLOCKED** |
| Integração | #68 `1d627ad4` saiu de draft (CI verde), **não mergeado**: migrations no DEV e E2E de P4.7/S3/S4 seguem esperando; #59 `c6e91bf1` sem mudança |
| CI final | **PASS no `640a353f`**: CI 46280261203 (766/766, ramos 82,56%), provas 46280256066, legado 46280255996 (B6 8/8), Semgrep e Snyk `joaomarcosrodduarte`; Voa no `c8096feb`. O `c8096feb` caiu só no dry-run novo da B6 (parâmetros sem tipo em `ARRAY[...]`, 42P18), corrigido no `640a353f` |
| Plano mestre | **97/117** (nenhuma tarefa fechou inteira: P12.6 espera o e-mail; P12.3/P12.13 esperam a revisão jurídica; P11 a chave de teste; o resto, o #68) |

### Checkpoint de 28/11/2026, fim da tarde — validação sem clínica, selo diário da S5, P11 pronta para o Gemini real

| Item | Estado |
| --- | --- |
| Versão ANS | página de **setembro/2026** continua a vigente (lida em 28/11). Os 7 XSD do 04.03.00 do pacote baixado são **idênticos byte a byte** aos do repositório; Organizacional, Conteúdo e Estrutura e Comunicação com os mesmos SHA-256 registrados. O 01.06.00 é o Monitoramento (operadora → ANS) e não se aplica ao prestador |
| Validação sem clínica | matriz em `docs/convenios/validacao-tecnica-sem-clinica.md`. **XSD oficial:** libxml2, .NET e Voa sem divergência no corpus c1 (38) + c2 (14). **Validador web independente:** Salutem (XSD 4.03.00 oficial) concorda **52/52**; o OAZEZ aceita XML truncado, namespace e hash errados (inutilizável); o validadortiss.com.br é o programa Windows vetado na B7 |
| Achado A1 (corrigido, `7df7aa9c`) | o Salutem calcula o hash sobre o texto cru (`&amp;`), o Qoro e o Voa sobre o valor decodificado. `tissText` tira `&`, `<` e `>` do texto das folhas (preserva o tamanho); o arquivo nunca tem entidade e as duas leituras dão o mesmo hash. Suíte TISS 525/525; corpus regenerado e conferido nos três motores |
| B5 | **pacote técnico: PASS** (16 itens com prova executável: stub de operadora, autorização, envio, recebimento, glosa, recurso, rejeição, tempo esgotado, retransmissão, idempotência, protocolo, divergência). **Homologação real: BLOCKED** (só uma operadora prova os 7 itens da seção 4 da matriz) |
| **S5 / P12.10** | decisão do fundador: RFC 3161, **diário**, server-side. Feito: verificador RFC 3161 em **JS puro** (`audit-anchor-tsp.ts`, sem openssl), validado com tokens reais da DigiCert e da Sectigo; cron da Vercel `audit-anchor-seal` (03:30 UTC, desligado por padrão) que refaz os últimos 7 dias selados (divergência = alerta), encadeia os novos, sela, confere, guarda no bucket privado `audit-seals` e manda a 2ª cópia por e-mail (`AUDIT_SEAL_COPY_TO`). Testes 9/9, 6/6 e 4/4 (`de67ec0c`). Segue **PARCIAL**: operação só depois do release (bucket, variáveis, endereço da cópia), #59 e 0171 no DEV |
| P11 com o Gemini real | **autorizado (seção 24) e pronto, NOT RUN**: harness `agent-insurance-gemini-real-db.ts` + workflow manual `convenios-gemini-real.yml` (8 jornadas, teto de custo, tokens e custo por turno). A chave existente é a da Production (vetada em pipeline público) e a criação de uma chave de teste foi recusada pela política de permissões desta sessão. Falta o fundador gravar o segredo `GEMINI_API_KEY_P11_TEST` |
| Snyk | CLI pela org `joaomarcos-techia`: #55 sozinho com 15 IDs, todos do `next@15.5.28` e de transitivas do `@sentry/nextjs` da main antiga; **composição: 0 em 459 dependências**. Snyk Code: nenhum achado explorável nos arquivos do TISS. Checks integrados: o da org `joaomarcos-techia` segue sem cota; o da org **`joaomarcosrodduarte`** **PASSOU** no `5417e3ea` e no `b73bdd87` (teste de dependências do PR) |
| P15.6 | revisão técnica delegada concluída: **APROVAR** (seção 10 do roteiro). Aceite formal **pendente com o fundador** (critério pessoal) |
| CI | #55 `5417e3ea`: CI 46178435834 PASS (761/761, ramos 82,54%), provas 46178430816 e legado 46178430775 PASS, Voa 46178430875 PASS |
| Contagem | **97/117**. Nenhuma tarefa nova fechou: as abertas dependem do comercial, do DEV, do release ou de terceiros |

### Checkpoint de 28/11/2026, manhã — GO mestre executivo: P11 endurecida, S5 com selo verificável

| Item | Estado |
| --- | --- |
| CI do commit de documentação `22eb2fa2` | **PASS** (CI 46122560373, ADR advisory). As provas sintéticas não rodam num commit só de documentação, como o filtro manda |
| Base comercial | #68 continua em `839e67ba`, draft. A composição verde foi feita sobre ele (Next 16.4.6, React 19.2.6, Vitest 4, `LOGIN_ATTEMPTS_DAYS = 186`, nenhuma mudança de Auth ou financeira desde `9823f026`). O check do Snyk falha no #68 e é da frente comercial. A main segue em `5620a098` |
| **P11 (endurecimento)** | o convênio só vale se o PACIENTE escreveu a operadora, no turno ou nas últimas falas dele (`recentPatientTexts`). Operadora só do modelo, ou "particular" dito depois, faz o agente perguntar "convênio ou particular?" sem preparar nada. Plano só do modelo não vale. O inverso também pergunta: se o paciente citou o convênio e o modelo preparou particular, sai a pergunta, sem resumo nem sinal, e com o módulo ligado o resumo diz "como particular". O nome mais longo vence o contido nele. A origem da escolha (`insuranceSource`) é obrigatória no convênio. Unitários do agente: 934/934. Conversa: **8/8** no runner. P11.1 e P11.2 seguem **PASS** |
| P11 com o Gemini real | **NOT RUN**: gasta tokens pagos, que não estão autorizados. Não faz parte do critério da P11.2 |
| **S5 / P12.10** | selo das âncoras por **carimbo de tempo RFC 3161** de TSA de terceiro (`audit-anchor-seal.ts`, `audit-anchor-tsa.ts`, CLI `seal` e `verify-seal`), verificável sem o banco e sem confiar no lugar de guarda. Interoperação real com DigiCert e Sectigo, gratuitas e sem conta. Provas: selo **8/8** (TSAs locais), cadeia **8/8** (inclui a partição apagada) e unitários 13/13. Desenho com destino, frequência, acesso, retenção, detecção e resposta em `s5-contrato-trilha-59.md`. Segue **PARCIAL** por três coisas: merge do #59, 0171 no DEV e a decisão de quem guarda a 2ª cópia e onde roda o selo diário |
| #59 e #28 | comentários de coordenação postados. Nenhuma mudança é pedida nas branches deles |
| P12.6 | `scripts/ops/sentry-convenios-alert.ts`, para a organização `qoro-1v` e o projeto `qoro`. Cria a regra, envia o evento sintético e confere o disparo. Espera só o token restrito |
| P15.6 | a ficha da seção 7 continua válida: nenhum arquivo do dinheiro mudou desde `022063b0` |
| Postgres no notebook | restrição de 15/11 mantida por decisão do fundador. As provas de banco desta rodada rodaram só no runner gratuito; o selo, que não usa banco, rodou local |
| CI final | #55 `7dce2759`: CI 46127059696 PASS (761/761, ramos 82,54%) e provas 46127054026 PASS. Composição `0704c14a`: CI 46127171353 PASS (869/869, **ramos 60,67%**) e provas 46127166401 PASS |
| Contagem | **97/117**. Nenhuma tarefa nova fechou; o resto depende do comercial, do DEV ou de terceiros |

### Checkpoint de 28/11/2026, noite — P11.1 e P11.2 concluídas, ancoragem S5, base comercial #68 `839e67ba`

| Item | Estado |
| --- | --- |
| Base comercial | #68 andou para `839e67ba` (3 commits: ensaio da migration Pix a partir do journal de Production em Postgres descartável, workflow `billing-pix-schema.yml` que só roda no PR #68, Snyk e docs; **sem migration nova** e sem troca de dependência). Composição #65 refeita: `feb821da`, só `acoes.md` (gerado) em conflito |
| **P11.1** | **Concluída.** Ligada às ferramentas reais no registro existente, no #55 (a branch do #28 não foi tocada; nenhum agente novo): `list_insurance_options`, `prepare_appointment` com operadora e plano resolvidos no servidor, reconferência no "SIM", cobertura como automação, guarda de saída, prompt v18. `agent-insurance-tools-db.ts` 10/10 |
| **P11.2** | **Concluída.** As cinco jornadas pela conversa, turno real até o banco, com o modelo roteirizado: `agent-insurance-conversation-db.ts` 6/6 no #55 e na composição. O handler real do pedido de sinal trata o convênio como inelegível e o particular como antes. Registrado fora do critério: a verificação com o Gemini real no Preview (custo de tokens) |
| S5 / P12.10 | ancoragem por hash encadeado das duas trilhas (`src/lib/db/audit-anchor.ts`, CLI só leitura `scripts/security/audit-anchor.ts`; 7/7 unitários e 7/7 no banco). Segue **PARCIAL**: merge do #59, 0171 no ambiente e decisão do destino dos resumos (`s5-contrato-trilha-59.md`) |
| Pré-requisitos da 0171 | os resets de Production e do DEV não apagam mais `audit_events` nem `login_attempts` (teste de guarda); o reset do DEV recusa quando a barreira está instalada |
| S3 / S4 / P4.7 | E2E autenticado pronto (`e2e/convenios-s3-s4-senhas-preview.spec.ts`, 5 testes; fixture `setup-s34` com clínicas sintéticas novas); espera a 0169–0171 no DEV |
| S8 | matriz de conformidade em `consulta-regulatoria-s9.md`; 57/57 locais |
| P15.6 | validade reconfirmada: nenhum código financeiro mudou desde `022063b0`; aguarda a marcação do fundador |
| P15.8 / P15.9 | pacote de liberação `liberacao-p15-8-p15-9.md` (pré-condições, interruptores, piloto, monitoramento, reversão), **não executado** |
| Bancos (só leitura) | DEV 169 linhas; Production 160; nenhum objeto das candidatas presente (`evidence/local-2026-11-28/`) |
| CI | `e6f34c25` caiu em `arch:db-check` (a ferramenta da ancoragem fora da lista do driver) e na prova 7 da P11.1 (ordem do teste); corrigidos em `e45217c4`. SHA final e runs no PR #55 |
| Migrations DEV | sem aplicação: o #68 segue draft, sem merge |
| Contagem | **97/117** (+P11.1, +P11.2) |

### Checkpoint de 28/11/2026 — base comercial #68 `9823f026`, P11 do lado do Convênios, R43 decidido tecnicamente

| Item | Estado |
| --- | --- |
| Base comercial | #68 andou para `9823f026` (esbuild acima do advisory crítico do Snyk, teste do intervalo efetivo de retenção, sem migration nem troca de Next/React/Vitest). Composição #65 refeita: `916e8672`, **CI PASS** (46103155741), 860/860, **ramos 59,70%** (cobertura preservada); só `acoes.md` em conflito (gerado) |
| **P11 — lado do Convênios** | `agent-insurance.ts` (opções ativas, reconhecimento conservador da operadora, veredito antes de confirmar, resposta de dúvida de cobertura, **guarda de saída** contra afirmar cobertura/autorização/elegibilidade/valor/número da carteirinha), `procedureRequiresAuthorization` e exportação pela superfície pública. **16/16** unitários e **8/8** no banco descartável com as consultas reais (`agent-insurance-journeys-db.ts`, também no gate de cobertura). P11.1/P11.2 seguem BLOCKED só pela ligação às ferramentas do registro do agente (frente do #28) |
| R43 | parte técnica cumprida e testada; `autocomplete="off"` não adotado com fundamento (navegadores ignoram em login; WCAG 1.3.5 exige o token de propósito; NIST manda permitir gerenciadores). Só a leitura literal fica para a ANS |
| P12.6 | instruções do token restrito (`alerts:write`, `project:read`, `org:read`) e da regra; BLOCKED até o token ou a regra pela tela |
| P15.6 | resumo executivo e campo de aceite (seção 7); recomendação técnica: aprovar |
| Migrations DEV | continuam sem aplicação: o comercial (#68) ainda é draft, sem merge — a condição do fundador para o DEV |
| Contagem | **95/117** |

### Checkpoint de 27/11/2026, noite — gate de cobertura resolvido com medição real; base comercial = #68

| Item | Estado |
| --- | --- |
| **Cobertura de ramos (composição)** | **PASS: 59,70%** (21.815/36.536) contra o piso de 58%, no `d6913fa5` (CI 46013688647 inteira verde, ~9 min). Antes: 55,10% (20.132/36.536). **Mesmo denominador** (36.536 ramos, nenhum arquivo retirado), mesmo `coverage.include` (`src/**`), mesmo piso, mesma instrumentação (v8 do Vitest 4) |
| Como | os 41 harnesses de banco dos workflows de provas rodam **dentro do Vitest**, na mesma execução da suíte unitária (`vitest.coverage-db.config.ts` + testes gerados em `scripts/security/db-coverage/` por `gerar.ts`, que confere a lista contra os workflows). 860/860 arquivos de teste verdes; as 113 linhas `PASS n:` dos próprios harnesses aparecem no log (execução real, não SQL solto); tempos iguais aos do job de banco |
| Por área | TISS 37,95% → **54,59%**; base comercial 60,54% → 61,33% (os harnesses também exercitam outbox, tenant e agenda) |
| Base comercial | **#68** (`c1d657a5`) contém o #64 `74823d64` + correções do #67 + hotfix 186 dias + remediação de segurança; nenhuma migration nova. Composição refeita sobre ele (conflito só em `retention-policy`, os dois com 186 dias) |
| R43 | parte técnica exigível implementada e testada (senha mascarada, campo limpo após erro, nada memorizado pelo Qoro); só a leitura literal do `autocomplete=off` segue como pergunta da S9 |
| P15.6 | reconciliação 12 conferências × 13 verificações (a 13ª é o isolamento) e **recomendação técnica de aprovação**; o aceite continua do fundador |
| P12.6 | causa do 401: o `SENTRY_AUTH_TOKEN` do `.env.local` contém uma URL, não um token. Falta um token com `alerts:write` e `project:read` (ou a regra pela tela) |
| Contagem | **95/117** (nenhuma tarefa nova cumpre o critério completo: P4.7, S3/S4 dependem da 0169/0170 no DEV depois do comercial; P14.3/P15.2 dependem das jornadas completas e da P11) |

### Checkpoint de 27/11/2026, tarde — GO mestre final (engenharia, E2E autenticado, composição sobre o Next 16)

| Item | Estado |
| --- | --- |
| **S2 — defeito real corrigido** | rede caída faz a Server Action do autosave **rejeitar**; o editor ficava preso em "Salvando…", nunca mais salvava e o aviso respondia "não salvo" sem tentar de novo (o texto se perdia em silêncio no bloqueio). Corrigido no `03cba3f5`; 3 testes novos reproduziram antes (13/13 depois) |
| **S2 — E2E do rascunho** | Preview dedicado `project-ct4ykc53k` (`03cba3f5`, perfil ligado só nele, DEV): R1–R5 **PASS** em rodada única (12:46 UTC); R6 (sessão revogada: refresh token recusado pelo Auth, cookies antigos não reabrem o shell) **PASS** isolado às 13:18 depois de corrigir o leitor de cookie do spec → **6/6**. **S2 = PASS** no Preview (perfil ligado só no deployment de teste, nunca em ambiente compartilhado nem em Production). Com os 3 de 27/11 manhã: 9 cenários autenticados (`s2-inatividade-pacote.md`) |
| **P1.13 — E2E** | **4/4 PASS** no mesmo Preview com o super admin de TESTE do DEV (TOTP de `auth.mfa_factors`): bloqueado sem disponibilidade comercial; TOTP errado não muda nada; ligar e desligar com motivo e código novo, banco e as duas trilhas conferidos; `convenios.available` ligado só durante o teste e restaurado (leitura de conferência) |
| **R42 — E2E na composição** | **2/2 PASS** no Preview dedicado da composição `project-5obbwg376` (`fdb8bac4`, Next 16 + shell do #56): depois de 1 tentativa errada, o shell mostra "Seu último acesso foi em <hoje>; 1 tentativa sem sucesso desde então"; clínica sem Convênios não vê aviso. P12.12 segue PARCIAL só pela aprovação humana do S8 e pela interpretação do R43 (S9) |
| **S5 — detecção integrada** | `appendOnlyHealth` + `APPEND_ONLY_BARRIERS` (uma lista, um verificador; o #59 só acrescenta a spec dele); `/api/health?deep=1` → `audit_trails` (adulterada = degraded; não instalada = motivo informativo); 10/10. Contrato com o #59 com o hash real da função da plataforma; handoff comentado no #59 |
| **Migrations — ordem final** | `migration-final-order-db.ts`: cadeia do DEV (com a 0159) + 0168 do #64 + 0169–0171 + candidata do #59 como 0172, num descartável só: **6/6 local e no Linux** (passo novo do job de provas de banco, verde no `d3801b4f`). DEV continua sem as candidatas: o #64 não consolidou (seção 3 da ordem do fundador) |
| **CI oficial do #55** | **PASS no `d3801b4f`**: CI 45999834071, ADR 45999834161, provas de banco 45999822348 (com a ordem final), legado 45999822371 — runners padrão, repositório público |
| **Composição sobre o #64 novo** | #64 andou para `74823d64` (**Next 16.4.6 + Vitest 4**, CI dele verde). Composição #65 = `fdb8bac4`: typecheck e lint verdes, **817/817 arquivos de teste verdes no Vitest 4**, build do Next 16 no Preview, provas de banco verdes (46000551698, com a ordem final). **Gate vermelho: piso global de ramos 55,09% < 58%** — `src/contexts/health-insurance` tem 23,75% de ramos no Vitest (os serviços são provados pelos harnesses de banco, fora da cobertura). Caminhos em `rebase-final-55-sobre-64.md`; o piso não foi rebaixado |
| B5 | pesquisa de 27/11: nenhuma homologação pública; TISS 4.03.00 obrigatório desde 01/07/2026 e o #55 já está nele |
| P12.6 | token do Sentry segue recusado (HTTP 401): BLOCKED só na entrega real |
| P15.6 | ficha de aceite objetiva (esperado × observado × diferença R$ 0,00); a evidência continua válida (nenhum código financeiro mudou desde o `022063b0`); **aguarda a marcação do fundador** |
| Armadilhas | limitador do S8 com janela deslizante do Upstash barra E2E seguidos ("Muitas tentativas"); a clínica `e2e-hi-paga` não comporta mais médicos (capacidade do plano); um usuário de Auth órfão sintético (`e2e-hi-s2-medica2`) ficou no DEV, sem perfil |
| Contagem | **95/117** (+P1.13). Continuam parciais por requisito faltante: P4.7, P12.8–P12.10, P12.12, P14.3, P14.5, P15.2, P15.5; bloqueadas por dependência externa: P2.5, P9.4, P13.6, P15.3, P15.4 (B5), P12.3, P12.13 (B6), P12.6 (Sentry), P11.1/P11.2 (frente do agente), P15.6 (aceite), P15.8/P15.9 (liberação) |

### Checkpoint de 27/11/2026, manhã — segurança da janela pública e S5 (só local, sem push)

| Item | Estado |
| --- | --- |
| Janela pública | **mantida aberta** por ordem do fundador (o #64 ainda testa). Varredura de 27/11: 116 artefatos restantes, 1.682 logs de run e o histórico publicado inteiro (com `refs/pull/*`) **sem segredo operacional**; secret scanning e push protection ligados; `main` com ruleset (sem exclusão, sem force push); `db-backup` **desabilitado**. O incidente dos dumps está registrado **fora do repositório** (avaliação LGPD e registro do art. 10 da Resolução CD/ANPD nº 15/2024) |
| Hotfix Marco Civil | **publicado em Production às 04:56 UTC** pela frente TISS (executor único no #66, autorização do fundador): `dpl_EEWp26xT2TZBdSH3nshw6wMaom75` = `079754d8`, via `--skip-domain` + `promote`; pós-voo de leitura PASS e impressão digital financeira idêntica. Falta só a leitura depois do cron de 01/12 05:00 UTC (`HOTFIX-MARCO-CIVIL-RUNBOOK.md`) |
| Backups e banco de Production (só leitura) | `qoro-prod` `ACTIVE_HEALTHY`; 7 backups físicos `COMPLETED` (20–26/11, último 26/11 09:13 UTC), PITR desligado; ledger 160 (0159), nenhuma tabela exposta sem RLS, 21 crons `success`, 0 transações longas. Nenhuma candidata TISS presente |
| DEV e as candidatas 0169–0171 | **não aplicadas, de propósito.** A guarda de composição recusa linha desconhecida no ledger, e a 0168 do DEV ainda não está em journal nenhum (é do #64, não mergeado). A 0171 travaria o `reset:dev` e a limpeza de E2E das outras frentes no DEV compartilhado. Ordem legítima: merge do #64 com a 0168 no journal → rebase do #55 → 0169–0171 promovidas e aplicadas com `db-migrate-dev-limited.ts`. Isso bloqueia P4.7, S3 e S4 no Preview, que dependem das tabelas novas |
| **S5 — defeito achado na própria 0171** | `TRUNCATE` **direto numa partição** de `audit_events` passava: o gatilho de comando do pai não dispara na partição, e privilégio não é herdado (em Production, `service_role` tem `TRUNCATE` e `authenticated` tem DML nas 13 partições; a RLS das partições está ligada, então não há leitura entre clínicas). Corrigido: `clinic_audit_seal_partitions()` na candidata e nos dois provisionadores de partição |
| S5 — detecção pelo catálogo | `src/lib/db/append-only-barrier.ts`: **um** verificador parametrizável (a spec da clínica pronta; a da plataforma do #59 no contrato S5), para a parte 2 da ADR-075 usar nas duas trilhas. Harness **11/11 local** (`evidence/local-2026-11-27/`), 7 adulterações do dono acusadas |
| CI oficial | **PASS no `c4be463b`** (S5 + documentos; runners padrão gratuitos): CI 45943872095, ADR advisory, provas sintéticas de banco 45943867018 com a **0171 11/11 no Linux** |
| **S2 — E2E autenticado** | **3/3 PASS** num Preview dedicado (`c4be463b` com `TISS_SECURITY_PROFILE_ENFORCE=true` só naquele deployment; banco e Auth do DEV; conta sintética `e2e-hi-s2-gestor`, `setup-s2`): bloqueio pelo servidor com atividade de 11 min, aviso aos 9 min e bloqueio aos 10 min no cliente, duas abas (`evidence/local-2026-11-27/s2-e2e-preview-3-de-3.txt`). Falta o E2E do rascunho do prontuário na hora do aviso (coberto por unidade): S2 segue **PARTIAL** |
| PR #67 (outra frente) | sobe dependências na `main` (inclui Vitest 4 e o lockfile). Se entrar antes do #55, o rebase final regenera o lockfile e roda a suíte no Vitest 4 |
| Contagem | **94/117** (S5 continua parcial: falta a integração no `/api/health` pelo #59 e a ancoragem externa, que a ADR-075 deixou para frente própria) |

### Checkpoint de 27/11/2026, madrugada — CI oficial gratuita (repositório público)

| Item | Estado |
| --- | --- |
| Gratuidade | repositório público; todos os jobs em `ubuntu-latest`, grupo "GitHub Actions" (runner padrão, sem cobrança de minutos em repositório público); nenhum larger runner; o bloqueio de cobrança não impediu os runs. Fora do Actions: cada push gera um Preview da Vercel (integração Git, custo segundo o plano da Vercel, não verificado) e o Snyk responde erro de cota |
| Segurança da janela pública | **28 dumps cifrados de Production** estavam como artefato baixável: baixados para fora do repositório, **apagados do GitHub** e `db-backup.yml` **desabilitado** (autorização do fundador; passphrase forte segundo ele). Varredura de segredos (heads das 73 refs e histórico completo): só valores de teste. Secret scanning do GitHub desligado; `main` sem proteção (ruleset com `include: []`); fork PR com aprovação só para quem contribui pela primeira vez. Patches com remetente noreply |
| #55 | publicado (fast-forward, sem force) de `d1ba0250` até o head atual. CI oficial **PASS no `bd054ade`**: 710 arquivos, **7.546 testes, 3 pulados**, build, bundle, fronteiras HTTP (542 requisições de action), E2E público 8 + 2 condicionais. Provas sintéticas (24, inclusive o corte real do R61-B, que não roda no Windows) e legado: **PASS**. Voa no Linux: PASS. Novos passos no workflow sintético: P0 + R42, 0169, 0170 e 0171 |
| Composição #64 + #55 | branch `integracao/composicao-64-55-20261126`, **PR draft #65 (não mergear)**. CI oficial **PASS no `a4817073`**: typecheck, 816 arquivos, **9.195 testes, 3 pulados, 0 falhas**, build, bundle, HTTP (554), isolamentos, E2E 27. Legado: PASS (`c741c3b8`, mesmo código) |
| Defeitos achados e corrigidos neste ciclo | (1) testes S2 do editor sem o `timeZone` do #56 (só na composição); (2) `lockSessionAction` devolvia sucesso sem sessão (sonda HTTP); (3) a mesma action mexia em cookie antes de conferir a sessão |
| Hotfix Marco Civil | a frente AbacatePay tem a autorização de publicar. Aviso no #53: o `89a7bc5d` leva 6 commits além de Production, incluindo a rota de troca Pix que usa a tabela da 0168, ausente em Production; o patch só do hotfix é o `93eae727`. O TISS não publica hotfix |
| Contagem | **94/117** (as novas continuam dependendo de E2E autenticado no Preview, DEV ou merge) |

### Checkpoint de 26/11/2026, noite — missão de encerramento (tudo local, zero Actions)

| Item | Estado |
| --- | --- |
| Hotfix Marco Civil | **Production é o `dddc650b`** (deploy do #53 pela Vercel CLI, 24/11), não a main. Patch para Production `93eae727` (`dddc650b` + 186 dias): harness 4/4, 17/17, tsc e eslint. Leitura READ ONLY: 125 registros dentro dos 6 meses seriam apagados em 01/12 05h UTC. Entregue ao #53 (dois comentários; o segundo corrige a base). **PREPARED**, Production não corrigida até o deploy e o pós-voo |
| Backup de Production | `db-backup.yml` **não rodou em 26/11** (Actions bloqueado por cobrança); último bom em 25/11 16:52 UTC |
| Banco de Production | ledger 160 linhas (0000–0159); DDL do Convênios presente, **tabelas TISS vazias** |
| Composição #64 + #55 | `local/composicao-64-55` em `79ec69f4`; `node_modules` próprio do lockfile (`--frozen-lockfile`); typecheck 0; suíte 814/814 arquivos, 9.182 testes, 3 pulados, 0 falhas; defeito real corrigido (testes S2 do editor sem o `timeZone` do #56) |
| S2 | PASS TÉCNICO LOCAL (servidor + guarda + rascunho); perfil desligado |
| P1.13 | **PASS** (tela + action com TOTP; banco 7/7; E2E 4/4 no Preview em 27/11 com o super admin de teste) |
| S5 / migrations | 0171 7/7; manifesto `manifesto-migrations-2026-11-26.md` (DEV 169, Production 160; candidatas 0169–0171 com sha256; #59 → 0172) |
| #28 | pacote das cinco jornadas; base de 05/10 |
| Contagem | **94/117** (nenhuma tarefa nova cumpre o critério completo: todas as novas dependem de E2E autenticado, DEV ou merge) |

### Checkpoint de 26/11/2026 — ciclo sem GitHub Actions (tudo local)

| Item | Estado |
| --- | --- |
| Custo de Actions | **zero runs novos provocados** (nenhum push, nenhum `workflow_dispatch`, nenhum rerun depois da suspensão; comentários no PR não disparam workflow — conferido: nenhum `issue_comment`). Commits locais `58fcceae` → `c8935bc5` no #55 |
| P0 Marco Civil | diagnóstico confirmado em produção (READ ONLY): a purga de **01/12/2026 05h UTC** apagaria **125** registros de acesso (10/08–30/08), todos dentro dos 6 meses; com 186 dias, 0. Reproduzido localmente com a rota real do cron (4/4 no #55; 4/4 + 17/17 sobre o `1175b22c` do #53 com o patch). Patch final: commit local `89a7bc5d` sobre o `1175b22c` (`patches/hotfix-marco-civil-login-attempts-186.patch`), entregue no PR #53 com o diff inline. **Publicação em produção: não confirmada** (depende do #53) |
| P4.7-b | **PASS TÉCNICO LOCAL**: candidata **0169** (a 0168 é a Pix do #64, aplicada no DEV — ledger 169 lido em 26/11), porta injetada, validação linha a linha; banco 8/8, unitários 5/5 |
| S3 | requisito 67 nos 5 fluxos de senha, desligado por padrão; política 6/6, redefinição 28/28 |
| S4 | candidata **0170** (histórico de verificadores scrypt), reuso e vencimento de 90 dias com carência; banco 6/6, ciclo 8/8, login 42/42 |
| R42 | aviso de último acesso (consulta no banco 5/5, aviso 3/3, componente 3/3); patch de 3 linhas para o shell do #56 |
| S5 | candidata **0171** no padrão da ADR-075 (sem segundo sistema), com a anonimização LGPD como única alteração aceita; banco 6/6; contrato para o #59 (`s5-contrato-trilha-59.md`) |
| S2 | **PASS** (27/11): bloqueio no servidor, aviso no shell e rascunho provados em 9 cenários autenticados no Preview dedicado; defeito do autosave com rede caída corrigido (`s2-inatividade-pacote.md`) |
| B7 | **PASS (política composta)** — P13.5 concluída |
| Bateria local (`c8935bc5`/`ae49a69c`) | tipos e lint do repositório inteiro, madge, arch DB, migrations, observabilidade, registro, **suíte completa com cobertura (377 s)**, inventário, isolamentos (Postgres local): verdes; sintéticas 23/24 (o 24º usa `node_modules/.bin/tsx` de Unix: NOT RUN no Windows); legado verde até a P15.6 e a B6; harnesses novos 30/30; build, bundle e E2E público: ver `evidence/local-2026-11-25` |
| Integração local | composição **local** `aeda1e46` (#64 `92363ef1` + #55): 11 conflitos, 7 pela resolução da c11 (o #64 não mudou esses arquivos), `caixa-view.tsx` do #64, `arch-db-check.ts` unido, journal e 0159 da c11 (sha256 `eb00a4e3…`), patches do #56 aplicados; não publicada |
| GitHub CI | **BLOCKED — cobrança / não executada** neste ciclo. Último verde completo: `04572f4a` |
| Production TISS | **NO-GO** |

### Checkpoint de 25/11/2026 (noite) — missão de conformidade e pesquisa regulatória

| Item | Estado |
| --- | --- |
| Contagem | **93 de 117**, sem mudança: nenhuma das 24 abertas cumpriu o critério completo; várias passaram de BLOCKED a PASS TÉCNICO ou PARTIAL (matriz abaixo) |
| Direção do fundador | não há assessoria jurídica ou regulatória contratada: pesquisa nas fontes oficiais, medida conservadora e pergunta exata no lugar de "contratar advogado" |
| Dossiê | `docs/convenios/QORO-TISS-CONFORMIDADE-REGULATORIA.md` (20 seções; categorias EXP/INT/BP/PROD/CONTR/HOM; norma, dispositivo, URL e certeza por conclusão) |
| Versões conferidas | Segurança e Privacidade 202511 (zip com o mesmo sha256 `09af1423…`), TUSS 202609 (o arquivo publicado tem o sha256 do manifesto `7f3d7a97…`), Organizacional 202609 lido, Comunicação 04.03.00. Requisitos 81–87 com limite de implantação em **30/06/2026, vencido** |
| Heads | #55 `d7c5b13f` → `f6bc8939` (docs) → `b114d8a7`; #53 `1175b22c`; #56 `fe892902`; **#64 `92363ef1`** (composição comercial: contém os heads do #53 e do #56; o #55 sobre ela tem os mesmos conflitos que a c11 resolveu); composição c11 preservada no `2e8480f6` |
| Controles novos | R69: fallback do limite de login no banco, fecha se o banco cair; R84 e Marco Civil, art. 15: `login_attempts` guardado por 186 dias; B6: catálogo de retenção (16 categorias), simulação sem escrita, trava de descarte com termo, inventário TISS por paciente; S1: resolvedor de alcance (dado TISS, não só módulo), desligado; B7: reprodução da Voa no CI |
| Achado de plataforma | código em produção (`cf712ab4`) apaga `login_attempts` aos 90 dias pelo cron mensal; linha mais antiga em produção é de 10/08/2026 (leitura READ ONLY de 25/11, `evidence/tiss-marco-civil-2026-11-25`); **a purga de 01/12/2026 05h UTC apagaria registros com menos de 6 meses** (Marco Civil, art. 15). Patch para o #53 em `docs/convenios/patches/hotfix-marco-civil-login-attempts-186.patch` (aplica limpo), comentado no PR #53 |
| CI do `d7c5b13f` | vermelha no Arch DB check: `dbAdmin` fora da allowlist no fallback novo; corrigido no `b114d8a7` (a consulta foi para `login-audit.ts`, já permitido). Voa verde (45703000550). Legado e sintéticas: ver "Provas" |
| Provas | no `022063b0`: **legado verde** (45705495819), com a **pré-auditoria P15.6 em 13/13** (F1–F12 com os valores exatos do roteiro + isolamento) e a **B6 em 5/5** (inventário, simulação sem escrita, trava, isolamento, recusa da exclusão física 23503); sintéticas verdes (45705495901); Voa verde no `d7c5b13f` (45703000550), com a reprodução do falso positivo. No `d7c5b13f` os dois harnesses novos acharam dois defeitos, corrigidos no `022063b0`: o inventário passava a lista de guias como parâmetros soltos ("malformed array literal", defeito real do código novo) e o F1 lia uma coluna inexistente (defeito do harness). CI: ver a linha seguinte |
| CI do `022063b0` | run 45705505727. **Tentativa 1:** verdes typecheck, lint, madge, arch DB check, migrations, observabilidade, registro de handlers, **suíte com cobertura**, inventário de segurança, isolamento de duas clínicas e de todas as tabelas do Convênios; o **Build foi interrompido** às 21h45 (anotação: tempo máximo do job). **Tentativa 2:** não iniciou: "recent account payments have failed or your spending limit needs to be increased" (**cobrança do GitHub Actions bloqueada**). Build, segredos do bundle e E2E público **NOT RUN** neste SHA; o último CI verde completo é o `04572f4a` (45636000853). Reexecutar quando a cobrança for regularizada |
| Production TISS | **NO-GO** |

#### Reavaliação das 24 abertas (25/11, noite)

| ID | Critério | Trabalho deste ciclo | Estado | Dependência real |
| --- | --- | --- | --- | --- |
| P1.13 | interruptor na plataforma | E2E 4/4 (27/11) | **PASS** | liberação comercial é a P15.8 |
| P2.5 | homologação externa | pesquisa de operadoras: nenhuma com homologação aberta; Petrobras 4.01.00 e Caixa 4.02.00 não servem | BLOCKED | B5 (credenciamento e clínica piloto) |
| P4.7 | importação histórica | opção (b) implementada (0169), aplicada no DEV (29/11) e E2E 3/3 | **PASS** | — |
| P9.4 | envio real | — | BLOCKED | B5 |
| P11.1 / P11.2 | agente | — | BLOCKED | frente do agente |
| P12.3 | LGPD: retenção (B6) | pesquisa completa; catálogo, simulação, trava, inventário; respostas às 5 perguntas | **PASS TÉCNICO** | aceite do prazo interpretado dos documentos de cobrança |
| P12.6 | alerta disparando | workflow `6424502` disparou (15:04:13Z) e o fundador confirmou o e-mail (29/11) | **PASS** | — (revogar o token pessoal pelo painel) |
| P12.8 | perfil S1–S9 | S1–S5, S7 e S8 implementados e provados; **S6-A** escolhida pelo fundador (30/11, noite) e implementada (0173, tela, suporte, portão; 9 provas de banco); **S9-E1 e E4 aprovadas, E5 condicional**, conferidas contra o texto integral; R43 com a máscara atendida no perfil ligado; 4 perguntas à ANS prontas (`pacote-decisoes-externas-20261130.md` §1, §2 e §2.4) | **PASS** (critério do plano) | não é conformidade declarada: a resposta da ANS pode reabrir E1, E4, E5 ou a S6-A (pergunta 4); enviar a consulta antes da 2ª clínica (condição da E5) |
| P12.9 | S1–S4 | S1 (alcance) provado; S2 no código final: inatividade 3/3 e rascunho R1–R4 com o pendente salvo (defeito da S2 achado pelo R2 e corrigido: rolagem do layout contava como atividade); S3/S4 5/5 (0170 no DEV); perfil ligado em Preview dedicado | **PASS** (técnico) | ligar para clínicas reais é o release (P15.8); resíduos de 30/11 fechados no PR #72: motivo na aba do editor (coordenação entre abas; R4 1/1 no Preview); o 4º login seguido era o firewall da Vercel (regra `rate-limit-login`), com proposta de ajuste ao fundador |
| P12.10 | S5 | 0171 + 0172 (#59) aplicadas no DEV (pós-voo 20/20), verificador único nas duas trilhas, selo RFC 3161 no bucket, 2ª cópia entregue, adulteração, TSA fora, Storage fora, recuperação e concorrência provados; DETACH < 180 d recusado; R84 186 dias | **PASS** | operação na Production só com o release (P15.8/P15.9) |
| P12.12 | S8 | R69 atendido; R43 interpretado; R42 no shell integrado com E2E 2/2 (29/11) | **PASS** | — |
| P12.13 | exclusão com guia | política fundamentada; inventário e trava | **PASS TÉCNICO** | OK para eliminar a carteirinha sem guia de anonimizado |
| P13.5 | validador C | política composta A+B+C+D com equivalência e limites documentados | PARTIAL | troca formal do critério (ou licença do programa Windows) |
| P13.6 | divergências | classificação da camada Voa; reprodução no CI | BLOCKED | B5 |
| P14.3 | homologação interna (E2E de todas as jornadas) | no código integrado: jornada R44 completa 26/26, SP/SADT 10/10, consultório 5/5, relatórios 5/5, autorizações 4/5 (o 5º caiu no limite de login), P1.13 4/4; agente com convênio: Gemini real 8/8 e P11.1/P11.2 no banco | **PASS** (interna) | homologação com operadora real é a B5 (BLOCKED) |
| P14.5 | gates completos | CI do head final (877/877, 9.440 testes, ramos 60,92% ≥ 58), provas sintéticas, legado, trilha da plataforma, Snyk e Semgrep verdes; journal 173 com pins; lockfile com só `xmllint-wasm` a mais; Production protegida (`--expect-to`, domínio sem atribuição automática) | **PASS** | — |
| P15.2 | homologação interna por perfil | matriz I.2 13/13 (dona, gestora, recepção, financeiro, duas médicas, sem permissão, desativada, outra clínica), papéis da SP/SADT 10/10 e da R44, admin da plataforma com TOTP 4/4 | **PASS** | — |
| P15.3 / P15.4 | homologação Consulta e SP/SADT | — | BLOCKED | B5 |
| P15.5 | revisão de segurança | revisão incremental de 29/11 (noite) sobre o código integrado: 1 alto achado e corrigido (`db:migrate:prod` sem alvo), 1 médio pré-existente com dono (22 specs de Production apagam a trilha), 1 baixo (prefixo de chave); a regressão E2E achou mais um defeito da S2 (rolagem do layout renovava a sessão), corrigido com teste; Snyk e Semgrep verdes no head | **PASS** | S6 é decisão do fundador, não defeito |
| P15.6 | revisão financeira | 13/13, R$ 0,00; seção 7 marcada APROVADO pelo fundador por mensagem (29/11) | **PASS** | — |
| P15.8 / P15.9 | liberação | **release técnico executado em 01/12/2026**: 0169–0174 na Production (ledger 175, pós-voo 17/17, B2) e `48a38a94` promovido com o TISS inerte (`evidence/local-2026-12-01/release-tiss/`); estabilização e inércia conferidas (`pos-release-estabilizacao-20261201.md`); procedimento da ativação e método de 7 dias prontos, com monitor só de leitura | PARTIAL | P15.8: ativação controlada por flag numa clínica piloto (não autorizada; exige o interruptor de disponibilidade publicado, clínica interna com assinatura que inclua Convênios e o aviso de CPF); P15.9: 7 dias a partir dessa ativação, com dado real |

### Checkpoint de 25/11/2026 (tarde) — ciclo final de integração e fechamento

| Item | Estado |
| --- | --- |
| Contagem | **93 de 117**, sem mudança: nenhuma das 24 abertas cumpriu o critério completo neste ciclo (reavaliação abaixo) |
| Heads | #53 `1175b22c` e #56 `fe892902` (sem mudança desde o baseline); #55 `1b2543be`; composição remota preservada em `2e8480f6` (baseline). O merge local do #55 novo nela (`fcddaad1`, sem push) passou em 197 testes dirigidos |
| Patches do #56 | **não incorporados**: o head do #56 não mudou e o comentário de 25/11 (06h58) não teve resposta. Os quatro aplicam limpo no `fe892902` |
| Defeito real corrigido | **histórico importado virava faturamento** (`0005813e`). A importação aceita `billingMode` no JSON; um atendimento importado como convênio e atendido entrava no reconcile e, com a cobertura corrigida, podia gerar guia de algo já faturado fora. Agora `created_via = 'import'` é ignorado em todos os caminhos e sai da seleção do reconcile. P7.4 20/20 no legado (45613349947) |
| Provas do head `1b2543be` | CI 45613360056 (7.423 testes, 3 SKIPs históricos); sintéticas 45613350265; legado 45613349947; Voa 45613350413. O E2E não roda neste head (a mudança não toca os fluxos do E2E; os gates completos vêm no rebase final) |
| Validação independente (Voa `tiss` 0.5.0) | XSD 38/38 e hash 37/37 iguais; esquemas byte a byte iguais; falso positivo da Voa no fator de redução/acréscimo; B7 segue BLOCKED (`validacao-independente-voa.md`) |
| Pacotes de decisão | S9 para a assessoria (`consulta-regulatoria-s9.md`), B6 para o jurídico (`consulta-juridica-b6.md`), B5 (`pacote-homologacao-operadora-b5.md`), prontidão S1–S8 (`perfil-seguranca-s1-s9.md`), P15.6 (`roteiro-revisao-financeira-p156.md`), P11 (`handoff-agente-p11.md`) |
| P12.15 | avaliação A × B enviada ao #53 (comentário de 25/11), sem presumir aprovação comercial |
| R54 | Sandbox lido às 12h23 UTC, só leitura: `CONFIRMED`, nenhum estorno. Pedido ao suporte com o fundador |
| Snyk | BLOCKED — cota externa (também no `1b2543be`) |
| R61-B produção | **PASS no escopo observado.** O `cf712ab4` foi publicado pelo #53 em 24/11 (promovido antes das 14h31 UTC, conforme o checkpoint dele; a Vercel não é lida por mim). Leitura final de 25/11 às 14h35 UTC, só leitura (`evidence/tiss-r61-producao-2026-11-25/`). Nas últimas 24 h: 16 eventos (14 processados, 2 pulados sem consumidor), 0 falhos, 0 retentativas, 0 erros, 0 devolvidos pelo janitor, 0 pendentes vencidos, 0 chaves duplicadas, latência p50 0,1 s e p95 0,3 s. Tick de 657 ms; lote 50 (0 processados + 50 vagas no tick); 21 heartbeats com sucesso, nas cadências do `vercel.json` (billing-reconcile diário às 09h UTC). **Não comprova capacidade de pico:** tráfego de 16 eventos/dia. A métrica `outbox.handler_slow` fica nos logs, sem acesso daqui. R61-C (lote 200) não autorizado |

#### Reavaliação das 24 tarefas abertas (25/11, tarde)

| ID | Dependência hoje | Resolvida? | Trabalho feito neste ciclo | Estado | Ação humana restante |
| --- | --- | --- | --- | --- | --- |
| P1.13 | painel da plataforma | não: o #57 é o console de conversas (S-01), sem nenhum arquivo de Convênios | contrato do backend conferido (`platform.ts`: `convenios.available`, ligar e desligar por clínica, com testes) | BLOCKED | quem faz o painel e quando |
| P2.5 | operadora real | não | pacote B5 | BLOCKED | B5 |
| P4.7 | decisão P4.7-b | não | guarda contra faturamento de histórico importado (vale para as opções a e b) | BLOCKED | escolher (a), (b) ou (c) |
| P9.4 | operadora real | não | pacote B5 (H22–H26) | BLOCKED | B5 |
| P11.1 | frente do agente | não: o #28 é só a correção do Gemini | contrato e testes esperados (`handoff-agente-p11.md`) | BLOCKED | dono da frente do agente |
| P11.2 | P11.1 | não | idem | BLOCKED | idem |
| P12.3 | prazos legais | não | ficha B6 para o jurídico | BLOCKED | jurídico |
| P12.6 | acesso ao Sentry | não (o token local segue inválido e não foi usado) | — | BLOCKED | criar a regra pela tela (passos em `decisoes-pendentes.md`) |
| P12.8 | S1–S9 | não | pacote S9 e matriz de prontidão | BLOCKED | S9 |
| P12.9 | S1–S4 | não | matriz de prontidão | BLOCKED | S9, depois S1–S4 |
| P12.10 | S5 | não | matriz de prontidão | BLOCKED | S5 (global) |
| P12.12 | S8 | não | matriz de prontidão | BLOCKED | S8 |
| P12.13 | prazos legais | não | ficha B6 | BLOCKED | jurídico |
| P13.5 | validador externo (B7) | parcial: a Voa roda em CI, mas o critério nomeia o programa Windows e o XSD dela é libxml2 | validação Voa 38 arquivos, CI reproduzível | BLOCKED | aprovar ou não a troca do critério |
| P13.6 | B5 e B7 | não | divergências da camada Voa classificadas | BLOCKED | B5; decisão da B7 |
| P14.3 | jornadas da P11 | não | — | PARCIAL | P11 |
| P14.5 | todas as dependências | não | regressões verdes no `1b2543be` | PARCIAL | fecha no rebase final |
| P15.2 | P14.3 | não | — | PARCIAL | P14.3 |
| P15.3 | operadora real | não | pacote B5 | BLOCKED | B5 |
| P15.4 | operadora real | não | pacote B5 | BLOCKED | B5 |
| P15.5 | S1–S9 | não | — | PARCIAL | S9 e S1–S8 |
| P15.6 | sessão com o fundador | não | roteiro com 12 casos e valores esperados | BLOCKED | marcar a sessão |
| P15.8 | aprovação humana | não | — | BLOCKED | depois das anteriores |
| P15.9 | P15.8 (produção) | não | — | BLOCKED | — |

### Checkpoint de 25/11/2026 — missão final (30 tarefas abertas)

| Item | Estado |
| --- | --- |
| Contagem | **93 de 117 (79,5%)**: entraram P3.3, P5.2, P8.4, P10.6, P12.11 e P12.15 (critérios e provas na matriz abaixo). Nada em produção; nenhuma homologação com operadora |
| Head final do #55 | `35730f46` (E2E HS25-55E: P7.5 5/5, estados 13/13, P8.4 7/7; CI 45545894303). Provas de banco no `f0a33dc9` (sintéticas 45542525379, legado 45542525419); do `f0a33dc9` ao `35730f46` mudam só specs E2E e o pedido. Depois dele, só specs E2E, a ferramenta da fixture e documentos; o E2E HS25-55F roda de novo no head final (resultado no PR #55) |
| Composição #53 → #56 → #55 | PR #63 no `2e8480f6`: **tudo verde** (CI, sintéticas, legado e E2E de 4 grupos, 30/30 testes de navegador). Antes, na mesma frente: HS25-C5/C6 sem deploy (Vercel), HS25-C7/C8 com defeitos de teste corrigidos (contagem de auditoria, `isVisible`, asserção do seletor) |
| Defeito real achado e corrigido | **item adicional livre bloqueava a emissão SP/SADT com senha** (`ITEM_NOT_AUTHORIZED` na montagem e no validador): o "aprovar sem os pendentes" falhava sempre que um item de contrato sem exigência de autorização tinha sido incluído. Reproduzido no DEV em transação desfeita; corrigido (`302b6381`) com testes de regressão (livre não bloqueia; vigência mista e código que exige continuam bloqueando) |
| Achados de teste (não do produto) | harness da reemissão (paciente diferente do da solicitação; choque de horário com a fixture compartilhada; troca do dono da carteirinha, que é imutável), harness D24 (data UTC × fuso da clínica, intermitente das 21h às 24h), limite de 30 s em testes com vários logins, contagem de auditoria da fixture pela clínica inteira, `isVisible` sem espera no consultório, agenda do #56 sem o mock da faixa, P-19 do Caixa do #56 intermitente ("não contém 200" com UUID e prazo aleatórios) |
| Erro operacional meu | criei fixtures da composição depois de publicar o pacote do HS25-55C: a troca de senha das contas derrubou o login de dois grupos (nenhuma escrita). Regra seguida desde então: nenhuma fixture nova com run em curso |
| R51 | 1 ocorrência do #418 (variante HTML) na P7.5 do HS25-55D, na página da guia; repetição limpa no HS25-55E. Continua aberto, asserção mantida |
| Vercel | dois deploys da composição falharam (`9ba19e9a`, `a678aa0c`) sem mudança de configuração; o seguinte, só com teste e pedido, subiu. Log não lido (sem o token da Vercel) |
| R61-B | produção 04h46 UTC (só leitura): 726 processados, 52 pulados, nenhum falho, devolvido ou pendente vencido; heartbeat com `skipped_bulk`; zero eventos em 48 h (o lote 50 ainda não foi exercido). Leitura final da janela de 24 h depois das 13h30 UTC |
| R54 | sem tentativa; pedido ao suporte do Asaas pronto (`homologacao-r54-sandbox.md`) |
| Snyk | BLOCKED — cota externa |

#### Matriz das 30 tarefas abertas (25/11)

| ID | Critério do plano | Estado inicial (24/11) | Implementação | Teste | Resultado | Evidência | SHA | Estado final | Dependência |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P1.13 | flag por clínica + interruptor e disponibilidade comercial na plataforma | banco, telas e contrato do backend provados | nada novo | — | NOT RUN | — | — | BLOCKED | console da plataforma no #57 (fora da composição) e liberação comercial |
| P2.5 | configurações por operadora, checklist C1–C10 | regras, credenciais e conector testados | — | — | NOT RUN | — | — | BLOCKED | operadora real (B5) |
| P3.3 | pendências pré-consulta na agenda do dia | `/convenios/atendimentos` validado | `AgendaInsuranceStrip` + patch `56-agenda-p33-p52` (com o teste da agenda do #56) | `agenda-insurance-strip.test.tsx` (3), montagem na agenda, E2E da agenda na tripla (recepção vê a pendência e vai a Convênios; cada médica só os seus) | PASS | HS25-C9 (45559894638) | `2e8480f6` | Concluída (na composição) | aplicar o patch no #56 |
| P4.7 | séries e importação com convênio | série com autorização 4/4 | — | — | NOT RUN | — | — | BLOCKED | decisão P4.7-b |
| P5.2 | resumo administrativo na agenda e no consultório | dados prontos (P5.1) | resumo "Convênio do atendimento" no consultório (carteirinha mascarada, sem valor) + faixa da agenda | E2E do consultório e da agenda na tripla | PASS | HS25-C9 (45559894638) | `2e8480f6` | Concluída (na composição) | aplicar os patches no #56 |
| P8.4 | itens executados adicionais (consultório e guia) | backend e 0167 provados; consultório pendente | P8.4-r; exceção do médico; correção do item livre na emissão | banco 28/28; E2E da conferência 7/7 no #55; consultório na tripla | PASS no #55 | HS25-55E (45545886316) | `35730f46` | Concluída | — |
| P9.4 | envio com recibo real | conector e stub 7/7 | — | — | NOT RUN | — | — | BLOCKED | operadora homologada (B5) |
| P10.6 | Caixa e relatórios separam paciente × operadora | análise com a UI | aberto por origem e filtro de origem (#55); tela Financeiro do #56 por patch (`56-financeiro-p106`) | ponte 19/19; `page.test.tsx` 2 casos; paginação | PASS | legado 45542525419 (`f0a33dc9`); vitest na tripla | `e56123c5` | Concluída (tela na composição) | aplicar o patch no #56 |
| P11.1 | agente de IA: convênio no agendamento | — | — | — | NOT RUN | — | — | BLOCKED | frente do agente (#28), fora da composição |
| P11.2 | jornadas do agente com convênio | — | — | — | NOT RUN | — | — | BLOCKED | P11.1 |
| P12.3 | LGPD: exportação, anonimização, retenção | parte técnica | — | — | NOT RUN | — | — | BLOCKED | prazos legais (B6) |
| P12.6 | alerta disparando em teste | instrumentação pronta | — | — | NOT RUN | — | — | BLOCKED | acesso legítimo ao Sentry |
| P12.8 | aderência ao componente de segurança ANS | matriz | — | — | NOT RUN | — | — | BLOCKED | S1–S9 |
| P12.9 | perfil de segurança TISS ligado | políticas | — | — | NOT RUN | — | — | BLOCKED | S1–S4 |
| P12.10 | auditoria imutável 180 dias | — | — | — | NOT RUN | — | — | BLOCKED | S5 |
| P12.11 | identificação do software nas telas e PDFs | — | `softwareIdentity` (commit do build), cabeçalho de Convênios e rodapé dos PDFs | `software-identity.test.ts`, `print.test.ts`; o E2E confere o SHA na tela | PASS | HS25-55E | `35730f46` | Concluída | — |
| P12.12 | último acesso e fail-safe do login | — | — | — | NOT RUN | — | — | BLOCKED | S8 |
| P12.13 | exclusão LGPD de paciente com guia | técnico feito | — | — | NOT RUN | — | — | BLOCKED | B6 |
| P12.15 | D24 nos fluxos do #53 | central de direitos no #53 | conferência na tripla (o #53 está nela) | 126 testes do #53 (central, checkout, entrada do agente, jobs proativos); bloqueio comercial D24 e cadeia unida no legado | PASS, com nota | vitest na tripla; legado 45559917991 | `2e8480f6` | Concluída | nota ao #53: conectar a conta Asaas e o WhatsApp não consulta a central (não cobra nem aciona o agente; o efeito já é barrado) |
| P13.5 | validador C (Windows) | substituto 38/38 | — | — | NOT RUN | — | — | BLOCKED | instalação (B7) |
| P13.6 | ciclo de divergências dos validadores | A e B classificados | — | — | NOT RUN | — | — | BLOCKED | B5 e B7 |
| P14.3 | E2E no Preview de todas as jornadas | TISS rodando | consultório e agenda do #56 agora com E2E na tripla | 4 grupos na tripla, 30/30 | PARCIAL | HS25-C9 | `2e8480f6` | PARCIAL | jornadas da P11 (#28) |
| P14.5 | gates completos | CI verde a cada SHA | CI, sintéticas, legado e E2E nos heads finais | — | PARCIAL | ver acima | — | PARCIAL | fecha com as dependências |
| P15.2 | homologação interna por perfil | perfis nos E2E | gestora, recepção, médica, outra médica e outra clínica nos E2E do #55 e da tripla | — | PARCIAL | — | — | PARCIAL | P14.3 |
| P15.3 | homologação com operadora: Consulta | roteiro H1–H12 | — | — | NOT RUN | — | — | BLOCKED | B5 |
| P15.4 | homologação com operadora: SP/SADT | roteiro | — | — | NOT RUN | — | — | BLOCKED | B5 |
| P15.5 | revisão de segurança | técnica, sem crítico | revisão de 25/11 das superfícies novas (`revisao-seguranca-p15-5.md`) | — | sem achado crítico | doc | `0ce4414b` | PARCIAL | S1–S9 |
| P15.6 | revisão financeira com o fundador | conciliações provadas | — | — | NOT RUN | — | — | BLOCKED | sessão com o fundador |
| P15.8 | prontidão de release + piloto por flag | contrato pronto | — | — | NOT RUN | — | — | BLOCKED | aprovação humana |
| P15.9 | monitoramento pós-implantação | — | — | — | NOT RUN | — | — | BLOCKED | P15.8 (produção) |
| Composição final | — | — | heads `1175b22c` (#53), `fe892902` (#56), #55 com os ajustes de teste; patches compose-only do consultório, agenda, Financeiro e P-19 | CI, sintéticas, legado, E2E de 4 grupos | **PASS**: CI 45559904140, sintéticas 45559913204, legado 45559917991; E2E 45559894638 (P7.5 5/5, estados 13/13, P8.4 7/7, consultório + agenda 5/5) | HS25-C9 | `2e8480f6` | verde | — |

### Checkpoint de 24/11/2026 (tarde) — P8.4-r aprovada e implementada

| Item | Estado |
| --- | --- |
| Contagem | **87 de 117** (P8.4 não entra ainda: falta o E2E da P8.4 no Preview e o consultório montado no #56. Banco 28/28, ensaio 11/11 e CI verdes no `5c1b8d09`; 0167 **aplicada no DEV** às 13h52 UTC com os seis gates) |
| P8.4-r | **aprovada** pelo fundador (política recomendada; exceção do médico: sim; nenhuma operadora informada como "não aceita", sem presumir aceite). Implementada: estados `recorded`/`regularized`/`included`/`excluded`/`cancelled` no banco (0167 nova, `7249f069…`), ações "ligar a autorização", "incluir na guia" (permissão fresca) e "não faturar" (motivo), aprovação bloqueada com pendente e "aprovar sem o item" atômico, regra da operadora por contrato, reinclusão sem consumo duplo depois de guia cancelada, montador com quantidade por linha |
| Exceção do médico | `recordOwnSessionExtraItemAction` (regra `ownSession` + posse da sessão no servidor) e leitura sem valor; bloco `ConsultorioExtraItems` e patch de duas linhas para o consultório do #56 (`docs/convenios/patches/56-consultorio-p84r.patch`) |
| Defeito real corrigido | a conclusão de uma sessão cujo saldo já tivesse sido consumido derrubava o handler no gatilho da 0146; agora vira pendência "saldo acabou" (o item adicional passa a consumir o mesmo saldo) |
| Provas | runner de volta às 12h (cobrança regularizada pelo fundador): CI do #55 verde no `5c1b8d09` (run `45404272490`); banco da P8.4-r 28/28 e ensaio da 0167 11/11 (run `45404255259`); legado verde; composição `b509a93c`: sintéticas e legado verdes |
| Defeitos achados pelo runner | da prova (não do produto): codificação dupla do JSON, ordem da indicação clínica, expectativa da repetição idempotente, ledger simulado do ensaio na 0167 promovida; do teste estático: action de leitura fora da lista de auditoria; inventário desatualizado. Todos corrigidos |
| Achado anterior à P8.4 | guia SP/SADT por sessão cancelada antes do envio: a recuperação pede "gere uma nova guia", mas o serviço da conclusão não gera (chave de idempotência `sadt:appointment:<id>` da cancelada). Fica registrado para o dono do faturamento TISS (este PR, fora do escopo deste ciclo) |
| 0167 no DEV | **aplicada** (24/11, 13h52 UTC): pré-voo, dry-run, backup, aplicação (6,1 s, nenhuma sessão esperando lock) e pós-voo OK; evidência em `evidence/tiss-0167-dev-2026-11-24/` |
| Falta | E2E da P8.4 (spec e fixture SP/SADT no DEV); E2E dos estados da guia e da composição no head final |
| R61-B | GO da etapa 1 encaminhado ao dono do #53 (lote 50); R61-C não autorizado |
| R54 | sem tentativa; texto ao suporte com as seis perguntas pronto para o fundador |

### Checkpoint de 24/11/2026 — integração definitiva

| Item | Estado |
| --- | --- |
| Contagem | **87 de 117** (nenhuma nova: ver a classificação de 24/11 abaixo) |
| 0159 | solução validada: entra na integração por `scripts/integrate-pr53-0159.ts` (bytes do #53, sha256 conferido); composição com 167 entradas contíguas e o gate do #53 verde (`coordenacao-migrations.md` §25) |
| Testes de journal | os 8 que supunham a branch sozinha valem nos dois estados; adversariais novos (faltante, duplicada, ordem, histórico alterado, composição parcial) |
| R61-B | incorporado pelo #53 (`9e6ed4c7`), CI do #53 verde (`cf712ab4`); sem deploy |
| Composição | PR descartável #63 (#53 + #56 + #55, heads de 24/11); conflitos de TISS só no inventário; os do #53 × #56 resolvidos na composição |

### Classificação das 30 tarefas abertas (24/11/2026)

Categorias do ciclo de 24/11: **1** executável agora · **2** parcialmente executável · **3** depende do #53 · **4** depende do #56 · **5** depende do #28 · **6** depende de operadora · **7** depende de acesso externo · **8** depende de decisão humana.

As tarefas da categoria 4 ficam para o rebase do #55 sobre o #56, porque as telas são do #56 e ele está congelado para revisão. Fazê-las antes seria criar tela paralela.

| ID | Tarefa (critério do plano) | Cat. | Estado em 24/11 | O que falta |
| --- | --- | --- | --- | --- |
| P1.13 | flag por clínica + interruptor e disponibilidade comercial na plataforma | 3/8 | banco, telas e contrato do backend prontos e provados | o console da plataforma (#57) e a liberação comercial |
| P2.5 | configurações por operadora | 6 | regras, credenciais e contrato do conector testados | checklist C1–C10 com operadora real (B5) |
| P3.3 | pendências pré-consulta na agenda do dia | 4 | `/convenios/atendimentos` validado | o selo na agenda (tela do #56), no rebase |
| P4.7 | séries e importação com convênio | 8 | série com autorização feita (4/4) | parte b (importação de agenda com convênio): decisão P4.7-b |
| P5.2 | resumo administrativo na agenda e no consultório | 4 | dados prontos (P5.1) | as duas telas do #56, no rebase |
| P8.4 | itens executados adicionais | 2/8 | backend, conferência e 0167 provados (18/18, 11/11) | decisão P8.4-r, GO da 0167 no DEV, consultório (#56 + "exceção do médico") |
| P9.4 | envio com recibo real | 6 | conector e stub 7/7 | recibo de operadora homologada (B5) |
| P10.6 | Caixa e relatórios separam paciente × operadora | 4 | análise com a UI feita | telas do Caixa (#56), no rebase |
| P11.1 | agente de IA: convênio no agendamento | 5 | — | frente do agente (#28) |
| P11.2 | jornadas do agente com convênio | 5 | — | depende da P11.1 |
| P12.3 | LGPD: exportação, anonimização, retenção | 8 | parte técnica feita | prazos legais (B6) |
| P12.6 | alerta disparando em teste | 7 | métricas, buscas salvas, instrumentação | acesso legítimo ao Sentry (credencial do provedor) |
| P12.8 | aderência ao componente de segurança ANS | 8 | matriz pronta | S1–S9 |
| P12.9 | perfil de segurança TISS ligado | 8 | políticas preparadas | S1–S4 |
| P12.10 | auditoria imutável 180 dias | 8 | — | S5 |
| P12.11 | identificação do software nas telas e PDFs | 4 | — | telas do #56, no rebase |
| P12.12 | último acesso e fail-safe do login | 8 | — | S8 |
| P12.13 | exclusão LGPD de paciente com guia | 8 | técnico feito | B6 |
| P12.15 | D24 nos fluxos do #53 | 3 | central de direitos no #53 | conferência pelo #53 |
| P13.5 | validador C (Windows) | 8 | substituto 38/38 | B7 (instalação) |
| P13.6 | ciclo de divergências dos validadores | 6 | A e B classificados | operadora (B5) e camada C (B7) |
| P14.3 | E2E no Preview de todas as jornadas | 2 | todas as do TISS rodam; estados da guia agora também na tripla | as jornadas da P11 (#28) e do consultório (#56) |
| P14.5 | gates completos | 2 | CI verde a cada SHA, inclusive na tripla | só no fim, depois das dependências |
| P15.2 | homologação interna por perfil | 2 | perfis provados nos E2E | depende da P14.3 |
| P15.3 | homologação com operadora: Consulta | 6 | roteiro H1–H12 | B5 |
| P15.4 | homologação com operadora: SP/SADT | 6 | roteiro | B5 |
| P15.5 | revisão de segurança | 2/8 | técnica feita, sem defeito crítico aberto | S1–S9 |
| P15.6 | revisão financeira com o fundador | 8 | conciliações provadas | sessão com você |
| P15.8 | prontidão de release + piloto por flag | 8 | contrato pronto | aprovação humana |
| P15.9 | monitoramento pós-implantação | 6/8 | — | depende da P15.8 (produção) |

**Resumo:** categoria 1 (executável agora), nenhuma. As demais:

| Categoria | Tarefas |
| --- | --- |
| 2 (parcial) | P8.4, P14.3, P14.5, P15.2, P15.5 |
| 3 (#53) | P1.13, P12.15 |
| 4 (#56) | P3.3, P5.2, P10.6, P12.11 |
| 5 (#28) | P11.1, P11.2 |
| 6 (operadora) | P2.5, P9.4, P13.6, P15.3, P15.4, P15.9 |
| 7 (acesso externo) | P12.6 |
| 8 (decisão humana) | P4.7, P12.3, P12.8, P12.9, P12.10, P12.12, P12.13, P13.5, P15.6, P15.8, além das partes humanas de P8.4, P1.13 e P15.5 |

Nenhuma tarefa nova fecha: todas as que faltam têm um critério obrigatório fora do alcance do #55 sozinho.

### Checkpoint de 23/11/2026 — fechamento funcional

| Item | Estado |
| --- | --- |
| Contagem | **87 de 117** (sem mudança: P8.4, P9.4, P11.x, P12.6, P14.3, P14.5, P15.2, P15.5, P15.6, P15.8 e P4.7-b dependem de decisão, operadora ou outro PR) |
| Estados da guia | **13/13** no Preview, sem skip; relé da fixture pelos status do commit (runner sem credencial de banco); fixture nova por execução; limpeza comprovada |
| R54 | tentativa única de 23/11 (09h56) recusada pelo Asaas Sandbox, 4ª recusa igual; estado igual antes e depois; **parado**; pedido ao suporte pronto (fundador) |
| P8.4 | candidata **0167** (fora do journal; corrida FOR SHARE corrigida em 23/11), serviço, política P8.4-r (vigente "sem decisão"), painel da conferência e ações; banco 18/18, ensaio da aplicação 11/11, política 9/9, ações 5/5, painel 5/5; falta a decisão (`decisao-p84r.md`), a 0167 no DEV (`go-0167-dev.md`) e o consultório (#56) |
| Provas legadas | 24/24 (`dbf8f5a5`); a de configuração tinha data-bomba (defeito do teste, corrigido) |
| R61-B | patch aplica limpo no head do #53 (`bc955f4e`); não aplicado na branch dele: PARTIAL |
| Integração | #53 + #56: 9 conflitos; + #55: 11; a 0159 fora do journal do #53 bloqueia a tripla (dono: #53) |

### Checkpoint de 22/11/2026 — homologação final funcional

| Item | Estado |
| --- | --- |
| Contagem | **87 de 117** (sem mudança: nenhuma tarefa nova cumpriu o critério completo; P8.4 avançou para PARCIAL) |
| Produção (só leitura) | outbox sem backlog, 0 eventos devolvidos pelo janitor em 7 dias, heartbeat `success` em 758 ms, sem `deferred`; o SHA publicado não é verificável sem credencial de painel (segundo o #53, `e3cf8bbd`, rota compartilhada sem o R61-B). **R61: risco arquitetural presente, sem incidente** |
| R61-B | composição verde sobre o head atual do #53 (`bc955f4e`, run `45003465119`); pedido de prioridade postado no #53; patch ainda não aplicado na branch dele |
| P8.4 | itens executados adicionais (consultório e guia) | B | modelo SP/SADT pronto; **23/11:** backend, conferência, concorrência, reprocessamento, XML e recebível provados; ensaio da 0167 com o migrador real | a decisão P8.4-r (com a "exceção do médico"), a 0167 no DEV (GO) e o registro no consultório (tela do #56) | E2E da conferência depois da 0167 no DEV |
| Provas legadas | 24 harnesses que só rodavam no notebook agora rodam no runner (`convenios-synthetic-db-legacy.yml`): **24/24** (run `45036917671`); 4 desatualizados em relação à 0164, à 0165 e à 0159 foram corrigidos sem afrouxar asserção |
| E2E no Preview | jornada de configuração 26/26; SP/SADT 8/8 e 2/2; matriz I.2 13/13 e overrides 3/3; P7.5 5/5; autorizações 5/5; relatórios 5/5; lote assíncrono 2/2; spec base 12/12 (HF22-4 e HF22-5). Nenhum defeito de produto: 5 expectativas pré-matriz I.2 alinhadas, fixture que reaproveitava guias (`setup --run`), limite de logins por IP |
| Conector | redirecionamento da operadora nunca seguido (teste novo); adaptador SOAP 24/24 |
| CI | `d9bf25b6` e `4a23bfb0`: verdes (7.378 testes); o CI de `209aa920` caiu por desligamento do runner, sem falha de código |
| Integração | #53 `bc955f4e`: 4 conflitos; #56 `fe892902`: os mesmos 9 (nenhum em Convênios ou na central); #57: 1; #28: 2; #59: 0 |

### Checkpoint de 20/11/2026 (noite) — ciclo R61-B

| Item | Estado |
| --- | --- |
| Contagem | **87 de 117** (sem mudança; R61 é condição de liberação, não tarefa) |
| Proprietário da mudança | a rota do cron é do **#53**; o patch `docs/convenios/r61b/r61b-para-53.patch` (rota, teste e worker idêntico ao do #55) é para o #53 aplicar; o #55 não mexe na branch nem no worktree dele |
| Código do #55 (`85d37eb9`) | métrica `outbox.handler_slow` (handler iniciado acima de 25 s, sem interromper); conector TISS com teto total de 20 s por envio e timeout de operadora acima de 20 s recusado na configuração |
| Invocação compartilhada | `outbox-shared-cron-db.ts` 6/6 no #55 e na composição: outbox para de reservar aos 30 s; corte REAL aos 60 s com handler travado: as 4 tarefas financeiras terminaram e gravaram antes (último item aos 33 s); janitor devolve o preso, sem efeito duplicado; sobrepostas sem item repetido; CPU pesado: prazos mantidos |
| Composição #53 + patch | 3ª execução (run `44893788939`) toda verde: patch limpo sobre `fad3d5d3`, fusão futura só com os 4 conflitos conhecidos, suíte completa do #53 7.411/7.411, inventário do #53 (o patch leva a linha `route.ts:59#GET`), typecheck, lint, build, isolamento e as duas provas do outbox; o patch também aplica limpo sobre `bc955f4e` (head do #53 em 21/11) |
| Benchmark R61-B | 23 rodadas, integridade em todas; pico temporário 50/min: atual 8 min, 200 + proteção 1 min; 100/min temporário: atual 12 min, 200 + proteção 2 min; pane: 30,2 s com proteção; **handler travado segura o tick em qualquer configuração** (70 s) |
| Recomendação | opção B mantida; rollout em duas etapas (proteção com lote 50, depois lote 200) |
| GO | R61-B pronto do lado do #55; R61-C pronto para pedir depois do #53; nada mudou em produção |
| Integração | #53 `bc955f4e`: os mesmos 4 conflitos; pedido formal do R61-B postado no #53; #56 `fef8ec30`: os mesmos 9 (nenhum na central de ajuda; o #56 só reestiliza as páginas e não toca no `content.ts`); #57: 1; #28: 2; #59: 0 |

### Checkpoint de 20/11/2026 (tarde)

| Item | Estado |
| --- | --- |
| Contagem | **87 de 117** (sem mudança: R61 é risco e condição de liberação, não tarefa) |
| Evento sem consumidor | `scheduling.appointment.checked_in`: legítimo, "producer ahead" (F-14, desde 10/06), para o C14; nunca teve handler em nenhum PR; o worker o finaliza `skipped`, mas gasta 1 de cada 3 vagas do fluxo de conclusão |
| Proteção de tempo | `runOutboxOnce({ reserveUntil })`: cada vaga confere o prazo antes de reservar; handler iniciado nunca é abandonado; `skipUnhandledInBulk` finaliza em bloco os tipos sem handler, com os mesmos campos; os dois desligados por padrão; `outbox-budget-db.ts` 6/6 |
| Benchmark de decisão | 14 rodadas no runner, integridade conferida em todas; regime de 50/min por 15 min: atual cresce 106/min (atraso de 33 min), 150 cresce 18/min, 200 e as proteções ficam com fila zero; 100/min: nenhuma configuração sustenta; pane: 60,5 s (atual), 73,3 s (200), **30,5 s (200 + proteção)** |
| Recomendação | **opção B**: lote 200 com prazo de reserva de 30 s e descarte em bloco; capacidade sustentada de cerca de 83 atendimentos/min (hoje cerca de 15) |
| GO | R61-A cumprido em ambiente sintético; R61-B (revisão com o #53) preparada; R61-C, D e E pendentes; nada mudou em produção |
| Decisões | fichas consolidadas (`decisoes-pendentes.md`), S1–S9 com os 10 campos (`perfil-seguranca-s1-s9.md`), B5 com os campos da homologação real e os cenários H22–H26 |
| Segurança | Snyk e Semgrep do PR: **PASS** em `25ebb691` (o relatório anterior dizia "NOT RUN" por olhar só os workflows; são integrações externas do PR); auditoria de dependências PASS sem exceção |
| Integração | #53 `8878a8ed`: 4 conflitos (inventário, journal, listas do `arch-db-check` e do `local-build`); #56 `884cc42d`: os mesmos 9; #57: 1 de documentação; #28: 2; #59: 0 |
| CI | `ed2fd056`: CI, provas sintéticas e benchmark verdes |

### Checkpoint de 20/11/2026 (madrugada)

| Item | Estado |
| --- | --- |
| Concluídas | P15.1 (86 → **87 de 117**) |
| Testado, sem contar | P9.4: envio pelo conector com recibo conferido, contra o stub (7/7); falta o recibo real (B5) |
| Outbox (R61) | causa: capacidade = lote × 1/min (3 eventos de cron por conclusão; 1 sem consumidor); benchmark no runner, 25 rodadas, integridade conferida: pico 8/3/2/1 min com lote 50/100/150/200; tick 1 a 14 s; pane de consumidor passa de 60 s já com 50. Proposta: `OUTBOX_BATCH_SIZE=200` com operação controlada; **sem GO, produção intocada** |
| P14.4 | mantida pelo próprio critério ("metas cumpridas ou desvio registrado", desde 10/11); o desvio virou R61 e condição de liberação |
| Segurança | destino do conector só público (IP conferido na conexão; rebinding e IP interno recusados); exceção do picomatch removida (advisory retirado pelo GitHub em 18/11); critérios pós-S1–S8 prontos; sem achado crítico |
| Integração | #56 (`122b6286`): os mesmos 9 conflitos, nenhum novo; #57: 1 conflito só em `docs/adr/README.md`; #53 (`837709ff`) põe a reconciliação AbacatePay na mesma invocação do cron do outbox (considerado na proposta); #28 parado desde 08/10 (P11.2 segue bloqueada); #59 intocado |
| CI | `4838c96b`: CI, provas sintéticas e benchmark verdes |
| Migrations | nenhuma; DEV 167 (0166); próxima livre 0167 |

### Checkpoint de 19/11/2026 (madrugada)

| Item | Estado |
| --- | --- |
| Concluídas | P6.5 (teto "Testado"), P12.5 (alcance sem operadora) e P14.4 (6 metas cumpridas, 1 desvio registrado) (83 → **86 de 117**) |
| Provas novas | adaptador SOAP 18/18 contra o stub (as 7 operações com o XSD do webservice dos dois lados; recusa de negócio, `tissFault`, tempo, circuito, resposta adulterada, DTD, login grande, outra operadora); conectores 29/29; TISS 553; credenciais 6/6 em Postgres 17 (novo passo no job sintético) |
| Achado do XSD | as consultas novas nasceram com `nomeContratado`/`nomeBeneficiario`, retirados na 4.00.00; a recusa da elegibilidade é só `codigoGlosa` e a situação do protocolo traz número e erro dentro do lote: corrigido antes do commit, provado pelo próprio XSD |
| Documentação (P15.1) | PARCIAL: runbooks, domínio e known-limitations prontos; falta a central de ajuda ao usuário |
| Desempenho (P14.4) | H.2 medida: conclusão → guia p95 133 ms no pico (Preview p95 16,4 s); PDF 538 ms; XML de 100 guias 106 ms e 149 MB; demonstrativo de 1.000 guias 149 ms; lista de 10 mil guias p95 23 ms; TUSS 22 em 362 ms. **Desvio:** fila do outbox no pico com o lote de produção (pior atraso 7 min; 1 min com lote 200) |
| R54 | PARTIAL — PROVIDER TIMING BLOCKED: o Asaas recusou o parcial de R$ 4,00 três vezes (18/11 23h59; 19/11 00h06 e 09h01 de Brasília), sempre sem efeito; próxima tentativa única na segunda 23/11, a partir das 09h00 (20/11 é feriado); se recusar de novo, pergunta ao suporte do Asaas (fundador) |
| CI | `1d2b7b07` falhou só no inventário (leituras de ambiente da fixture `setup-r54`); corrigido em `49e15444` |
| Migrations | nenhuma; DEV 167 (0166); próxima livre 0167 |

### Checkpoint de 18/11/2026 (2º ciclo)

| Item | Estado |
| --- | --- |
| Concluídas | P9.10, P5.1 (81 → **83 de 117**) |
| Parciais | P4.7 (séries e consumo prontos; importação depende de decisão), P15.5 (sem achado crítico; reexecutar depois de S1–S8) |
| Achado corrigido | guia de Consulta ligava a autorização sem conferir nem consumir a quantidade (série inteira sob uma autorização de 1 unidade); provado por mutação |
| Provas novas | relatório 4/4 e Preview 5/5; estados da cobertura 3/3; série com autorização 4/4; fixtures antigas atualizadas para gravar a autorização com o item, como o app |
| CI | o typecheck do projeto passou do teto padrão do Node (~2 GB) no runner: o passo ganhou 4 GB (mesma checagem) |
| Integração | #56 em `afaaf5cb`: os mesmos 9 conflitos; arquivos compartilhados preservados; #57 em `93a79601` (contrato da P1.13 inalterado); picomatch sem correção (até 4.0.7, atualizado em 18/11) |
| Classe C | P9.4, P12.5 seguem na P6.5; P11.2 na P11.1 (#28); P14.3 avança (P9.10 no Preview); P14.5 e P15.2 no fim |
| Migrations | nenhuma; DEV 167 (0166); próxima livre 0167 |

### Checkpoint de 18/11/2026

| Item | Estado |
| --- | --- |
| Concluídas | P0.10, P1.14, P4.2, P12.4 (77 → **81 de 117**) |
| Achados corrigidos | leitura do XML do pedido de cancelamento sem trilha (P12.4); sincronização dos avisos sem trava por clínica (impasse e lote dividido possíveis em execuções sobrepostas, fechado antes de acontecer); a tela da solicitação SP/SADT oferecia à recepção o link do XML guardado que a rota recusa pela D-5 (achado do E2E; agora só quem vê o faturamento recebe o link, sem ampliar acesso) |
| Concorrência da manutenção | 6/6 em Postgres descartável (`health-insurance-maintenance-concurrency-db.ts`), no job sintético |
| P1.13 | contrato do backend pronto e provado (6/6 + 7); painel e e2e ficam com o #57 |
| SP/SADT no Preview | **10/10** com navegador remoto (`convenios-sadt-preview.spec.ts`; fase 1 run 44230107145 em `ba23b2d0`: recepção registra e confere, médica solicitante informa a indicação cifrada, outra médica recebe 404 e a action dela é recusada, PDF do pedido aberto e XML no XSD só para quem vê o faturamento, resposta sintética da operadora 8 de 10 com senha, três sessões ligadas, financeiro e outra clínica recusados, sem sessão vai ao login; fase 2 run 44231387176 em `0f69fb59`, depois de concluir as sessões pelo caminho real no DEV: uma guia SP/SADT com as 3 sessões, conferida, aprovada, lote SP/SADT, XML com `guiaSP-SADT` 4.03.00, envio e protocolo; recepção sem controles de faturamento). Achado corrigido no caminho: o link do XML guardado aparecia para a recepção. Nada transmitido a operadora (evidência `evidence/tiss-ciclo-2026-11-18/`) |
| Integração | #56 em `70dd5058`: os mesmos 9 conflitos, nenhum novo (handoff-ui.md §15); picomatch (GHSA-fc5q-39xc-vjpf) ainda sem versão corrigida (afeta até 4.0.7, a última publicada): exceção mantida |
| Migrations | nenhuma nova; DEV segue com 167 (última 0166); próxima livre 0167 |
| Bloqueios | R54 (pagamento humano no checkout); P12.6 (credencial do provedor); P1.13 (painel do #57); B5, B6, B7, B10 |

### Classificação das 40 tarefas restantes (18/11/2026)

Classes: **A** implementável agora · **B** implementada, falta teste/homologação · **C** depois de outra tarefa interna · **D** depende de outro PR ou agente · **E** depende de decisão ou participação humana · **F** depende de produção ou de operadora real. Uma tarefa bloqueada não bloqueia as independentes.

| ID | Tarefa (do plano) | Classe | Estado no código e evidência | O que falta | Próxima ação |
| --- | --- | --- | --- | --- | --- |
| P0.10 | infraestrutura do corpus de validação | B | `tiss/corpus/*` + `scripts/tiss/corpus/generate.ts`: cenário = dados + expectativa, gerador e validador reais, manifesto com SHA | nada | **Concluída 18/11**: `corpus.test.ts` + `corpus-c2.test.ts` 228/228 (3 SKIPs históricos), o código regenera manifesto e arquivos byte a byte |
| P1.13 | flag por clínica + interruptor e disponibilidade comercial na plataforma | D | banco (0144, 0151, 0164) e telas provados; **contrato do backend novo**: `platform.ts` (super admin com AAL2, disponibilidade `convenios.available`, D24, trilha da clínica e `super_admin_actions`), prova 6/6, 7 unitários | o painel no console do #57 e o e2e | PARCIAL; handoff ao #57 (handoff-ui.md §15) |
| P1.14 | inventário de segurança das superfícies novas | B | `security:inventory --check` verde; 88 superfícies de Convênios, todas com guarda de sessão (`session` ou `session-resource-gate`) | nada (gate contínuo na CI) | **Concluída 18/11** |
| P2.5 | configurações por operadora (conector, credenciais) | F | regras, credenciais cifradas e contrato do conector feitos e testados | checklist C1–C10 com operadora real | aguarda B5 |
| P3.3 | pendências pré-consulta na agenda do dia | D | `/convenios/atendimentos` validado no Preview | o selo na própria agenda (tela do #56) | depois do rebase da UI |
| P4.2 | valor do contrato; `absorb_fees`; sem método comercial | B | entregue com a P4.1 (13/11): schema recusa preço por meio e valor ajustado no convênio, guarda do core, CHECK 0108, valor do contrato na cobertura (`coverage-service`) | nada | **Concluída 18/11**: `billing-mode-schema.test.ts` + `appointment-financial-plan.test.ts` 9/9; Preview com a P4.1 |
| P4.7 | séries recorrentes e importação com convênio | A | recorrência com convênio já registra a cobertura de cada ocorrência (P4.1) | ligar a série inteira à autorização; importação de agenda com convênio (hoje só particular) | implementar com prova de consumo da autorização |
| P5.1 | estados administrativos da cobertura | B | estados e pendências existem (`coverage-service`, P1.6/P3) | prova explícita de que nenhum estado bloqueia o atendimento clínico | harness dirigido |
| P5.2 | resumo administrativo na agenda e no consultório | D | dados prontos (P5.1) | as duas telas são do #56 | depois do rebase da UI |
| P6.5 | `TissSoapAdapter` genérico contra stub com XSD | A | porta do conector e adaptador manual (P6.4) | **concluída em 19/11 no teto "Testado"** | homologação por operadora (B5) |
| P8.4 | itens executados adicionais (consultório e guia) | B | modelo SP/SADT pronto; **22/11:** parte da guia feita (0167 candidata, 14/14, painel e ações) | a decisão P8.4-r, a 0167 no DEV (D23) e o registro no consultório (tela do #56) | E2E da conferência depois da 0167 no DEV |
| P9.4 | envio pelo conector com recibo real | C | registro manual completo (0150); **conector: envio, recibo e registro implementados e testados contra o stub (7/7, 20/11)** | recibo real de uma operadora homologada (B5) | teto "Testado" |
| P9.10 | relatórios por operadora e período + CSV | A | dados no livro (P9.8) | consultas, tela e exportação | implementar |
| P10.6 | Caixa e relatórios separam paciente × operadora | D | análise com a UI feita (§9.4) | 19 arquivos em comum com o #56 | depois do rebase da UI |
| P11.1 | agente de IA: opções de convênio no agendamento | D | — | frente do agente (PR #28) | coordenar |
| P11.2 | jornadas do agente com convênio | C | — | depende da P11.1 | — |
| P12.3 | LGPD: exportação, anonimização, retenção | E | parte técnica da P12.13 | decisão B6 (prazos legais) | fundador/jurídico |
| P12.4 | auditoria completa (100% das actions) | A | **feita 18/11**: `audit-coverage.test.ts` segue cada action e rota de download até o `logAudit`, com exceções nominais e motivo | nada | **Concluída 18/11** (achado corrigido: leitura do XML do cancelamento sem trilha) |
| P12.5 | credenciais de operadora (acesso só pelo adaptador) | C | cifra, rotação, revogação, sem log (5/5 + 7); **leitura só no adaptador SOAP, 6/6 (19/11)** | — | concluída no alcance sem operadora |
| P12.6 | observabilidade: alerta disparando em teste | E | métricas, buscas salvas, Sentry com `flow`; manutenção com **concorrência provada 6/6** | regra de alerta no provedor e o disparo | credencial do provedor (fundador) |
| P12.8 | aderência ao componente de segurança da ANS | E | análise e matriz prontas | decisões S1–S9 (B10) | fundador |
| P12.9 | perfil de segurança TISS ligado | E | políticas preparadas | S1–S4 | fundador |
| P12.10 | auditoria imutável 180 dias | E | — | S5 | fundador |
| P12.11 | identificação do software nas telas e PDFs | D | — | branch de UI (#56) | depois do rebase |
| P12.12 | login: último acesso, fail-safe sem Upstash | E | — | S8 | fundador |
| P12.13 | exclusão LGPD de paciente com guia | E | técnico feito e provado | B6 (prazo, descarte, texto ao titular) | fundador/jurídico |
| P12.15 | D24 nos fluxos do #53 | D | central de direitos no #53 | conferência no #53 | agente do #53 |
| P13.5 | Validador C (Windows) | E | substituto .NET 38/38 | instalação não autorizada (B7) | fundador |
| P13.6 | ciclo de divergências dos validadores | F | A e B classificados | operadora piloto (B5) e camada C (B7) | aguarda B5/B7 |
| P14.3 | E2E na Preview de todas as jornadas | C | matriz I.2, P6.3, P7.5, P4.x, P3.2 e **SP/SADT (18/11)** no Preview | jornadas da P11 e do consultório | depois de P11/#56 |
| P14.4 | desempenho com números reais (H.2) | A | — | **concluída em 19/11 pelo critério "metas cumpridas ou desvio registrado"** (critério do plano desde 10/11, `54e10039`); o desvio do pico virou o risco R61 e condição de liberação; benchmark de capacidade no runner (20/11) | GO de `OUTBOX_BATCH_SIZE=200` |
| P14.5 | gates completos | C | CI verde a cada SHA | só no fim | último passo |
| P15.1 | documentação e runbooks operacionais | A | runbooks, domínio, known-limitations (19/11) e **ajuda ao usuário na central existente** (20/11: 5 tópicos em `documentacao/content.ts`, testes 18/18; handoff §17 ao #56) | — | **concluída (20/11)** |
| P15.2 | homologação interna por perfil | C | — | depende da P14.3 | — |
| P15.3 | homologação com operadora: Consulta | F | roteiro H1–H12 pronto | operadora (B5) | — |
| P15.4 | homologação com operadora: SP/SADT | F | idem | operadora (B5) | — |
| P15.5 | revisão de segurança (checklist + `/security-review`) | A | auditorias parciais (leituras privilegiadas, isolamento, actions) | a revisão completa | executar |
| P15.6 | revisão financeira com o fundador | E | conciliações provadas | sessão com o fundador | fundador |
| P15.8 | prontidão de release + piloto por flag | E | contrato da P1.13 pronto para o piloto | aprovação humana | fundador |
| P15.9 | monitoramento pós-implantação | F | — | depende da P15.8 | — |

Resumo: concluídas neste ciclo **P0.10, P1.14, P4.2, P12.4** (4); A restantes **6** (P4.7, P6.5, P9.10, P14.4, P15.1, P15.5); B **1** (P5.1); C **6**; D **8**; E **10**; F **5**.

### Checkpoint de 17/11/2026

| Item | Estado |
| --- | --- |
| E2E no Preview | navegador remoto no runner padrão do GitHub (`convenios-preview-e2e.yml`, só segredos do Preview/DEV, sem trace nem screenshot). Matriz I.2 **13/13**, exceções individuais **3/3**, P6.3 **4/4** (+ celular), P7.5 **5/5** |
| Achados corrigidos | carteirinhas mostravam pacientes de outra profissional a quem não tem visão ampla (D-3); a substituta nascia sem o recibo 1 pela action direta e uma chave reaproveitada devolvia a substituta de outra guia (P7.5); gatilhos da 0166 sem `SECURITY DEFINER` (pego pela prova sintética) |
| Migrations | **DEV 167** (última 0166, 17/11 23:11 UTC, pós-voo 7/7). Próxima livre: 0167 (a candidata 0165 do #59 está fora do journal e precisa ser renumerada na autorização dela) |
| D-5 | fases 2 e 3 concluídas e validadas no Preview: botão "Via para assinatura", rota auditada, carteirinha mascarada; PDF completo e XML só para quem vê faturamento |
| P6.6 | avisos entregues por e-mail a quem opera Convênios (prova no DEV pelo caminho real) e na tela |
| Bloqueios | R54 (pagamento humano no checkout); P12.6 (credencial do provedor de alertas); P1.13 (painel de plataforma, coordenação com o #57) |
| Progresso | **77 de 117 (65,8%)**, faltam 40 |

### Checkpoint de 16/11/2026 (fim do dia)

| Item | Estado |
| --- | --- |
| HEAD | código `794948ec` (D-5 fase 1) sobre `af170f39` (P6.3); PR #55 **draft**, sem merge |
| CI | verdes: `4346653c`, `e6803a8d`, `21c46981`. Vermelha em `36b66bf0`: o gate permanente das leituras privilegiadas pegou a leitura nova da manutenção (corrigido com a auditoria §4 e a prova). `af170f39` e o HEAD: ver o PR |
| Provas sintéticas (43908184912, `af170f39`) | 0162 12/12; escopo I.2 6/6; P7.5 9/9; manutenção 6/6; comprovante em partes 4/4; interruptor 4/4; gatilhos do módulo (0164) 9/9; SP/SADT 12; repasse 23 |
| Migrations | **DEV 166** (última 0165): 0162 (03:12 UTC, 14/14), 0163 + 0164 (07:24, 12/12), 0165 (07:55, 8/8), cada uma com pré-voo, backup, dry-run, observador de locks (0 sessão esperando) e pós-voo (coordenação §23). **Próxima livre: 0166.** Produção intocada |
| Matriz I.2 | D-1 a D-8 aprovadas; P1.12-b no código; **validação no Preview não executada** |
| Financeiro | revisão humana do repasse (0163): com revisão aberta, pagar e autorizar são recusados; "ciente" com saldo é recusado; segregação e limiar de risco bloqueiam o mesmo usuário. Backfill: 0 casos no DEV, nada executado |
| D-5 | fase 1 feita (via de atendimento sem valores, leitura auditada `via_atendimento`, sem rota nem botão); carteirinha mascarada por padrão, à espera da decisão dos campos |
| Integrações | R54 no Sandbox **BLOCKED**: o roteiro exige que uma pessoa pague no checkout do Sandbox (reCAPTCHA; o agente não contorna captcha) e a autorização na frase do passo 0 de homologacao-r54-sandbox.md; nada criado no Asaas. Nenhuma operadora real |
| Progresso | **73 de 117 (62,4%)**, faltam 44; **P7.5 entrou** |
| Próximo passo exato | ver "Próxima ação exata" acima |

### Checkpoint de 16/11/2026 (pós-validação da 0162)

| Item | Estado |
| --- | --- |
| HEAD | código `b1595fae` (base `c62ee5b0`); **CI 43789296999 verde**: 670 arquivos, **7.222 testes aprovados**, 3 SKIPs históricos do corpus; E2E público 8 aprovados e 2 SKIPs históricos (Turnstile sem chave no ambiente do CI, `public-surface.spec.ts`, iguais aos da 43775585944); ADR advisory 43789297011 verde. O `48dccbf5` intermediário ficou vermelho (inventário desatualizado pelo harness novo), corrigido no `b1595fae` |
| Provas sintéticas (43789292567, `b1595fae`) | gatilhos do módulo (candidata sem número) **9/9**; repasse **14/14** (inclui a 14 nova: não regressão do cancelamento e a lacuna medida); 0162 12/12, SP/SADT 12/12 e interruptor 4/4 sem mudança (rodam porque o job roda inteiro). Na 1ª execução da candidata (43785054810) as provas 1–6 passaram e a 7 falhou por defeito do harness (linha de restauração incompleta para o CHECK em modo replica), corrigido sem mudar o critério. Evidência: `evidence/tiss-ciclo-2026-11-16/actions-43789292567-provas-sinteticas.txt`. Não equivalem ao DEV nem a produção |
| Migrations | DEV 162 (última 0161), sem mudança. **0162 DEV APPLICATION — NOT AUTHORIZED.** Candidatas sem número: gatilhos do módulo (SQL + prova) e revisão do repasse (só contrato) |
| SKIPs | 3, os históricos do corpus; nenhum novo (o spec E2E novo é de Preview e a CI só roda o `public-surface.spec.ts`) |
| Progresso | **72 de 117 (61,5%)**, faltam 45; nenhuma tarefa nova cumpriu o critério completo |

### Checkpoint de 15/11/2026 (noite, 2ª rodada)

| Item | Estado |
| --- | --- |
| HEAD | ver o registro M de 15/11 (noite, 2ª rodada); CI verde em `7dee0df8` (43775585944: 667 arquivos, 7.185 testes, 3 SKIPs preexistentes) |
| Infraestrutura | notebook só para desenvolvimento leve (decisão definitiva). Provas de banco no job `.github/workflows/convenios-synthetic-db.yml`: Postgres descartável no runner, sem segredo, só `contents: read`, token retirado antes da instalação, sem artefato, dados sintéticos; gatilho `push` com filtro de caminhos |
| Provas sintéticas (43775580281, `7dee0df8`) | 0162 **12/12**; SP/SADT **12/12** (inclui a 11: indicação clínica × trial e suspensão no meio da sessão, outra clínica, clínica adulterada, id inexistente, concorrência, regularização); repasse **13/13** (inclui a 13: cancelamento com repasse autorizado e pago); interruptor do módulo **4/4**. Não equivalem ao DEV nem a produção |
| Migrations | DEV 162 (última 0161), sem mudança. **0162 SYNTHETIC REHEARSAL — PASS; 0162 DEV APPLICATION — NOT AUTHORIZED** |
| SKIPs | 3, todos em `tiss/corpus/corpus.test.ts`: as checagens de bytes (hash do epílogo, codificação, ausência de CID) do cenário `B-consulta-nome-fora-do-latin1`, que por desenho não gera arquivo (o gerador recusa nome fora do ISO-8859-1; a recusa é testada). Nenhum novo |
| Progresso | **72 de 117 (61,5%)**, faltam 45 (P8.6 entrou) |

### Checkpoint de 15/11/2026 (noite)

| Item | Estado |
| --- | --- |
| HEAD | base `50319d2f` (CI 43750195358 verde); o SHA deste ciclo está no registro M de 15/11 (noite) |
| Máquina | reservada ao AbacatePay (o titular pausou TISS e UI). Neste ciclo: nada de Chromium, Playwright, servidor Next, build, suíte completa nem Postgres de restauração; só leitura de código, uma sonda só leitura no DEV (contagens), 3 arquivos de unitários em série e um typecheck restrito |
| Migrations | DEV **162** (última 0161), sem mudança. **0162 candidata** fora do journal (`docs/convenios/migrations/0162_hi_permission_matrix.candidate.sql`): só inserções (5 códigos, pacotes, herança de overrides R1–R4); não muda `effective_permissions_v` nem o hook; **não aplicada**, ensaio pendente |
| P1.12 | matriz I.2 completa por operação (`matriz-permissoes-i2.md`), compatibilidade e 8 decisões; pedido no §20 da coordenação. **Não concluída**. 16/11: proposta final consolidada (matriz §10: escolha, impacto por papel, risco, dependência, testes e decisão por item; D-4 com valores ocultos por padrão; D-5 em 3 fases); nenhuma escolha recomendada muda a 0162; pedido curto da aplicação no DEV no §22 da coordenação |
| P12.2 | parcial (depende da P1.12); exceção da indicação clínica analisada: controles próprios completos (sessão, clínica, permissão por tipo, só a solicitante, estado, versão, cifra, auditoria sem o texto), **faltava o D24 → corrigido**. 16/11: a aprovação de guia em `audit_events` é a transição efetiva `reviewed → approved`, que no domínio é a própria emissão (um só caminho: `approveGuideAction` → `approveConsultaGuide`); só grava se a transição ocorrer (estado e versão conferidos), nunca numa segunda chamada; leva usuário, clínica, guia, revisão e hash do snapshot, com a hora do banco. Continua parcial: a matriz e os portões efetivos dependem da decisão |
| Segurança D24 | (1) indicação clínica SP/SADT editável com a assinatura parada → `setClinicalIndicationInTx` recusa (prova de banco escrita, execução pendente); (2) negativa comercial sem rastro → métrica `premium.denied` (6 unitários verdes) |
| Cancelamento com a clínica suspensa | parecer verificado (handoff-ui.md §10.2): sem livro, cobrança, webhook, outbox nem operadora; efeito indireto só no repasse (devido negativo, sem mover dinheiro). Recomendação: manter. Nada alterado |
| Middleware (S-02) | diagnóstico único com a UI (handoff-ui.md §10.3), recomendação A em PR separado da plataforma. Não alterado |
| Progresso | **71 de 117 (60,7%)**, faltam 46 (nenhuma tarefa nova cumpriu critério neste ciclo) |

### Checkpoint de 15/11/2026 (tarde)

| Item | Estado |
| --- | --- |
| HEAD | ver o registro M de 15/11 (tarde); base `5ed630af` |
| CI | ver o registro M de 15/11 (tarde) |
| Migrations | DEV **162** linhas, conferido só leitura às ~14h30: última = 0161 (hash `acd23a73…`, igual ao pino). **Nenhuma migration nova.** Gate B do AbacatePay = 0136–0159 (24); 0160 e 0161 ficam fora dele (coordenacao-migrations.md §19) |
| Preview | regressões complementares (`e2e/convenios-guide-states-preview.spec.ts`): **12/12** no `a87fbded` numa única execução (4,4 min, 4 logins): prova DEV; axe no painel (0 violações fechado, aberto e no celular), teclado e foco; trial e clínica suspensa no meio da sessão (recusa legível; recarregada, sem ajustar/conferir/aprovar); sessão expirada → "Sua sessão terminou" e /login; código adulterado → mensagem em português; duplo clique e segunda aba (no banco: 1 ajuste, 1 conferência, 1 emissão, revisão 1; a aba desatualizada lê "Esta guia já foi aprovada e emitida (etapa: Aprovada)…" e, atualizada, mostra Aprovada); pendência real (carteirinha vencida) sem conferir; recepção e gestora de outra clínica chamando a server action diretamente → recusadas sem detalhe interno; acesso desativado → mensagem própria e /login; controle positivo (a guia que recebeu todas as recusas seguia com versão 1 e sem ajuste; depois salvou). As rodadas anteriores acharam **2 defeitos** (sessão expirada caía em "Algo deu errado", por duas causas) e **1 ocorrência do R51** |
| Acessibilidade | foco ao abrir/fechar, recusa com `role="alert"`, dica ligada ao campo (unitários 4/4); axe WCAG 2.0/2.1/2.2 A/AA no painel: painel **0 violações** (fechado, aberto, celular); página inteira: só `color-contrast` do selo âmbar do design system (4,44:1), registrado sem reprovar até o rebase com a UI (handoff-ui.md §9.8); leitor de tela real: **não testado** (sem NVDA/VoiceOver nesta máquina; não se declara conformidade WCAG 2.2 AA) |
| Segurança | **achado e corrigido:** conferir e devolver guia passavam com a clínica suspensa (o gatilho de `hi_guides` só barra INSERT); agora o servidor recusa (D24) e a tela não oferece o botão |
| P6.1 / P6.4 | P6.1: harness 12/12 + 7 unitários; P6.4: 8 unitários. Contagem: **P6.1 e P6.4 contabilizadas** (critérios do plano: unitários e integração; manual padrão e completo) |
| UI | handoff-ui.md §9 (menu, ficha, painel, Caixa UX-015 só texto, 19 arquivos em comum, título do PanelCard); a UI usou a máquina 13h–14h35 (Preview `a15891e9`, payout-review) e estourou o limite de login por IP: nada de login aqui antes de ~14h50 |
| Progresso | **71 de 117 (60,7%)**, faltam 46 (P6.1 e P6.4 entraram) |

### Checkpoint de 15/11/2026 (manhã)

| Item | Estado |
| --- | --- |
| HEAD | `c5fce3fa` (`feat/convenios-tiss-20261110`); PR #55 **draft**, sem merge |
| CI | 43711988363 verde no `2273f96d`; 43714907677 verde no `c5fce3fa` |
| Migrations | DEV **162** linhas: a 0161 foi aplicada às 08h46 só no DEV, com a autorização específica do fundador (coordenacao-migrations.md §18) e fixada no manifesto. Produção intocada; o pré-voo do ledger de produção espera `pending=26` e não foi executado. Próxima migration TISS: 0162 (`when` > 1795209773857) |
| Backup | DEV: `pg_dump` (estrutura, 41 tabelas `hi_*` + `clinics`, ledger) com restauração ensaiada. Gerenciado do Supabase: ativado (informado), garantias técnicas a verificar no painel (§14) |
| Jornada E2E | **25/25** no Preview `2273f96d` (16,7 min, clínica zerada `e2e-hi-config-mwhsfwe1`, marca `SJG1Z`) + etapa do histórico 1/1 no `c5fce3fa` |
| P4.6 | **concluída**: DEV, serviço, tela, emissão (XML do lote), concorrência, permissões, auditoria, E2E e evidência |
| P14.2 | validada na tela: duas aprovações no mesmo instante no Preview → uma emite, a outra lê "Esta guia já foi aprovada e emitida (etapa: Aprovada). Atualize a página…"; um único "Conferida → Aprovada" |
| Progresso | **69 de 117 (59,0%)** |
| Coordenação | UI: janela de 15 min às 08h00 (sonda do Caixa), máquina devolvida às 08h07; handoff-ui.md §4.2 com rotas, estados × papéis, mensagens e testes. A sessão da UI encerrou antes do aviso final: as referências ficam no handoff |
| Próximo passo exato | ver "Próxima ação exata" acima |

## Protocolo de Retomada

1. Ler este documento inteiro, em especial ESTADO ATUAL, L e o fim de M.
2. Conferir o repositório:
   ```bash
   git -C C:/dev/Qoro_convenios_tiss_20261110 --literal-pathspecs status --short
   git -C C:/dev/Qoro_convenios_tiss_20261110 --literal-pathspecs log --oneline -15
   git -C C:/dev/Qoro_convenios_tiss_20261110 --literal-pathspecs fetch -q origin
   gh pr view 53 --json state,mergedAt
   ```
3. Para cada tarefa **Concluído**, reabrir a evidência (arquivo, teste e saída) e rodar o teste. Se não bater, rebaixar a tarefa para **Em execução** e registrar no Registro.
4. Conferir os bloqueios de L.2 e as decisões de L.1.
5. Conferir a numeração de migrations (E.5) antes de criar qualquer uma.
6. Escolher a próxima tarefa (E.6) e anotá-la em ESTADO ATUAL antes de começar.

---

## A. Visão geral, escopo e definição de pronto

### A.1 Problema e objetivo

Clínicas que atendem por plano de saúde precisam faturar às operadoras no Padrão TISS da ANS, acompanhar autorizações, glosas e pagamentos, e conciliar o que receberam. Hoje o Qoro não faz nada disso.

**Objetivo:** um módulo de convênios **definitivo**. A clínica atende por convênio, gera as guias corretas automaticamente, fatura, acompanha recebimentos e glosas e opera o financeiro com segurança e o mínimo de retrabalho.

**Princípio:** o médico atende, o Qoro organiza, a recepção confere, o financeiro fatura. A guia é consequência do atendimento.

### A.2 O que mudou da rev.1 para a rev.2

| rev.1 (MVP) | rev.2 (produção) |
| --- | --- |
| só Guia de Consulta | Consulta **e SP/SADT** (solicitação e execução, vários itens, autorização e senha) |
| autorização só "informada" na cobertura | **processo de autorização completo**: solicitação, número, senha, validade, comprovantes, vínculo com itens e guias, porta para conector de operadora |
| glosa e pagamento só registrados à mão | **ciclo de glosa com 6 estados**, recurso de glosa (XML oficial), **importação de demonstrativos XML**, pagamentos parciais e integrais, conciliação |
| coparticipação só configurável | **ciclo completo**: estimar, conferir, confirmar, cobrar (Asaas quando autorizado), pagar, estornar e ajustar |
| repasse "investigar depois" | investigação feita (B.9) e **elegibilidade de repasse por recebimento da operadora** |
| validação só por XSD interno | **validação em três camadas**: ANS, validador interno e três validadores externos independentes, com matriz e evidência |
| homologação como pendência solta | **fase própria de homologação e publicação**, com estados de maturidade |
| 58 tarefas | **109 tarefas** (P0–P15) com mapa para os IDs antigos (D.0) |

### A.3 Matriz de escopo de guias e mensagens TISS (D13)

Avaliada contra o que o Qoro atende hoje: clínica ambulatorial (consultas, sessões, procedimentos de consultório, solicitação de exames). **Não há internação nem odontologia no produto.**

| Guia ou mensagem TISS 4.03.00 | Uso no Padrão | Decisão | Justificativa |
| --- | --- | --- | --- |
| **Guia de Consulta** (`ctm_consultaGuia`) | cobrança de consulta eletiva (item 62.1) | **Suportada integralmente** | núcleo do atendimento |
| **Guia SP/SADT, cobrança** (`ctm_sp-sadtGuia`) | cobrança de procedimentos, exames e terapias em paciente não internado (62.6–62.8) | **Suportada integralmente para itens da tabela 22** (procedimentos e eventos): vários itens, quantidades, valores, solicitante, executante, autorização e senha, guia principal | sessões (psicoterapia e outras terapias), procedimentos de consultório e exames feitos na clínica |
| **Guia SP/SADT, solicitação** (impressa; eletrônica via `solicitacaoProcedimento`) | solicitação de autorização de exames e procedimentos (62.3–62.4) | **Suportada:** PDF oficial, solicitação manual rastreável e mensagem eletrônica só via conector (P6.5) | o médico pede exames, e o paciente ou a clínica precisam da guia |
| SP/SADT **Outras despesas** (`ct_outrasDespesas`, tabelas 18/19/20) | materiais, medicamentos, taxas e gases | **Fora desta versão, declarado na UI e na documentação** | o público atual (psiquiatria e consultório) não fatura materiais; a tabela 19 tem mais de 200 MB. Reavaliar com demanda real (D13) |
| Guia de Honorários (`ctm_honorarioIndividualGuia`) | honorários vinculados a internação | **Não se aplica** | o Qoro não tem internação |
| Resumo de Internação, Solicitação de Internação, Prorrogação, Comunicação de Internação | internação | **Não se aplica** | idem |
| Guia Odontológica e anexos odonto | odontologia | **Não se aplica** | sem módulo odontológico |
| Anexos de Quimioterapia, Radioterapia e OPME | oncologia, cirurgia | **Não se aplica** | fora do público |
| **Lote de guias** (`loteGuias`) | envio de cobrança | **Suportado** (Consulta e SP/SADT) | — |
| **Recurso de glosa** (`recursoGlosa`, `ct_guiaRecursoLote`) | contestação | **Suportado** (XML validado + registro manual) | requisito de glosa |
| **Demonstrativos** (`demonstrativoAnaliseConta`, `demonstrativoPagamento`) | retorno da operadora | **Suportado: importação de arquivo XML** | a clínica baixa do portal da operadora |
| Elegibilidade, solicitação e status de autorização, envio de lote, status de protocolo e cancelamento de guia por **webservice** | troca eletrônica | **Porta implementada; conector genérico SOAP 4.03.00 testado contra stub. Homologado só com operadora real** (B5) | sem credencial de operadora não há homologação |

**Declaração de suporte:** o Qoro suporta **Guia de Consulta e Guia SP/SADT (procedimentos da tabela 22)**, lotes, recurso de glosa e importação de demonstrativos no Padrão TISS 4.03.00. **Não declarar suporte universal ao TISS.**

### A.4 Escopo funcional de produção

1. **Gestão de convênios:**
   - operadoras e registro ANS;
   - planos e categorias;
   - credenciamento da clínica e por profissional;
   - procedimentos aceitos e códigos TUSS;
   - tabelas contratuais com vigência, inclusive importação por planilha;
   - valores negociados;
   - regras de retorno;
   - coparticipação;
   - exigência de autorização;
   - identificação do prestador;
   - configurações por operadora;
   - histórico sem efeito retroativo.
2. **Pacientes:** várias carteirinhas por paciente, protegidas, com validade, histórico e preferencial, e pendências visíveis antes da consulta.
3. **Agendamento e WhatsApp:** particular ou convênio, respeitando:
   - profissional credenciado, plano e procedimento contratado;
   - agenda real;
   - carteirinha;
   - autorização;
   - coparticipação.

   A IA só usa convênios cadastrados e nunca promete cobertura, elegibilidade ou autorização.
4. **Prontuário integrado:** sem dado administrativo novo para o médico; CID nunca exigido nem enviado para faturamento; guias preparadas na conclusão, com conferência e aprovação.
5. **Guias:** Consulta e SP/SADT conforme A.3, cada uma com geração automática, validação, conferência, PDF no modelo oficial, XML e faturamento.
6. **Autorizações:**
   - solicitação administrativa;
   - número, senha, data e validade;
   - status, pendências, comprovantes e histórico;
   - vínculo com itens e guias;
   - conferência humana;
   - conector quando houver.

   Nunca simulada.
7. **Faturamento:**
   - guias, aprovação, lotes, XML, histórico de arquivos;
   - envio e protocolo;
   - retornos e demonstrativos;
   - glosas, recurso e contestação;
   - pagamentos parciais e integrais, ajustes, conciliação;
   - relatórios por operadora e período; indicadores de faturamento e inadimplência.
8. **Financeiro:**
   - recebível da operadora ligado à guia, criado na aprovação;
   - recebível do paciente preservado;
   - particular separado de convênio;
   - coparticipação com controle próprio;
   - nenhuma cobrança Asaas pelo valor cheio a paciente de convênio;
   - valores previsto, aprovado, faturado, glosado, recebido e pendente, separados.
9. **Coparticipação:** configuração contratual, estimativa, conferência, confirmação, cobrança pelo Asaas (quando autorizada e aplicável), pagamento, estorno e ajuste. Nunca cobra automaticamente valor que dependa de confirmação externa.
10. **Glosas:** informada, em análise, contestada, recurso apresentado, revertida e definitiva. Só a definitiva baixa no ledger. Tudo rastreável.
11. **Repasses:** calculado, elegível, autorizado, realizado e ajustes, respeitando a política configurada, sem antecipação indevida e sem mudar silenciosamente as regras atuais.
12. **Operação:**
   - feature flag por clínica e controle de plataforma;
   - disponibilidade comercial configurável, sem amarrar a plano;
   - observabilidade, alertas, reconciliação e recuperação;
   - documentação operacional.

### A.5 Rastreador de maturidade por capacidade

| Capacidade | Implementado | Testado | Validado | Homologado | Pronto | Publicado |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| Cadastro de convênios | — | — | — | n/a | — | — |
| Carteirinhas | — | — | — | n/a | — | — |
| Agendamento por convênio (recepção) | — | — | — | n/a | — | — |
| Agendamento por convênio (WhatsApp) | — | — | — | n/a | — | — |
| Autorizações (manual) | — | — | — | n/a | — | — |
| Autorizações (conector) | — | — | — | — | — | — |
| Guia de Consulta | parcial: modelo, XML e validador (sem montador, tela, PDF nem persistência) | parcial: unitários + corpus | parcial: XSD oficial, A e B (G.6) | — | — | — |
| Guia SP/SADT | parcial: modelo, XML e validador (idem) | parcial: unitários + corpus | parcial: XSD oficial, A e B (G.6) | — | — | — |
| Lotes e XML | parcial: lote, hash, verificação independente, codificação, regras de lote (sem numeração, persistência nem exportação) | parcial: unitários + corpus | parcial: XSD oficial, A e B (G.6) | — | — | — |
| Demonstrativos (importação) | — | — | — | — | — | — |
| Glosas e recurso | — | — | — | — | — | — |
| Coparticipação | — | — | — | n/a | — | — |
| Recebíveis e conciliação | — | — | — | n/a | — | — |
| Repasses de convênio | — | — | — | n/a | — | — |
| Observabilidade | — | — | — | n/a | — | — |

"Parcial" quer dizer: só o que está escrito na célula. Nenhuma capacidade passou de Validado parcial; "Homologado" e "Pronto" seguem vazios porque dependem de operadora (B5) e das demais camadas.

`n/a` em Homologado: não depende de operadora. Essas capacidades passam por homologação interna (P15.2).

### A.6 Premissas e restrições

- Reaproveitar a stack, os contextos, os chokepoints, a outbox, a auditoria, a criptografia, o PDF e o design system existentes (B).
- Migrations aditivas. Mudança de constraint só com teste rigoroso e registro (D3).
- Escrita em banco só em DEV/Preview. **Produção nunca sem autorização explícita.**
- CID nunca é pré-requisito nem alimenta guia.
- Versões TISS e TUSS em dados versionados, nunca em constantes espalhadas.
- O Qoro gera e valida os próprios XMLs **sem depender** de site de terceiros. Os validadores externos são só verificação cruzada.
- Dados de teste sempre sintéticos. Nada real vai a serviço externo.
- Clínicas sem convênio e fluxos particulares ficam idênticos.

### A.7 Definição de Pronto para Produção

Ver a [seção K](#k-definition-of-done-production-ready). Restrição de deploy não justifica entrega incompleta: tudo que puder ser implementado e comprovado nos ambientes autorizados deve ser concluído.

---

## B. Auditoria real do projeto

Feita em 10/11/2026 sobre `origin/main` `5620a098`. Atualizada na rev.2 (B.9 e B.11).

### B.1 Stack [VERIFICADO em `package.json`]

| Camada | Tecnologia |
| --- | --- |
| Runtime | Node 22.x, pnpm 11.17.0 |
| Aplicação | Next.js 15.5.28, React 19.2.6 |
| Banco | `drizzle-orm` 0.45.2 + `postgres` 3.4.5 (Supabase Postgres) |
| Autenticação | Supabase Auth (`@supabase/ssr` 0.10.3) |
| Validação | Zod ^4.6.6 |
| PDF | `@react-pdf/renderer` 4.5.1 |
| Interface | Tailwind v4, Radix, `lucide-react` |
| Observabilidade | Sentry |
| Rate limit | Upstash |
| Testes | Vitest 2.1 + happy-dom, Playwright |
| Arquitetura | `eslint-plugin-boundaries`, `madge` |
| `pdfjs-dist` | devDependency, útil para testar PDF |

### B.2 Organização [VERIFICADO]

Bounded contexts em `src/contexts/*`: `ai-agent`, `billing`, `clinical`, `feedback`, `financial`, `identity`, `messaging`, `onboarding`, `patient`, `payments`, `platform-admin`, `scheduling` e `tenancy`. Cada um tem `schema.ts`, `index.ts`/`api.ts` públicos e `internal/` privado. A infraestrutura fica em `src/lib`, as telas em `src/app/(app)/(shell)/…` e a documentação canônica em `docs/`, com ADRs até o 066.

### B.3 Banco e multi-tenancy [VERIFICADO em `docs/database/schema.md`, `src/lib/db`]

- RLS `ENABLE`+`FORCE` em toda tabela tenant-scoped.
- `withTenant(clinicId, fn, actorUserId?)` com `SET LOCAL ROLE authenticated` e GUCs.
- Pools `db`, `dbAdmin` e `dbWorker`.
- Dinheiro em `numeric(12,2)`, cálculo em centavos.
- Migrations append-only.
- **Numeração em 10/11/2026:**

  | Ref. | Última migration | Estado |
  | --- | --- | --- |
  | `origin/main` | 0135 | — |
  | PR #53 (billing) | 0142 | **aberto** |
  | branch de UI | 0136 | — |

  Primeiro número livre: **0143**, a reconferir a cada migration.

### B.4 Autenticação e autorização [VERIFICADO]

- Papéis: `owner`, `gestor`, `doctor`, `attendant`, `financial` e `super_admin`.
- Catálogo de permissões em `src/lib/auth/permissions.ts`.
- `effective_permissions_v` (migration 0133): bundle por papel mais overrides nos planos granulares.
- Permissão nova exige seed, bundles e incremento de `claims_version` (script `bump-role-claims`).
- Mutação via `idempotentMutation` (padrão) ou `auditedMutation` (exceção), em `src/lib/audit/mutation.ts`.

### B.5 Entidades reaproveitadas [VERIFICADO]

| Entidade | Arquivo | Campos relevantes |
| --- | --- | --- |
| `clinics` | `tenancy/schema.ts` | `cnpj_encrypted` (**não normalizado nem validado**), `cnes` nullable, `endereco`, `telefone`, `timezone` |
| `profiles` | `identity/schema.ts` | `nome`, `crm`, `crm_uf`, `especialidade`. **Sem CBO e sem conselho além de CRM.** |
| `patients` | `patient/schema.ts` | `nome`, `cpf_encrypted`/`cpf_hash`, `data_nascimento`. Sem nome social. |
| `procedures` | `scheduling/schema.ts` | catálogo da clínica com `codigo` em texto livre e `valor_padrao` |
| `appointments` | `scheduling/schema.ts` | um `procedure_id` por atendimento, `valor`, snapshots imutáveis, `deposit_status`, `pricing_policy_mode`, `commercial_*`, `recurrence_series_id` |
| `lancamentos` | `financial/schema.ts` | **UNIQUE parcial `appointment_id`**; CHECK `lancamentos_auto_origin_chk` |
| `payment_transactions` | `financial/schema.ts` | ledger append-only com `kind` em `payment` e `refund` |
| `payment_methods.convenio` | `financial/schema.ts` | desde a migration 0079 |
| `faturamento_pendencias` | `financial/schema.ts` | — |
| `professional_payouts` | `financial/schema.ts` | status `pending_economics`, `calculated`, `cancelled` e `reviewed`; base `gross` ou `net` por política versionada |
| prontuário | `clinical` | versionado e cifrado; `cid` opcional em `clinical/types.ts` |
| solicitação de exame | `src/lib/pdf/exame.tsx` | documento médico com PDF próprio [HIPÓTESE: sem código TUSS estruturado; confirmar em P6.2] |
| `ai_clinic_config.convenios` | `ai-agent` | lista de nomes em texto livre |

### B.6 Fluxos atuais [VERIFICADO]

- **Agenda:** `agendado → confirmado → chegou → em_atendimento → atendido`, mais `cancelado` e `faltou`. Criação em `scheduling/internal/appointment-core.ts`, com `CreateAppointmentSchema`.
- **Conclusão:** publica `scheduling.appointment.completed`, com payload sem modalidade.
- **Financeiro:** `financial/internal/handlers/appointment-completed.ts` cria o **recebível do paciente pelo valor cheio**, abate créditos e cria o snapshot de repasse.
- **Reconciliação:** `/api/cron/financial-reconcile` (a cada 15 min) abre pendência para atendido sem lançamento.
- **Cobrança ao paciente:**
  - sinal: `scheduling/deposit-candidates.ts`, `payments/policy.ts`;
  - saldo: `payments/internal/remainder-charge.ts` gera link Asaas do saldo calculado por `financialApiV1.getAppointmentBalance`;
  - régua: `financial/dunning-candidates.ts` pega todo recebível vencido com `patient_id`.
- **IA:** tools em `ai-agent/tools` (`list_slots`, `prepare_appointment`, `provide_clinic_info` e outras).
- **PDF:** `src/lib/pdf` e rotas autenticadas (`app/(app)/_lib/clinical-pdf-route.ts`).
- **Criptografia:** `src/lib/crypto` (`encryptForTenant` e companhia).
- **Crons:** outbox a cada minuto; reconcile, sinal e proativos a cada 15 min.
- **Outbox:** retentativa com backoff; `PoisonPillError` leva a `status='failed'`; janitor e circuit breaker em `src/lib/outbox`.

### B.7 Convênio existente [VERIFICADO]

| O que existe | Situação |
| --- | --- |
| `payment_methods.convenio` | forma de pagamento manual, sem operadora |
| `ai_clinic_config.convenios` | nomes livres |
| Consentimento LGPD | menciona convênios |
| Worktree `ClinicaOS_V2_ai_convenios` | main antiga, sem trabalho |

Não existe cadastro de operadora, plano, carteirinha, TUSS, guia, lote nem glosa.

### B.8 Arquivos que serão modificados

| Área | Arquivos |
| --- | --- |
| scheduling | `schema.ts`, `types.ts`, `events.ts`, `internal/appointment-core.ts`, `deposit-candidates.ts`, `actions.ts`, `recurrence` (séries) |
| financial | `schema.ts`, `internal/handlers/appointment-completed.ts`, `internal/professional-payout.ts`, `api.ts`/`queries.ts`, `dunning-candidates.ts` |
| cron | `financial-reconcile/route.ts` |
| payments | `policy.ts`, `internal/remainder-charge.ts` |
| clinical | integração da solicitação de exame com a guia de solicitação SP/SADT, só pela API pública |
| ai-agent | `tools/*`, `prompts/system.ts` |
| auth | `src/lib/auth/permissions.ts` |
| PDF | `src/lib/pdf/guia-consulta.tsx` e `guia-sp-sadt.tsx` (novos) |
| UI | configurações, agenda, paciente, consultório, financeiro |
| arquitetura e segurança | `eslint.config.mjs`, `scripts/security/*`, `docs/*` |
| contexto novo | `src/contexts/health-insurance/**` |

### B.9 Achados críticos e investigação de repasse

1. **Um lançamento por atendimento** (UNIQUE `appointment_id`): operadora e paciente não cabem no mesmo atendimento. Resolvido por D3: recebível da operadora ligado à guia.
2. **Cobrança automática ao paciente** (sinal, link do saldo, régua) dispararia em consulta de convênio. Guardas em P4.5 e P10.1, com testes de caracterização antes (P14.1).
3. **Repasse** [VERIFICADO em `financial/internal/professional-payout.ts`]:
   - o snapshot nasce na conclusão com `grossAmount = valor do atendimento`;
   - **GROSS:** calcula na hora. Para convênio, isso pagaria o profissional antes de a operadora pagar, uma antecipação.
   - **NET:** espera o recebível **do atendimento** ficar `pago` (`receivable?.status !== 'pago' → not_paid`). Para convênio sem recebível de paciente, **ficaria preso para sempre**.
   - **Conclusão:** o repasse de convênio precisa de uma regra de elegibilidade própria (D16, P10.4), sem mudar o comportamento particular.
4. **Dados obrigatórios ausentes no Qoro:** CBO, conselho, código do prestador na operadora, CNES (nullable) e UF no código da tabela 59. Viram pendência e configuração guiada, nunca invenção.
5. **CNPJ não normalizado.** O XSD exige `[A-Z0-9]{12}[0-9]{2}`. Normalizar antes do uso (P2.4).
6. **Ledger só tem `payment` e `refund`.** A glosa definitiva precisa de `write_off` (enum aditivo, P1.10).
7. **Agendamento com um procedimento só.** A SP/SADT com vários itens precisa de itens executados adicionais ligados ao atendimento (P8.4).
8. **Concorrência com o billing (#53) e a UI** (redesign não mergeado): numeração e primitivos compartilhados.
9. **Agente de IA (Gemini):** o PR #28 está aberto. Conferir antes de P11.

### B.10 Referência regulatória verificada

Fontes baixadas em 10/11/2026, com SHA-256:

| Componente | Versão | Arquivo | SHA-256 |
| --- | --- | --- | --- |
| Competência | **Setembro/2026**: publicação 30/09/2026, vigência 01/10/2026, implantação até 31/12/2026 (página de histórico) | `…/padrao-tiss-setembro-2026` | — |
| Organizacional | 202609 | `PadroTISS_ComponenteOrganizacional_202609.pdf` | `fc973a683f772143d3355604e6e0566491756c49c657e1b12b0b33564d63d2d3` |
| Conteúdo e Estrutura | 202511 | `PadroTISS_ComponentedeContedoeEstrutura_202511.zip` | `6a720ed27da8397fef584e30d794aa56f18906d253ccdf460c30b1019a3a4d3b` |
| Comunicação | **4.03.00** + monitoramento 1.06.00 | `PadroTISSComunicao_202511.zip` | `db8640e1c3b87085892f54f838bfcea9934439ff365798c8428559f88c13d62d` |
| TUSS | 202609 | `Padrao_TISS_Representacao_de_Conceitos_em_Saude_202609.zip` | `7f3d7a9794a8929fddd6f13af26dd9496087bf8b8670f275bd7ecd9a2f64172d` |

URL base: `https://www.gov.br/ans/pt-br/assuntos/prestadores/padrao-para-troca-de-informacao-de-saude-suplementar-2013-tiss/`. O arquivo TUSS vem de `https://www.ans.gov.br/arquivos/extras/tiss/`.

**Fatos confirmados:**

1. **CID vedado** (item 28 do Organizacional). Os campos de CID só existem em Resumo de Internação (item 271). **Consulta e SP/SADT 4.03.00 não têm CID.** A SP/SADT tem `indicacaoClinica` (texto até 500, **opcional**): o Qoro **não** preenche automaticamente a partir do prontuário (D17).
2. **Guia de Consulta:** cobrança de consulta eletiva, sem vínculo (62.1). Estrutura `ctm_consultaGuia`:
   - `cabecalhoConsulta`: `registroANS` e `numeroGuiaPrestador`;
   - `numeroGuiaOperadora`?, `ausenciaCodValidacao`? e `codValidacao`?;
   - `dadosBeneficiario`: `numeroCarteira` até 20, `atendimentoRN`, `tipoIdent`? e `identificadorBeneficiario`?;
   - `contratadoExecutante`: código na operadora, CPF ou CNPJ, mais `CNES`;
   - `profissionalExecutante`: `nomeProfissional`?, `conselhoProfissional`, `numeroConselhoProfissional`, `UF` e `CBOS`;
   - `indicacaoAcidente`;
   - `dadosAtendimento`: `coberturaEspecial`?, `regimeAtendimento`, `saudeOcupacional`?, `dataAtendimento`, `tipoConsulta` e `procedimento` (tabela, código até 10, valor 10,2);
   - `observacao`? e `assinaturaDigitalGuia`?.

   Nome e CNS do beneficiário saíram na 4.00.00.
3. **Guia SP/SADT** (`ctm_sp-sadtGuia`):
   - `cabecalhoGuia`, com `guiaPrincipal`?;
   - `dadosAutorizacao`? (`ct_autorizacaoSADT`: `numeroGuiaOperadora`?, `dataAutorizacao`, `senha`?, `dataValidadeSenha`? e código de validação);
   - `dadosBeneficiario`;
   - `dadosSolicitante`: contratado, nome e profissional;
   - `dadosSolicitacao`: data?, `caraterAtendimento` (1 eletivo, 2 urgência), `indicacaoClinica`? e `indCobEspecial`?;
   - `dadosExecutante`: contratado e CNES;
   - `dadosAtendimento`: `tipoAtendimento` (domínio com 9 valores), `indicacaoAcidente`, `tipoConsulta`?, `motivoEncerramento`?, `regimeAtendimento` e `saudeOcupacional`?;
   - `procedimentosExecutados`? (`ct_procedimentoExecutadoSadt`: sequencial, data, horas?, procedimento com tabela, código e descrição, quantidade, via?, técnica?, `reducaoAcrescimo`, valor unitário, valor total e equipe?);
   - `outrasDespesas`?, `observacao`?, `valorTotal` (`ct_guiaValorTotal`, com `valorTotalGeral` obrigatório) e assinatura?.

   A solicitação eletrônica é `ctm_sp-sadtSolicitacaoGuia`, com `tipoEtapaAutorizacao` e `procedimentosSolicitados`.
4. **Lote** (`ctm_guiaLote`): `numeroLote` até 12; **um tipo de guia por lote, até 100 guias**.
5. **Mensagem** (`mensagemTISS`):
   - `cabecalho`: `ENVIO_LOTE_GUIAS`, sequencial até 12, data, hora, `origem/identificacaoPrestador`, `destino/registroANS` e `Padrao` = `4.03.00`;
   - corpo `prestadorParaOperadora`, com `loteGuias`, `recursoGlosa`, `solicitacaoProcedimento`, `verificaElegibilidade`, `cancelaGuia` e outros;
   - `epilogo/hash`;
   - `ds:Signature`?.

   A operadora responde com `operadoraParaPrestador`: `recebimentoLote`, `demonstrativosRetorno` (`demonstrativoAnaliseConta` até 30, `demonstrativoPagamento`), `respostaRecursoGlosa`, `situacaoAutorizacao` e outros.
6. **Hash** (Organizacional, p. 49): MD5 em hexadecimal da concatenação literal do conteúdo das tags, sem nomes de elementos nem atributos, em **ISO-8859-1**.
7. **Domínios:**

   | Tabela | Conteúdo | Exemplos |
   | --- | --- | --- |
   | 26 | conselho | `06` = CRM |
   | 59 | UF | numérico, `35` = SP |
   | 24 | CBO | 172 no XSD; `225133` psiquiatra, `225125` clínico |
   | 36 | indicação de acidente | `0`, `1`, `2`, `9` |
   | 52 | tipo de consulta | 1–4 |
   | 76 | regime de atendimento | `01`–`05` |
   | 87 | tabela de referência | `22` = procedimentos |
   | 23 | caráter do atendimento | — |
   | 38 / `dm_tipoGlosa` | glosas | 769 códigos no XSD |
   | 72, 74, 75, 77 | — | — |

   `dm_tipoAtendimento`: 9 valores. `dm_objetoRecurso`: 1–2.
8. **TUSS 22** `10101012` = "Consulta em consultório (no horário normal ou preestabelecido)". A tabela 22 tem cerca de 5.960 termos com vigência.
9. **Regras de preenchimento** (planilha 202511, aba `loteGuias`):
   - CNES obrigatório, "9999999" se o prestador não tiver;
   - nome do profissional obrigatório quando o contratado é PJ;
   - valor zero quando não definível por contrato;
   - `numeroGuiaOperadora` só se a operadora atribuir;
   - código de validação só se for usado;
   - **a Guia de Consulta não tem senha nem autorização; a SP/SADT tem.**
10. **Modelos impressos** (PDF do Conteúdo e Estrutura): Guia de Consulta na p. 469, com campos 1–29 e legenda na p. 470–473. Inclui nome do beneficiário (obrigatório no papel), nome social, validade da carteira (só na contingência) e assinaturas. **O modelo da SP/SADT está no mesmo PDF; mapear em P8.5.**
11. **CNPJ alfanumérico:** `st_CNPJ = [A-Z0-9]{12}[0-9]{2}`.
12. **Conceitos:** TISS é o padrão de troca; TUSS é a terminologia; CID é diagnóstico clínico, fica só no prontuário e nunca vai para guia.
13. **Cruzamento TUSS 202609 × XSD 4.03.00** (P0.9, `artifacts.test.ts`):
    - 15 domínios batem exatamente: caráter (23), conselho (26), acidente (36), motivo de encerramento (39), técnica (48), tipo de atendimento (50), tipo de consulta (52), UF (59), via de acesso (61), tipo de identificação (72), ausência de código de validação (74), cobertura especial (75), regime (76), saúde ocupacional (77) e código da despesa (25);
    - `dm_tabela` (7 valores) está contido na tabela 87 (68);
    - **CBO:** o XSD lista 172 valores, 170 únicos; `225190` e `225245` existem só no XSD. A referência de vigência é a tabela 24;
    - **glosas:** 323 códigos antigos só no XSD e **24 códigos da tabela 38 (5063–5086) ausentes do XSD**. Um demonstrativo com esses códigos falha no XSD; o importador (P9.5) trata isso como aviso, com a tabela 38 como referência;
    - **CBO `999999`** existe na tabela 24 como "CBO do prestador **solicitante** desconhecido ou não informado". O XSD aceita, mas o validador interno o recusa para o **executante** (P7.3/P8.3).

### B.11 Validadores externos [VERIFICADO nas páginas públicas em 10/11/2026]

O que segue é declaração das próprias páginas. Ainda **não** foi verificado contra o software.

| Validador | Tipo | Versões TISS declaradas | O que declara validar | Processamento | Custo e limites | API |
| --- | --- | --- | --- | --- | --- | --- |
| **A — Paniquar** (`paniquar.com/validador-tiss/`) | web | 4.03.00 | "schemas oficiais da ANS", estrutura, valores, hash e versão; avisa sobre guia repetida e data futura | **local no navegador** ("Seu arquivo não sai do seu computador") | gratuito, sem cadastro, sem limite declarado | não |
| **B — TISS Manager** (`tissmanager.com.br/validador-tiss-online`) | web | 2.02.03 a 4.03.00 (15 versões) | XSD oficial com libxml2; **presença** do hash MD5; somatórios; tipo único de guia por lote; CPF/CNS/CNPJ; limites de guias por lote | **plano grátis envia ao servidor** ("descartado em seguida", não verificado); o app logado valida no navegador | grátis mostra só a contagem de erros; detalhe exige conta (7 dias grátis); 3 MB por arquivo | não |
| **C — Validador TISS** (`validadortiss.com.br`) | programa **Windows** (`ValidadorTISS_Instalador-4.30.0.exe`, 30 MB), v4.30 de 13/10/2026 ("versões até Setembro/2026") | 4.03.00 (desde a v4.28) | histórico cita TUSS inativo ou fora de vigência, lote com mais de 100 guias e valores unitário e total; XSD e MD5 não citados | local | versões grátis e comercial, com licença e ativação por conta | não |

**Consequências para o plano** (P13):

- Nenhum oferece API. A validação externa é **manual e reproduzível**, com roteiro e registro.
- B envia o arquivo ao servidor no plano grátis: **só arquivos sintéticos**.
- C exige instalar software de terceiros na máquina do fundador: **precisa de autorização (B7).**
- Divergência entre validadores é resolvida pelo XSD e pelas regras oficiais da ANS (B.10).

**Verificado na execução (10–11/11/2026), além do que as páginas declaram:**

- **A (Paniquar)** roda `xmllint.wasm` (libxml2) no navegador. Durante os 38 envios só houve GETs dos XSDs e do `.wasm`, sem nenhuma requisição com corpo: a promessa de processamento local foi confirmada na prática.
- **B (TISS Manager)** recebe o arquivo por `POST /api/public/tiss/validar-express` e também declara libxml2. **A e B usam o mesmo motor de XSD que a nossa camada interna**, então o XSD deles não é verificação independente da nossa; o valor deles está nas regras próprias.
- **B tem três defeitos comprovados** (G.6): exige `xsi:schemaLocation` sem base no XSD nem no Componente Organizacional 202609 (B1); conta zero guias de Consulta sem o `numeroGuiaOperadora`, opcional no XSD (B2); recalcula o hash lendo o arquivo ISO-8859-1 como UTF-8, trocando acentos por "?" (B3, reproduzido em 11 de 11 arquivos). Por causa do B3, ele acusa hash errado em arquivo correto e não acusa o arquivo de fato gravado em UTF-8 (M17). Também declarou "vigente" o TUSS inexistente `99999999` e o TUSS vencido do N11, e não confere o DV do CNPJ, embora declare.
- **C (Validador TISS)** tem também um **app web** (`app.validadortiss.com.br`), SaaS com "hospedagem do software e banco de dados". Os termos (11/11) dizem que o programa registra, de cada arquivo validado, caminho completo, tamanho, versão, nome, CPF/CNPJ e CNES do prestador e registro ANS da operadora, além de atributos do aparelho (UUID, usuário do sistema operacional, número de série do disco, geolocalização), com possível armazenamento fora do Brasil. A licença proíbe usar o aplicativo "para qualquer empreendimento de geração de receita, empresa comercial": o uso do plano grátis no desenvolvimento do Qoro precisa de decisão (plano pago ou autorização do fornecedor). Instalador conferido sem executar: `ValidadorTISS_Instalador-4.30.0.exe`, 38.020.192 bytes, SHA-256 `aca9952fa6dce7fbaf463ff11176d497d5e9d7a130c5c355c83d0cce067966ce`, assinatura Authenticode **válida** de "Plataforma Tecnologia em Sistemas Ltda" (DigiCert, válida até 03/04/2027, com carimbo de tempo), `Last-Modified` 13/10/2026, igual à data da v4.30. Esta máquina tem Windows 11 Home, sem Windows Sandbox nem Hyper-V: isolar exige outra máquina, VM com hipervisor instalado à parte ou VM Windows na nuvem (B7).

---

## C. Arquitetura

### C.1 Contexto `health-insurance` (D2, confirmado)

O contexto novo é dono de:

- operadoras, planos, credenciamento, perfil TISS do profissional e contratos;
- carteirinhas, coberturas por atendimento, coparticipação e autorizações;
- guias e itens, lotes e arquivos, demonstrativos, glosas, recursos e conectores;
- terminologia.

Os contextos existentes mantêm o que é deles:

- `scheduling`: `billing_mode`;
- `financial`: recebíveis, ledger e repasse;
- `payments`: cobrança Asaas;
- `clinical`: prontuário e solicitação de exame.

A expansão de escopo **cabe** nesse desenho: as fronteiras são as mesmas, só aumenta o interior do contexto.

### C.2 Diagrama

```mermaid
flowchart LR
  subgraph UI[App da clínica]
    CFG[Configurações › Convênios]
    PAC[Paciente › Convênios]
    AG[Agenda]
    REC[Recepção / check-in]
    CON[Consultório: itens executados]
    AUT[Autorizações]
    GU[Guias]
    FAT[Financeiro › Convênios]
  end
  WA[WhatsApp + IA] --> TOOLS[tools]
  CFG & PAC & REC & AUT & GU & FAT & CON --> HI[(health-insurance)]
  AG --> SCH[(scheduling)]
  TOOLS --> HIAPI[healthInsuranceApiV1] & SCH
  CLI[(clinical: solicitação de exame)] -- evento/API --> HI
  SCH -- appointment.completed --> OB{{outbox}}
  OB --> GEN[Assembler + Validator por tipo de guia] --> HI
  OB --> FINH[financial: desvio particular/convênio + coparticipação]
  HI -- guide.approved / outcome.recorded --> OB2{{outbox}} --> FINR[financial: recebível operadora, baixa, write-off, repasse]
  FAT --> XML[TissXmlBuilder + TissXsdValidator] --> ST[(Storage privado: XML/PDF/comprovantes)]
  FAT --> IMP[Importador de demonstrativos XML]
  AUT & FAT --> PORT[OperatorConnector] --> MAN[ManualAdapter] & SOAP[TissSoapAdapter 4.03.00]
  HI --- TERM[(Terminologia TUSS/TISS versionada)]
```

### C.3 Fluxos de ponta a ponta

1. **Configuração.**
   - Operadora, com registro ANS, identificação do prestador e configurações (versão TISS, código de validação, prazos, regras).
   - Planos e categorias.
   - Credenciamento da clínica e dos profissionais, por plano e vigência.
   - Perfil TISS do profissional: conselho, número, UF e CBO.
   - Contratos por procedimento: tipo de guia (Consulta ou SP/SADT), TUSS, valor, vigência, autorização, coparticipação e regra de retorno. Importação por planilha opcional.
2. **Paciente.** Carteirinhas cifradas, preferencial e histórico. Pendências pré-consulta (vencida, ausente).
3. **Agendamento** (recepção ou IA).
   - Particular continua como hoje.
   - Convênio passa pelo filtro de elegibilidade cadastral (profissional × plano × procedimento × data). O valor é o contratado; não há sinal. Grava cobertura, coparticipação estimada e autorização exigida.
   - Séries de sessões podem ficar sob uma mesma autorização.
4. **Autorização** (quando o contrato exige).
   - Pedido administrativo com itens e quantidades.
   - Manual: PDF da SP/SADT de solicitação, registro de número, senha, validade e comprovante.
   - Eletrônica: só por conector homologado.
   - O status nunca vira "autorizada" sem registro humano ou resposta real do conector.
5. **Check-in.** Resumo administrativo, pendências, coparticipação conferida e confirmada. Nada bloqueia o atendimento clínico.
6. **Atendimento.** Prontuário igual. Itens executados adicionais só quando o procedimento os tiver, registrados pelo médico ou pela recepção sem campo clínico.
7. **Conclusão.** `appointment.completed` com `billingMode`.
   - `health-insurance` monta a guia do tipo do contrato (Consulta ou SP/SADT, agrupando sessões quando a regra mandar), valida e cria a guia como "pronta para conferência" ou "com pendências", de forma idempotente.
   - `financial` não cria o recebível cheio do paciente; cria só a coparticipação **confirmada**.
8. **Conferência e aprovação.** A aprovação gera o recebível da operadora.
9. **Lote.** Mesma operadora, tipo e versão, até 100 guias. XML em ISO-8859-1 com MD5, validado no XSD e guardado com SHA. "Exportado" não é "enviado".
10. **Envio.** Registro manual (data, quem, protocolo) ou pelo conector, com recibo real.
11. **Retorno.**
    - Importação de demonstrativo XML (análise de conta, pagamento) ou registro manual.
    - Glosas por item com código da tabela 38 e ciclo de 6 estados.
    - Recurso em XML.
    - Pagamentos parciais e integrais com conciliação.
12. **Financeiro.**
    - Baixas no recebível da operadora.
    - `write_off` só para glosa **definitiva**.
    - Repasse fica elegível conforme a política de convênio (D16).
    - Indicadores e relatórios.

### C.4 Serviços

| Serviço | Natureza | Responsabilidade |
| --- | --- | --- |
| `InsurerCatalogService` | mutações | operadoras, planos, categorias, credenciamento, perfil TISS, contratos (append-only por vigência), importação de tabela, configurações por operadora |
| `MembershipService` | mutações | carteirinhas (cifra, hash, últimos 4, preferencial, histórico) |
| `EligibilityFilter` | puro | opções aceitas e contrato vigente por profissional × procedimento × data × plano; **cadastral, não elegibilidade da operadora** |
| `CoverageService` | mutações | cobertura por atendimento, estados administrativos, pendências |
| `CopayService` | mutações | ciclo da coparticipação |
| `AuthorizationService` | mutações | pedidos, itens, estados, senha e validade, comprovantes, consumo por sessão |
| `OperatorConnector` (porta) | infraestrutura | `ManualAdapter` (padrão) e `TissSoapAdapter` (WSDL 4.03.00, por operadora e com credencial) |
| `GuideAssembler` (Consulta, SP/SADT) | puro | snapshot a partir das fontes; **nunca lê prontuário nem CID** |
| `GuideValidator` (Consulta, SP/SADT) | puro | estrutura, domínio, obrigatoriedade, vigência TUSS e regras semânticas, com pendências explicadas |
| `GuideLifecycle` | mutações | estados, edição controlada, substituição, cancelamento, histórico |
| `GuideNumbering` | domínio | guia, lote, transação, recurso; contadores por clínica |
| `GuidePdfRenderer` | puro | modelos oficiais de Consulta e SP/SADT (solicitação e cobrança) |
| `TissXmlBuilder` | puro | lote, recurso de glosa e solicitação de procedimento; ISO-8859-1; MD5 |
| `TissXsdValidator` | infraestrutura | XSD 4.03.00 versionado (D7) |
| `TissReturnImporter` | puro + mutação | parse e validação de demonstrativos XML, conciliando por guia e item |
| `BatchService` | mutações | lotes, arquivos, envio, protocolo |
| `GlossService` | mutações | ciclo de glosa, recurso, reversão, definitiva |
| `InsuranceReconciliation` | mutações + cron | conciliação de pagamentos, divergências, reconciliação de eventos perdidos |
| `TerminologyCatalog` | leitura | termos por versão e vigência |
| Handlers de outbox | assíncrono | conclusão → guia; aprovação → recebível; desfecho → ledger e repasse; correção e cancelamento → reprocessamento seguro |

### C.5 Modelo de dados (rev.2)

**Global** (sem `clinic_id`, só leitura para `authenticated`):

| Tabela | Conteúdo |
| --- | --- |
| `tiss_terminology_versions` | uma linha por pacote TUSS importado |
| `tiss_terms` | termos por tabela, código e vigência; UNIQUE (`version_id`, `table_code`, `code`) |
| `tiss_schema_versions` | versões de comunicação suportadas |

**Tenant** (RLS FORCE, índices liderados por `clinic_id` e pelas FKs):

| Tabela | Campos e regras principais |
| --- | --- |
| `hi_clinic_settings` | `enabled` (feature flag), `provider_kind`, `contractor_name`, `cnes_status` (`has`/`none_declared`) |
| `hi_counters` | contadores de guia, lote, transação e recurso |
| `hi_insurers` | registro ANS, status, identificação do prestador, versão TISS, configurações validadas por Zod, `connector_kind` (`manual`/`soap`) |
| `hi_insurer_credentials` | credenciais de webservice **cifradas**, rotação, `last_used_at`; acesso só pelo adapter |
| `hi_plans` | planos, com `category` |
| `hi_professional_profiles` | conselho, número, UF e CBO |
| `hi_credentials` | credenciamento da clínica (`professional_id` nulo) ou do profissional, por plano e vigência |
| `hi_procedure_contracts` | `guide_type` (`consulta`/`sp_sadt`), TUSS, valor, vigência, autorização, coparticipação (tipo e valor), retorno (dias e se é faturável); **append-only** |
| `hi_contract_imports` | auditoria das importações de tabela |
| `hi_memberships` | número cifrado + hash + últimos 4, validade, titular ou dependente, preferencial, status, `replaced_by_id` |
| `hi_appointment_coverages` | 1 por atendimento; plano, carteirinha, contrato, estado administrativo, pendências |
| `hi_copayments` | `coverage_id`, valor estimado, conferido e confirmado, status, quem confirmou, `charge_ref` opaco |
| `hi_authorizations` | operadora, plano, carteirinha, tipo (`consulta`/`sp_sadt`), status, `operator_guide_number`, `password`, `authorized_on`, `valid_until`, origem (`manual`/`connector`), `connector_receipt` |
| `hi_authorization_items` | TUSS, quantidade solicitada, autorizada e consumida |
| `hi_authorization_attachments` | comprovantes em Storage privado: caminho, SHA, tipo |
| `hi_authorization_events` | histórico |
| `hi_guides` | `guide_type`, `number`, `status`, `revision`, `replaces_guide_id`, `main_guide_id`, `authorization_id`, `tiss_version`, `terminology_version`, `snapshot_encrypted` + hash, `validation` (sem PII), valores (previsto, aprovado, faturado) |
| `hi_guide_items` | `sequence`, data e hora, tabela e código TUSS, descrição, quantidade, redução e acréscimo, valores unitário e total, `appointment_id` de origem, `authorization_item_id`; uma linha por sessão em guias agrupadas |
| `hi_guide_events` | transições e nomes dos campos alterados |
| `hi_batches` | operadora, número, tipo, versão, status, timestamps de envio e protocolo |
| `hi_batch_guides` | uma guia em um lote ativo |
| `hi_files` | todo XML ou PDF gerado ou importado: tipo, Storage privado, SHA-256, hash do epílogo, resultado da validação, quem e quando |
| `hi_return_imports` | demonstrativo importado: arquivo, tipo, protocolo, status, divergências |
| `hi_glosses` | item ou guia, código da tabela 38, valor, **estado** (`informada`, `em_analise`, `contestada`, `recurso_apresentado`, `revertida`, `definitiva`), origem (manual/demonstrativo) |
| `hi_gloss_appeals` | recurso: guias e itens, justificativa, arquivo XML, protocolo, resposta |
| `hi_payments` | pagamento da operadora por guia ou item (parcial ou integral), data, origem, conciliado ou não |

**Contextos existentes:**

| Mudança | Contexto | Natureza |
| --- | --- | --- |
| `appointments.billing_mode` | scheduling | aditiva |
| `AppointmentCompletedSchema.billingMode` | scheduling | opcional e aditivo |
| `lancamentos.tiss_guide_id`, `health_insurer_id` + UNIQUE parcial + troca do CHECK `lancamentos_auto_origin_chk` | financial | **constraint: testes rigorosos antes (D3)** |
| `payment_transaction_kind` + `write_off` | financial | ADD VALUE, aditivo |
| política de repasse para convênio (`insurance_payout_eligibility`) em `clinic_financial_policies`/versões | financial | aditiva; default sem antecipação (D16) |

### C.6 APIs e contratos

- **Actions:** uma por operação de A.4, sempre com `idempotentMutation`, permissão no backend e auditoria.
- **`healthInsuranceApiV1`:** `listAcceptedInsurers`, `getPreferredMembership`, `getCoverageSummary`, `quoteContractValue`, `getAuthorizationStatus`.
- **Rotas de arquivo** (PDF da guia, PDF de solicitação, XML de lote e recurso, comprovante): runtime Node, `no-store`, rate limit, RBAC e acesso por id do tenant.
- **Eventos** (Zod, versionados, no registry), sem PII:
  - `health_insurance.guide.prepared`, `.guide.approved`, `.guide.cancelled`, `.guide.replaced`;
  - `.batch.exported`, `.batch.sent`;
  - `.outcome.recorded` (pagamento ou glosa definitiva ou reversão);
  - `.authorization.updated`;
  - `.copay.confirmed`.

### C.7 Gatilhos

| Gatilho | Reação |
| --- | --- |
| `appointment.completed` com `billingMode=convenio` | criar ou atualizar a guia (Consulta, ou item em SP/SADT agrupada), idempotente |
| `appointment.completed` particular ou sem modalidade | nada no `health-insurance` |
| `appointment.corrected` / reabertura | guia não exportada: nova revisão; exportada: pendência de substituição |
| `appointment.cancelled` / `no_show` | cobertura inativa; autorização não consumida |
| `guide.approved` | recebível da operadora |
| `guide.cancelled` / `replaced` | cancelar o recebível sem baixa; com baixa, pendência |
| `outcome.recorded` | `payment` vira baixa; glosa definitiva vira `write_off`; reversão volta o saldo; repasse reavaliado |
| `copay.confirmed` | recebível do paciente com o valor confirmado; link Asaas só se a política da clínica permitir |
| Cron `financial-reconcile` | ignora convênio sem coparticipação confirmada; abre pendência para convênio sem guia |
| Cron novo `insurance-reconcile` | guias aprovadas sem recebível, lotes exportados sem envio após prazo, senhas vencendo, divergência de pagamento |

### C.8 Máquinas de estado

| Entidade | Estados |
| --- | --- |
| **Guia** | `com_pendencias` ⇄ `pronta_para_conferencia` → `conferida` → `aprovada_para_faturamento` → `em_lote` → `exportada` → `enviada` (só com registro manual ou recibo de conector) → `em_analise_operadora` → `paga` / `paga_parcialmente` / `glosada_parcial` / `glosada_total` → `encerrada`. Também `cancelada` (antes de enviada) e `substituida`. |
| **Autorização** | `rascunho` → `solicitada` (manual ou conector) → `em_analise` → `autorizada` (registro humano com número ou recibo real) / `autorizada_parcial` / `negada` → `vencida`, `consumida` ou `cancelada` |
| **Glosa** | `informada` → `em_analise` → `contestada` → `recurso_apresentado` → `revertida` / `definitiva`; `informada` → `definitiva` (aceita pela clínica) |
| **Coparticipação** | `estimada` → `conferida` → `confirmada` → `cobrada` → `paga`, mais `dispensada`, `estornada` e `ajustada` |
| **Cobertura** | `dados_incompletos`, `pendente_autorizacao`, `autorizacao_informada`, `conferido`. Nunca bloqueia o atendimento clínico. |
| **Repasse de convênio** | `calculado` → `elegivel` (conforme D16) → `autorizado` (revisão humana existente) → `realizado` → `ajustado`. Mapeado nos status atuais de `professional_payouts` e na revisão existente; status novo só com prova de necessidade (P10.4). |

### C.9 Versionamento TISS

Versões de comunicação e terminologia ficam nas tabelas globais. Os XSDs ficam no repositório com `MANIFEST.json` (SHA-256). Cada guia, arquivo e lote grava a versão usada. Lote só com uma versão. Versão nova entra como builder e XSD novos, com corpus de validação próprio (P13). Assinatura digital continua opcional e fora deste escopo; o campo é opcional no XSD.

### C.10 Isolamento, segurança e LGPD

- RLS em tudo.
- `withTenant` em toda operação.
- Ids opacos resolvidos no mesmo tenant.
- Carteirinha, snapshot e credencial de operadora cifrados.
- Arquivos em Storage privado com acesso por rota autenticada.
- Logs sem PII.
- Visualização do número completo da carteirinha auditada.

### C.11 Integração financeira (D3, D4, D16 — aprovadas como direção)

| Valor | Momento | Regra |
| --- | --- | --- |
| Previsto | agendamento | contrato vigente |
| Aprovado | guia aprovada | **cria o recebível da operadora**: `lancamentos` com `tipo=receber`, `patient_id`/`appointment_id` NULL, `tiss_guide_id`, `payment_method=convenio` |
| Faturado | guia enviada | registro de envio |
| Recebido | `payment_transactions.kind=payment` | por pagamento registrado ou importado |
| Glosado | glosa **definitiva** | `payment_transactions.kind=write_off` |
| Pendente | — | aprovado − recebido − write_off |

- **Coparticipação:** recebível do paciente ligado ao atendimento (UNIQUE atual respeitado), **só depois de confirmada**. O link Asaas do saldo cobre só esse recebível. Nunca o valor cheio.
- **Reversão de glosa:** `write_off` nunca é apagado. Reverter cria lançamento compensatório auditado (padrão de estorno existente) e reabre o saldo.
- **Trava de cobrança indevida:** teste e métrica `insurance.patient_charge_blocked` sempre que um caminho de cobrança ao paciente for barrado por convênio.

### C.12 Idempotência e concorrência

- UNIQUE parciais: guia viva por (atendimento, tipo); recebível por guia; lote ativo por guia; item por (guia, sequencial).
- Contadores com `UPDATE … RETURNING` sob lock de linha.
- Aprovação concorrente: `UPDATE … WHERE status = 'conferida'`; o perdedor recebe conflito legível.
- Montagem de lote: `SELECT … FOR UPDATE SKIP LOCKED` nas guias aprovadas.
- Handlers idempotentes por `eventId`.
- Importação de demonstrativo idempotente por SHA do arquivo.

### C.13 Erros e resiliência

| Tipo de erro | Tratamento |
| --- | --- |
| Negócio | pendência explicada, nunca exceção |
| Transitório | retentativa da outbox; reconcile cobre a perda |
| Contrato violado | `PoisonPillError` → `failed` (dead letter existente) com alerta |
| XML inválido | exportação recusada com os erros |
| Caractere fora de latin1 | recusado por campo |
| Conector fora do ar | circuito aberto, fallback manual, nenhum estado falso |

### C.14 Observabilidade

Métricas pelos mecanismos atuais (`src/lib/observability`, nomes registrados em `check:observability`):

- `insurance.guide.created{type,status}`, `insurance.guide.failed`, `insurance.pending{kind}`;
- `insurance.xml.validation_failed`, `insurance.pdf.failed`, `insurance.batch.rejected`;
- `insurance.financial.divergence`, `insurance.patient_charge_blocked`;
- `insurance.gloss.recorded{code}`, `insurance.duplicate_prevented`;
- `insurance.authorization.expiring`, `insurance.connector.error`;
- latência da conclusão até a guia.

Logs estruturados sem PII. Alertas: handler `failed`, convênio sem guia após 30 min, guia aprovada sem recebível, lote exportado sem envio após o prazo da operadora, divergência financeira, conector com erro.

---

## D. Plano de implementação

**Fases P0–P15:** marcos de execução, **não entregas MVP**. Todas as tarefas compõem o escopo de produção.

**Formato de cada tarefa:** ID (ID antigo) · Objetivo · Contexto · Dependências · Arquivos · Procedimento · Aceite · Testes · Resultado · Evidência · Status.

**Status:** Pendente / Em execução / Bloqueado / Concluído (só com evidência).

### D.0 Mapa dos IDs antigos (rev.1 → rev.2)

| rev.1 | rev.2 |
| --- | --- |
| T0.1, T0.2, T0.3 | P0.1, P0.2, P0.3 |
| T0.4 | P0.5 |
| T0.5 | P0.6 |
| T0.6 | P0.7 |
| T0.7 | P0.9 (artefatos) + P1.3 (carga no banco). Corrige a dependência invertida da rev.1 com T1.2. |
| T1.1 | P1.1 |
| T1.2 | P1.2 |
| T1.3 | P1.4 |
| T1.4 | P1.5 |
| T1.5 | P1.6 + P1.7 |
| T1.6 | P1.8 + P1.9 |
| T1.7 | P1.10 |
| T1.8 | P1.12 |
| T1.9 | P1.14 |
| T2.1–T2.5 | P2.1, P2.2, P2.3, P2.4, P2.6 |
| T3.1–T3.2 | P3.1–P3.2 |
| T4.1–T4.5 | P4.1–P4.5 |
| T5.1–T5.2 | P5.1–P5.2 |
| T6.1–T6.7 | P7.1–P7.7 |
| T7.1 | P9.1 |
| T7.2 | P9.2 |
| T7.3 | P9.3 |
| T7.4 | P9.6 + P9.8 |
| T7.5 | P9.9 |
| T8.1 | P10.1 |
| T8.2 | P10.2 |
| T8.3 | P10.4 |
| T8.4 | P9.10 |
| T9.1–T9.2 | P11.1–P11.2 |
| T10.1–T10.4 | P12.1–P12.4 |
| T10.5 | P1.13 |
| T11.1 | P14.3 |
| T11.2 | P13.2 |
| T11.3 | P14.5 |
| T11.4 | P15.1 |
| T11.5 | P14.4 |
| T11.6 | P15.3 |
| F12.1 | P8.* |
| F12.2 | P6.* |
| F12.3 | P8.1 |
| F12.4 | A.3 (matriz de escopo) |
| F12.5 | P9.10 |
| F12.6 | P9.6–P9.7 |
| F13.1–F13.4 | P6.4–P6.5 + P9.4 |
| F13.5 | P9.5 |
| F13.6 | P9.8 |
| F13.7 | P9.10 |

### P0 — Preparação

**P0.1 · Auditoria do código** (T0.1)
- **Objetivo:** levantar a arquitetura real.
- **Contexto:** pré-requisito do plano.
- **Dependências:** —
- **Arquivos:** seção B.
- **Procedimento:** leitura do código e da documentação.
- **Aceite:** seção B com caminhos.
- **Testes:** —
- **Resultado:** mapa de impacto.
- **Evidência:** M, 10/11.
- **Status:** **Concluído**.

**P0.2 · Verificação regulatória** (T0.2)
- **Objetivo:** confirmar versão, XSD, regras e TUSS.
- **Contexto:** conformidade.
- **Dependências:** —
- **Arquivos:** B.10.
- **Procedimento:** download oficial e extração.
- **Aceite:** fatos com fonte e SHA.
- **Testes:** —
- **Resultado:** base regulatória.
- **Evidência:** B.10; M, 10/11.
- **Status:** **Concluído**.

**P0.3 · Plano rev.1** (T0.3)
- **Objetivo:** primeira versão deste documento.
- **Contexto:** §19 do pedido original.
- **Dependências:** P0.1, P0.2.
- **Arquivos:** este arquivo.
- **Procedimento:** —
- **Aceite:** seções A–M.
- **Testes:** —
- **Resultado:** plano MVP.
- **Evidência:** commit `62b53f4e`.
- **Status:** **Concluído**.

**P0.4 · Plano rev.2 (produção)**
- **Objetivo:** reescrever para production-ready, com validação cruzada e harness completo.
- **Contexto:** diretriz de 10/11 ("não é MVP").
- **Dependências:** P0.3.
- **Arquivos:** este arquivo.
- **Procedimento:** etapas A–H da diretriz.
- **Aceite:**
  - toda funcionalidade de A.4 tem tarefa, teste e aceite (H.3);
  - ids antigos mapeados (D.0);
  - commit específico.
- **Testes:** revisão de consistência (H.3).
- **Resultado:** plano de produção.
- **Evidência:** commit `54e10039`.
- **Status:** **Concluído**.

**P0.5 · Base e numeração** (T0.4)
- **Objetivo:** fixar a base e o primeiro número de migration.
- **Contexto:** PR #53 e UI.
- **Dependências:** D1.
- **Arquivos:** —
- **Procedimento:** fetch; maior número por branch remota; estado do #53.
- **Aceite:** registrado em B.3 sem colisão.
- **Testes:** comando de E.5.
- **Resultado:** 0143 livre.
- **Evidência:** M, 10/11 (rev.2): max 0142 (#53 aberto, head `4e120afe`).
- **Status:** **Concluído**. A reconferência a cada migration é gate permanente (E.5).

**P0.6 · ADR-072 "Convênios e TISS"** (T0.5)
- **Objetivo:** registrar D1–D17.
- **Contexto:** `docs/CONVENTIONS.md`.
- **Dependências:** P0.4.
- **Arquivos:** `docs/adr/072-convenios-e-tiss.md`, `docs/adr/README.md`.
- **Procedimento:** escrever a partir de L.1.
- **Aceite:** ADR com contexto, decisão, consequências e alternativas.
- **Testes:** links.
- **Resultado:** decisão rastreável.
- **Evidência:** commit `f03e449b` (ADR-072 e índice).
- **Status:** **Concluído**.

**P0.7 · XSDs no repositório** (T0.6)
- **Objetivo:** XSDs 4.03.00 oficiais com manifesto.
- **Contexto:** validação reproduzível.
- **Dependências:** P0.2.
- **Arquivos:** `src/contexts/health-insurance/tiss/schemas/4.03.00/*.xsd`, `MANIFEST.json`, teste do manifesto.
- **Procedimento:** copiar do zip oficial (SHA em B.10) os XSDs de que `tissV4_03_00.xsd` depende; manifesto com SHA de cada arquivo e do zip.
- **Aceite:** o teste recalcula e confere; os imports e includes resolvem localmente.
- **Testes:** unitário do manifesto.
- **Resultado:** schemas íntegros.
- **Evidência:** commit `dfb9a054`; `manifest.test.ts` 6/6; converter um XSD de CRLF para LF faz o teste falhar (prova da trava); `.gitattributes` local (`-text`) mantém os bytes, conferidos no índice do Git.
- **Status:** **Concluído**.

**P0.8 · Avaliação do `xmllint-wasm` (D7)**
- **Objetivo:** provar a compatibilidade antes de adicionar a dependência.
- **Contexto:** autorização condicionada.
- **Dependências:** P0.7.
- **Arquivos:** relatório no Registro; protótipo fora do repositório (scratchpad).
- **Procedimento:**
  1. Instalar a versão fixada em diretório isolado.
  2. Validar com os XSDs oficiais e seus imports.
  3. Medir: XML de 1, 100 e 1.000 guias (tempo e memória); XML ISO-8859-1; erros (quantidade e formato); Node 22. A execução numa função Next/Vercel passou a ser critério de P9.2, porque depende de integrar o pacote ao app.
  4. Comparar com `xmllint` nativo (libxml2), se disponível, nos mesmos arquivos.
- **Aceite:** todos os critérios de D7 aprovados com números; senão, registrar a alternativa.
- **Testes:** protótipo.
- **Resultado:** dependência aprovada ou rejeitada com dados.
- **Evidência:** Registro de 10/11 (P0.6–P0.9), com tempos, memória e os 16 casos.
- **Status:** **Concluído** (avaliação local aprovada; o runtime da Vercel é gate de P9.2).

**P0.9 · Artefatos de terminologia** (parte de T0.7)
- **Objetivo:** gerar dados TUSS normalizados a partir das planilhas oficiais.
- **Contexto:** sem constantes.
- **Dependências:** P0.2.
- **Arquivos:** `scripts/tiss/terminology/*.ts`, `data/tiss/terminologia/202609/*.json`, `MANIFEST.json`.
- **Procedimento:**
  1. Leitor de xlsx (zip + XML) sem dependência nova.
  2. Normalizar código, termo e datas (serial Excel → ISO).
  3. Todas as tabelas das duas planilhas: 61, da 22 à 87.
- **Aceite:**
  - contagens iguais às planilhas;
  - `10101012` presente com vigência;
  - reprodutível (mesmo SHA ao reexecutar).
- **Testes:** unitários do parser; teste de contagem.
- **Resultado:** terminologia versionada.
- **Evidência:** commit `62956289`; 61 tabelas (5.969 termos na 22); manifesto `b50b6a4e…` idêntico em duas execuções; `artifacts.test.ts` 22/22 cruzando com o XSD.
- **Status:** **Concluído**.

**P0.10 · Infraestrutura do corpus de validação**
- **Objetivo:** estrutura para gerar o corpus sintético a partir do código real, com manifesto.
- **Contexto:** P13.
- **Dependências:** P9.1 e P9.2 (corrigido em 10/11: sem o gerador e o validador, a estrutura seria vazia e não provaria nada).
- **Arquivos:** `src/contexts/health-insurance/tiss/__corpus__/` (definições de cenário), `scripts/tiss/corpus.ts`.
- **Procedimento:** cenário = dados sintéticos + expectativa; o script gera o XML com o builder real, valida e grava o SHA.
- **Aceite:** um cenário vazio roda ponta a ponta.
- **Testes:** unitário.
- **Resultado:** base do P13.
- **Evidência:** saída.
- **Status:** **Concluída (testada) em 18/11**: a infraestrutura nasceu com a P13.1 em `src/contexts/health-insurance/tiss/corpus/` (o plano previa `__corpus__/`) e `scripts/tiss/corpus/generate.ts`: cenário = dados sintéticos + expectativa, XML pelo gerador real, validação e SHA no manifesto; `corpus.test.ts` e `corpus-c2.test.ts` 228/228 em 18/11 (3 SKIPs históricos), com o código regenerando manifesto e arquivos byte a byte.

### P1 — Fundação de dados

Todas dependem de P0.5 e D1–D3. Cada migration segue E.5: numeração, `check:migrations`, `arch:db-check`, aplicação no DEV, testes de grants e RLS, plano de rollback no cabeçalho do SQL.

| ID (antigo) | Objetivo | Dependências | Arquivos | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **P1.1** (T1.1) | contexto `health-insurance`: README, `index`/`api`, `schema`, `errors`, `events`, `types`; boundaries | P0.6 | `src/contexts/health-insurance/*`, `eslint.config.mjs`, `docs/architecture/context-map.md` | `arch:check` e `lint` verdes; `internal` bloqueado de fora | gates | **Concluído** (README, `index.ts`, `schema.ts` e agregador `src/lib/db/schema`; `errors`/`events`/`api` nascem com o primeiro uso, sem superfície vazia; mapa de contextos atualizado) |
| **P1.2** (T1.2) | catálogo global (`tiss_terminology_versions`, `tiss_terms`, `tiss_schema_versions`) | P1.1 | migration 0143*, `schema.ts` | gates; aplicada no DEV; grants só SELECT | migration + grants | **Concluído** (0143 aplicada no DEV, 144 migrations; RLS FORCE nas 3 tabelas; `authenticated` lê e tem INSERT/DELETE recusados com 42501; `anon` recusado) |
| **P1.3** (T0.7) | carga da terminologia no banco por script idempotente | P1.2, P0.9 | `scripts/tiss/terminology/load.ts` | contagens no DEV iguais ao artefato; reexecução sem duplicar | integração no DEV | **Concluído**: carga no DEV com 61 tabelas e 7.331 termos conferidos no banco, versão TISS 4.03.00 registrada; a reexecução terminou com as mesmas contagens (idempotente). Correção do `sql.json` confirmada no banco |
| **P1.4** (T1.3) | `hi_clinic_settings`, `hi_counters`, `hi_insurers`, `hi_insurer_credentials`, `hi_plans`, `hi_professional_profiles`, `hi_credentials`, `hi_procedure_contracts`, `hi_contract_imports` | P1.2 | migration 0144 | RLS FORCE; CHECKs (ANS 6 dígitos, valores ≥ 0, vigência coerente); contratos append-only por trigger | migration, isolamento | **Concluído** (`807f9035`): 9 tabelas com a política literal do `defaultTenantPolicy` v2, FKs compostas `(clinic_id, id)`, profissional da mesma clínica por gatilho, vigências ativas sem sobreposição (`EXCLUDE`), contratos imutáveis. Provas: teste estático (25), **ensaio transacional no DEV com ROLLBACK, 26/26** (Postgres 17.6; nada ficou no banco) e **harness local com todas as migrations reais, 9/9** (`scripts/security/health-insurance-clinic-db.ts`). **Não aplicada no DEV** (D19): a aplicação persistente fica para a integração depois do merge do #53 (B4) |
| **P1.5** (T1.4) | `hi_memberships` | P1.4 | 0145 | número só cifrado; preferencial único | migration, cifra | **Concluído** (`9e702b27`): número só como ciphertext por clínica + HMAC de busca sobre clínica + operadora + número (D21) + últimos 4; paciente da mesma clínica (gatilho); operadora, plano e substituição por FK composta; um número ativo por operadora; uma preferencial por paciente; número, paciente e operadora imutáveis; substituição só para frente; runtime sem DELETE; exclusão definitiva do paciente leva o número. Provas: estático (7), **harness local 6 provas**, **ensaio no DEV com ROLLBACK 16/16** (com a 0144). Não aplicada no DEV (D19) |
| **P1.6** (T1.5) | `appointments.billing_mode`, `hi_appointment_coverages`, `hi_copayments` | P1.5 | 0148 | atendimentos existentes `particular`; trigger de snapshot respeitado | migration, trigger | **Concluído** (`bcead678`). **Modalidade:** coluna `particular` por padrão, sem reescrever a agenda (ADD COLUMN com DEFAULT constante; CHECK NOT VALID + VALIDATE); `convenio` só com o módulo ligado na clínica e só até a chegada (gatilho). **Cobertura:** validada no servidor (carteirinha do paciente e da operadora, contrato vigente do procedimento, exigência e situação da autorização: concedida, negada ou pendente), congelada quando o atendimento começa, e sai com o paciente. **Coparticipação:** previsto, calculado, conferido, confirmado, cobrável e recebido separados; nada cobrável antes da confirmação. **Rede de segurança em `lancamentos`:** recebível de atendimento de convênio só até o cobrável confirmado, por qualquer caminho. Provas: estático (8), **ponta a ponta 13/13**, **DEV com ROLLBACK 13/13** (atendimentos reais todos `particular`). Não aplicada no DEV (D19) |
| **P1.7** (T1.5) | `hi_authorizations`, `hi_authorization_items`, `hi_authorization_attachments`, `hi_authorization_events` | P1.6 | 0146 | gates | migration | **Concluído** (`10d153b8`): autorização só com evidência da operadora (CHECK); senha só cifrada; consumo append-only com trava, idempotência antes do saldo, exceção explícita e estorno único; o runtime não reescreve o consumido (privilégio por coluna) nem o histórico; versão a cada mudança; comprovante só como referência + SHA-256 (D20 revisada). Provas: estático (12), **harness local 29/29** (30 consumos simultâneos contra saldo 10 → 10), **ensaio no DEV com ROLLBACK 25/25**. Não aplicada no DEV (D19). Dependência formal de P1.6 dispensada: a autorização liga à carteirinha, não ao atendimento |
| **P1.8** (T1.6) | `hi_guides`, `hi_guide_items`, `hi_guide_snapshots`, `hi_guide_events` e `hi_files` (este último antecipado da P1.9 por causa do "vínculo com arquivos gerados") | P1.7 | 0147 | UNIQUEs de C.12 sem impedir a SP/SADT agrupada | migration, UNIQUE | **Concluído** (`71365f20`): guia de Consulta e SP/SADT. **Vínculos:** carteirinha, plano e autorização da mesma operadora; autorização do mesmo tipo (FKs compostas com `insurer_id` e `guide_type`); paciente, atendimento, profissional e guia principal coerentes (gatilhos). **Item:** só de contrato vigente, não substituído e com o valor do contrato; total pela conta do builder. **Sem cobrança dupla:** um procedimento por atendimento entre guias vivas e uma Consulta viva por atendimento; a SP/SADT agrupada continua permitida. **Número e idempotência:** número do prestador único por operadora; idempotência por chave de origem. **Estado:** o runtime só faz as transições editoriais; lote, envio, retorno e substituição ficam com o código do banco com dono. Conteúdo congela na conferência; reabertura gera nova revisão; a substituição encerra a original quando a substituta é aprovada; snapshot cifrado com SHA-256; histórico gravado pelo banco, só com nomes de campos; arquivos append-only em cadeia de versões; paciente com guia não é excluído. **Provas:** estático (14), harness local **24/24** (40 guias em paralelo → números 2..41; 20 tentativas no mesmo atendimento → 1 guia, contador +1), ensaio no DEV com ROLLBACK **26/26**. Não aplicada no DEV (D19). Achado corrigido na 0146: CHECK de motivo aceitava NULL |
| **P1.9** (T1.6) | `hi_batches`, `hi_batch_guides`, `hi_batch_events`, `hi_batch_returns`, `hi_glosses`, `hi_gloss_appeals`, `hi_payments` (o `hi_files` entrou na 0147); funções SECURITY DEFINER das transições de lote, envio e retorno da guia; FK de lote e recurso em `hi_files` | P1.8 | 0150, 0151* | gates; "enviada" só com registro manual ou recibo | migration | **Concluída** (12/11): 0150 (lotes, guias do lote, histórico, protocolo, retornos, 10 funções) + **0152** (`hi_glosses` com 6 estados, `hi_gloss_appeals` e itens, `hi_payments`, `hi_payment_allocations`, `hi_account_events`, visões `hi_guide_accounts` e `hi_payment_balances`, 10 funções SECURITY DEFINER presas à clínica da sessão; runtime só lê). Provas: lotes 16/16 e glosas/pagamentos 16/16 em Postgres descartável; cadeia unida com o #53 9/9. O conector com operadora é a P6.5/P9.4 |
| **P1.10** (T1.7) | `lancamentos.tiss_guide_id`/`health_insurer_id` + UNIQUE + troca do CHECK; `payment_transaction_kind += write_off`; política de repasse de convênio | P1.8, D3, D16 | 0152*, `financial/schema.ts` | **testes rigorosos antes de aplicar**: os lançamentos existentes continuam válidos (`VALIDATE` no DEV com dados reais de DEV); recebível de operadora aceito; órfão recusado; ADD VALUE não quebra código atual | migration tests do financeiro + DEV | **Concluída em ambiente isolado** (candidata 0153, não aplicada): `source_hi_guide_id`, `valor_glosado`, CHECKs, índice único e guardas |
| **P1.11** | reservado (sem tarefa; mantém a numeração estável) | — | — | — | — | — |
| **P1.12** (T1.8) | permissões e bundles (I.2) + incremento de claims | P1.4 | 0151*, `permissions.ts` | matriz de I.2 no `effective_permissions_v` do DEV | matriz, `security:inventory` | **Concluída (testada) em 17/11**: ver a nota de 17/11 no fim desta célula. Histórico: pendente. **15/11 (tarde):** exige migration (códigos novos, pacotes por papel em `role_permissions`, incremento de claims) e troca a base de acesso de `view:financial` para a matriz I.2 (recepção opera sem ver valores; financeiro fatura sem gerenciar cadastro; médica só o próprio atendimento). Desenho, riscos de composição com o #53 (0133 mexe na mesma visão) e pedido de autorização em coordenacao-migrations.md §19. Nenhuma migration criada neste ciclo. **15/11 (noite):** matriz completa por operação, defesa em profundidade, compatibilidade e decisões D-1 a D-8 em `docs/convenios/matriz-permissoes-i2.md`. Correção do §19: a 0162 **não** mexe na `effective_permissions_v`; é só de inserções. Candidata fora do journal; harness descartável de 12 provas escrito, **não executado** (máquina reservada). Sonda só leitura no DEV: 28 códigos, 0 overrides, nenhum perfil `financial`. Aplicação no DEV só com autorização (§20). **15/11 (noite, 2ª rodada):** **0162 SYNTHETIC REHEARSAL — PASS** (12/12 no job sintético, Actions 43774430786; §21); **0162 DEV APPLICATION — NOT AUTHORIZED**; D-3 (médica com acesso por posse) e D-5 (via de assinatura sem valores antes de retirar o PDF da recepção) revistos. Não concluída: falta a decisão, a aplicação no DEV e a P1.12-b **16/11 (fim do dia):** D-1 a D-8 **aprovadas**; **0162 aplicada no DEV** (03:12 UTC, pós-voo 14/14, coordenação §23); **P1.12-b implementada**: `rights.ts` (regras `view`, `configure`, `operate`, `operateOrBill`, `seeValues`, `bill`, `readReceipt`, `emittedDocuments`, `patientCharge`), portões nas actions, páginas e rotas, escopo próprio da médica por posse sem colunas de valor (prova `health-insurance-guide-scope-db.ts` 6/6). **Não concluída:** a D-3 foi aprovada com ativação só depois de validar no Preview, e a validação da I.2 no Preview com as contas de cada papel não foi executada (sem navegador remoto autorizado). **17/11 — concluída:** matriz I.2 validada no Preview com navegador remoto (`convenios-preview-e2e.yml`, Chromium no runner padrão): `convenios-i2-preview.spec.ts` **13/13** (dona, gestora, financeiro, recepção, médica D-3 e D-4, sem permissão, outra clínica, desativada, D-5 fases 2 e 3) e `convenios-i2-overrides-preview.spec.ts` **3/3** (concessão e revogação encerram a sessão antiga e valem no novo login; negativa vence o papel; nada atravessa clínicas). Valores conferidos na RESPOSTA do servidor; D-1/D-2 com as server actions chamadas direto pelo financeiro e pela recepção. Achado corrigido: a tela de carteirinhas mostrava a quem não tem visão ampla os pacientes de outra profissional (D-3). D-5: via de atendimento com rota auditada e botão (fase 2) e PDF completo/XML só para quem vê faturamento (fase 3), validados no Preview. Runs 43979250648 (`37db4866`) e 44010985449 (`4aaff544`). |
| **P1.13** (T10.5) | feature flag por clínica + interruptor e disponibilidade comercial na plataforma (sem plano fixo, D8); nada ligado por padrão | P1.4 | `hi_clinic_settings`, `src/lib/platform-settings`, painel de plataforma | desligado: nada aparece e o agendamento é só particular; ligar para uma clínica não afeta outras | unitários + e2e | Pendente **16/11 (fim do dia):** o interruptor chegou ao banco: **0164** `hi_module_switch_guard` aplicada no DEV (07:24 UTC; classe A recusada com o módulo desligado mesmo por caminho direto; classe C preservada; prova 9/9). Falta o painel de plataforma e o e2e. **17/11:** pendente por dependência de outra frente. O critério pede o interruptor e a disponibilidade comercial **no painel de plataforma** (super admin), desligado por padrão, com e2e. Hoje o módulo só é ligado por fixture (`hi_clinic_settings`). O painel fica em `src/app/(admin)`, compartilhado com o console do #57 (S-01); a mudança não foi aberta sem coordenação. O lado do banco (0164) e das telas (Convênios recusa operar com o módulo desligado) já está provado. **18/11 — backend e contrato concluídos, PARCIAL:** `src/contexts/health-insurance/platform.ts` (super admin com AAL2; disponibilidade comercial `convenios.available`, desligada por padrão; ligar exige assinatura com Convênios, D24, no serviço e no gatilho; motivo obrigatório; `super_admin_actions` + trilha da própria clínica; repetir não grava nada; lista paginada com campos mínimos). Prova de banco `health-insurance-platform-db.ts` **6/6** (nada ligado por padrão, desligar A não toca B e barra a classe A, ligar de novo, trial recusado no serviço e no banco, primeira configuração, paginação) e 7 unitários; auditoria das leituras privilegiadas §5. Falta o painel no console do #57 e o e2e (handoff-ui.md §15). **26/11 (noite) — PASS TÉCNICO LOCAL, PARCIAL:** tela no detalhe da clínica em `/admin` (`convenios-module-form.tsx`/`-section.tsx`, `actions/convenios-module.ts`): estado desligado por padrão, disponibilidade comercial e contrato; ligar/desligar com motivo e TOTP a cada mudança (step-up do impersonate), pelo serviço do Convênios; leitura de uma clínica registrada em `super_admin_actions`. Action 6, formulário 3, página e arch read-only verdes; banco 7/7. O #57 não toca esses arquivos. Falta o E2E autenticado (super admin com MFA no Preview: exige push). |
| **P1.14** (T1.9) | inventário de segurança das superfícies novas (contínuo) | P2+ | `scripts/security/inventory-lib.ts` | `security:inventory --check` verde | gate | **Concluída (testada) em 18/11**: `security:inventory --check` verde; as 88 superfícies de Convênios (actions e rotas) têm guarda de sessão (`session` ou `session-resource-gate`); o gate segue contínuo na CI e reprova superfície nova sem inventário |

Os números marcados com `*` são provisórios e devem ser reconferidos (E.5). P1.11 é só reserva: **não conta** nas 109 tarefas.

### P2 — Configuração de convênios

| ID (antigo) | Objetivo | Dependências | Arquivos | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **P2.1** (T2.1) | operadoras, planos e categorias: criar, editar, ativar e desativar | P1.4, P1.12 | `health-insurance/actions.ts`, `internal/insurers.ts` | auditado; sem acesso cross-tenant; desativada some do agendamento | unitários, integração | **Concluída (validada no Preview DEV)** (13/11, `67c2dee6`): operadora rascunho → ativa → suspensa → arquivada → reativada (nada apagado), registro ANS só no rascunho, ANS/CNPJ alfanumérico/CPF conferidos, planos com arquivamento; harness `health-insurance-config-db.ts` 13/13; E2E `convenios-config-preview.spec.ts` |
| **P2.2** (T2.2) | credenciamento da clínica e do profissional por plano e vigência; perfil TISS | P2.1 | `internal/credentials.ts`, `internal/professional-profile.ts` | sem perfil TISS vira pendência, não erro; sugestão a partir do CRM sempre confirmada | U1 | **Concluída (validada no Preview DEV)** (13/11, `061e9ad9`): credenciamento da clínica e habilitação do profissional por plano (ou "todos os planos" só de propósito) e vigência; encerrar/suspender/reativar/nova vigência com motivo e histórico; regra única na agenda (cobertura), guia (montagem e atualização), sessão SP/SADT e conferência da solicitação; harness 7/7, unitários, 8 harnesses ajustados; jornada E2E registra pela tela |
| **P2.3** (T2.3) | contratos por procedimento: tipo de guia, TUSS vigente, valor, vigência, autorização, coparticipação e retorno | P2.1, P1.3 | `internal/procedure-contracts.ts` | TUSS inexistente ou fora de vigência recusado; alteração cria versão; histórico intacto | U2 | **Concluída (validada no Preview DEV)** (13/11): itens de contrato com TUSS da tabela 22 oficial vigente, valor, coparticipação (fixa ≤ valor; percentual 2 casas), autorização e retorno; append-only: reajuste a partir de uma data encerra a versão anterior na véspera (o passado mantém o preço — seleção real `selectEffectiveContract`), corrigir e encerrar criam versão; revisões simultâneas → uma vence; histórico |
| **P2.4** (T2.4) | identificação do prestador; normalização de CNPJ alfanumérico; CNES ou declaração de ausência (9999999) | P2.1 | `internal/clinic-settings.ts` | CNPJ inválido vira pendência; 9999999 só com declaração; decidir com o fundador a troca do validador compartilhado (R16) | unitários | **Concluída (validada no Preview DEV)** (13/11): PJ/PF, nome do contratado (≤ 70), CNES de 7 dígitos ou declaração de ausência (9999999 só pela declaração); salvar nunca liga o módulo (habilitação é do Qoro) |
| **P2.5** | configurações por operadora: versão TISS, código de validação, prazo de envio, tipo de identificação, conector, credenciais cifradas | P2.1 | `internal/insurer-settings.ts` | Zod; credencial nunca volta ao cliente | unitários, segurança | **Em execução (engenharia independente feita)** (14/11, `7782f55c`; testes da ação em 14/11 noite): regras contratuais usadas pelos serviços; credenciais cifradas com rotação e revogação (harness 5/5, ações 7/7); contrato do conector (resultado, limite de tempo com aborto, retentativa só idempotente, circuito por operadora; transporte padrão recusa sempre — 5 unitários); painel "Conexão com a operadora". **Bloqueado por operadora real**: checklist da conexão (C1–C10) em docs/convenios/homologacao-operadora.md §2.1 |
| **P2.6** (T2.5) | telas Configurações › Convênios no design system: lista, detalhe, gavetas, estados vazio, carregando e erro, histórico, confirmação de ação irreversível, termos explicados | P2.1–P2.5 | `configuracoes/convenios/*`, `settings-navigation.ts` | 375/768/1024/1440 sem rolagem lateral; acessível; só com permissão | componente, e2e, capturas | **Concluída (validada no Preview DEV)** (13/11): `/convenios/configuracao` (prontidão, prestador, operadoras, perfil TISS) e `/convenios/configuracao/operadoras/:id` (dados, situação, planos, contratos, versões, histórico); desktop e celular sem rolagem lateral (o E2E achou e corrigiu o transbordo do `sr-only`, `bf59cbc3`); só com permissão. Item de menu e atalho em Configurações dependem da branch de UI |
| **P2.7** | importação de tabela contratual por planilha (CSV/XLSX), com pré-visualização, validação por linha e confirmação | P2.3 | `internal/contract-import.ts`, tela | linha inválida não entra; tudo auditado em `hi_contract_imports` | unitários, e2e | **Concluída (validada no Preview DEV)** (14/11, `c5841aa1`): CSV/XLSX (leitor próprio, fórmula nunca executada), prévia pela MESMA regra da tela numa transação desfeita, resultado por linha, política atômica mostrada antes, aplicação revalidada (efeito diferente da prévia desfaz), sha256 não aplica duas vezes, histórico; o item importado é usado pela cobertura; harness 9/9, unitários 7, E2E pela tela |

### P3 — Pacientes

| ID (antigo) | Objetivo | Dependências | Arquivos | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **P3.1** (T3.1) | carteirinhas: vincular, editar (nova versão), desativar, preferencial | P1.5, P2.1 | `internal/memberships.ts` | edição não muda guia antiga; um preferencial | U9, integração | **Concluída (validada no Preview DEV)** (13/11): `/convenios/carteirinhas` — cadastro com número só cifrado + HMAC D21 (clínica:ANS:número) + final 4; substituição encadeada; validade/plano/titularidade; desativar/reativar; uma preferencial; número completo só pela leitura auditada (finalidade atendimento); trial recusado pelo D24 |
| **P3.2** (T3.2) | aba "Convênios" na ficha | P3.1 | `pacientes/[id]/*` | número mascarado; completo só com `operate:convenios` e auditado | componente, e2e | **Concluída (validada no Preview DEV)** (14/11, `4078a474`): `/pacientes/[id]?tab=convenios` só com ver o financeiro (a mesma regra de todo o módulo; a guia mostra valor), deep-link sem permissão cai na visão geral; carteirinhas mascaradas (vencida destacada), cobertura dos próximos atendimentos, autorizações sem a senha, histórico de guias com o rótulo da lista ("Consulta 1"); estados pela mesma decisão do banco (D24); único atalho leva a Carteirinhas. Provas: harness 14/14, unitários 8 + página 6, E2E no Preview (etapas da ficha 2/2 no Preview `e552a692` (teclado, outra clínica 404, vazio, duas carteirinhas com uma vencida, rótulo "Guia de consulta nº", trial, suspensa; desktop, celular, médica sem a aba), depois da jornada r4 com 21 etapas verdes no `1291e8fc`; jornada completa no SHA final pendente (o encaixe é recusado depois das 23h30 pela agenda)). Separar uma consulta assistencial sem valores é decisão pendente (handoff-ui.md §4) |
| **P3.3** | pendências pré-consulta na agenda do dia (carteirinha ausente ou vencida, autorização faltando, perfil TISS incompleto) | P3.1, P4.1 | agenda | lista de pendências com ação para resolver | componente, e2e | **Concluída em 25/11 (na composição):** faixa "Convênios de hoje" na agenda oficial do #56 (`AgendaInsuranceStrip`, patch `56-agenda-p33-p52`), pendência pré-consulta com o link para resolver em Convênios só para quem opera; E2E da agenda na tripla. **Implementada e validada em parte** (13/11): `/convenios/atendimentos` lista os próximos atendimentos de convênio com a situação da cobertura e o que falta, e registra/corrige a cobertura (inclusive remarcado); o selo na própria agenda depende da branch de UI |

### P4 — Agendamento

| ID (antigo) | Objetivo | Dependências | Arquivos | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **P4.1** (T4.1) | `billingMode` na criação; filtro de elegibilidade; cobertura e coparticipação estimada gravadas | P1.6, P2.2, P2.3, P3.1, P14.1 | `scheduling/types.ts`, `internal/appointment-core.ts`, `actions.ts`, `healthInsuranceApiV1` | particular idêntico; combinação não aceita recusada no backend | unitários, integração, regressão | **Concluída (validada no Preview DEV)** (13/11): `billingMode` no INSERT do Scheduling (agendar, encaixe, recorrência; padrão particular); escolha conferida antes de criar; cobertura e coparticipação estimada gravadas logo depois; convênio sem preço por meio de pagamento nem valor ajustado; remarcação mantém a modalidade (antes virava particular — corrigido) |
| **P4.2** (T4.2) | valor do contrato; política `absorb_fees`; sem método comercial | P4.1 | `appointment-core.ts` | CHECK de preço satisfeito | unitários | **Concluída (testada) em 18/11**: entregue junto com a P4.1 (13/11) e nunca marcada. O schema recusa preço por meio de pagamento e valor ajustado no convênio (`billing-mode-schema.test.ts`), o core recusa método comercial em qualquer caminho (`assertCommercialPriceInput`), o CHECK `appointments_commercial_price_snapshot_chk` (0108) fica satisfeito com `absorb_fees` e o valor do contrato entra na cobertura (`coverage-service`, `expected_value_cents`); 9/9 unitários em 18/11; Preview com a P4.1 |
| **P4.3** (T4.3) | troca de modalidade até `chegou`; depois, só pelo fluxo de correção | P4.1 | `scheduling/actions.ts`, `internal/coverage.ts` | histórico; troca pós-atendido recusada com orientação | unitários | **Concluída (validada no Preview DEV)** (14/11, `e6e91139`): troca particular ↔ convênio pela linha da agenda até a chegada, com motivo; uma transação faz pré-condições (guia viva, coparticipação além da estimativa, pagamento do paciente recebido, recebível), troca (Scheduling, `changeBillingModeTx`), cobertura (ou cancelamento sem apagar) e evento; o Payments anula o link particular aberto; remarcação leva a cobertura (R50); harness 9/9, unitários, E2E pela tela |
| **P4.4** (T4.4) | tela de agendamento: "Forma de atendimento", opções filtradas, carteirinha preferencial, alertas | P4.1 | `agenda/new-appointment-drawer.tsx` | nada muda sem convênio; acessível | componente, e2e | **Concluída (validada no Preview DEV)** (13/11): "Forma de atendimento" no Novo atendimento (só com o módulo habilitado): operadora, plano, carteirinha mascarada (preferencial pré-escolhida), tipo de guia; nada muda sem convênio |
| **P4.5** (T4.5) | guardas: sem sinal, sem link do saldo cheio, sem régua para convênio; métrica `patient_charge_blocked` | P4.1, P10.1, P14.1 | `deposit-candidates.ts`, `payments/policy.ts`, `remainder-charge.ts`, `dunning-candidates.ts` | zero cobrança indevida; particular inalterado | caracterização + novos | **Concluído** (`bcead678`). Sinal (inclusive o pedido pela IA) e link do saldo só para atendimento `particular` (filtro nos candidatos do Scheduling, dono da modalidade); régua não persegue recebível de atendimento de convênio; reconcile do financeiro só para particular. Prova ponta a ponta: o convênio não aparece nos candidatos e `patient_charges` fica vazio; o particular continua aparecendo. Métrica `insurance.patient_charge_blocked` no desvio do financeiro (os filtros de candidatos não emitem métrica). A dependência formal da P4.1 (tela) não impede as guardas, que valem para qualquer origem da modalidade |
| **P4.6** | regras de retorno contratual (prazo; tipo de consulta 2; faturável ou não) aplicadas na cobertura e na guia | P2.3, P4.1 | `internal/coverage.ts`, `guide-assembler` | retorno dentro do prazo marcado conforme o contrato; editável antes da aprovação | unitários | **Concluída (validada no Preview)** (15/11, manhã; implementada na madrugada): prazo e "faturável" no contrato (configuração e importação, 1–365 dias); o montador marca retorno pela data do atendimento anterior: não faturável → sem guia nem número (`skipped_return`); faturável → tipo de consulta 2. **Edição antes da aprovação (D11):** migration **0161 candidata** (`hi_guides.consulta_overrides` com CHECK de forma, gatilho que congela depois da conferência, UPDATE só nessa coluna); serviço `consulta-overrides-service.ts` (só Consulta em edição, versão otimista com trava, códigos conferidos na terminologia da guia e vigentes na data); a emissão usa o ajuste; ação `updateConsultaFieldsAction` com auditoria; painel "Dados da consulta" no detalhe da guia. Provas: `health-insurance-consulta-overrides-db.ts` 9/9 (CHECK, RLS, concorrência 3×, gatilho até para superusuário, emissão com e sem ajuste, reabertura com revisão 2), unitários (5 do módulo puro, 4 de ação, 1 de página). **Complemento (15/11, tarde):** acessibilidade do painel no Preview (axe WCAG 2.0/2.1/2.2 A/AA sem violação no painel fechado, aberto e no celular; ordem de foco por teclado; foco ao abrir e ao fechar; recusa com `role="alert"`; dica ligada ao campo); leitor de tela real **não** testado (sem NVDA/VoiceOver nesta máquina): sem declaração de conformidade WCAG 2.2 AA integral. **Fechamento (15/11, manhã):** 0161 aplicada no DEV com a autorização específica do fundador (coordenacao-migrations §18; ensaio por restauração 8/8, 26 harnesses do código publicado com a 0161, pós-voo 13/13). Harness 10/10: a 10ª prova recusa o ajuste em trial e com a clínica suspensa. Jornada no Preview 25/25 no `2273f96d`: padrões da D11 sem obrigar mudança; ajuste por teclado que persiste ao recarregar; celular sem rolagem lateral; recepção vê sem botão e a médica não abre a guia; conferida congela; duas aprovações simultâneas dão uma emissão só; devolvida, ajustada de novo e reemitida como revisão 2, com a 1 no histórico; o XML do lote leva tipo 1, regime 01, acidente 9 e a observação. Histórico legível ("Dados da consulta ajustados (etapa: …)") no `c5fce3fa`. Usuário desativado é barrado pelo portão comum (`requireUser` → `USER_DISABLED`, tenant-context.test.ts). Evidência em `evidence/tiss-ciclo-2026-11-15-0161-dev/` |
| **P4.7** | séries recorrentes e importação de agenda com convênio; sessões ligadas à mesma autorização | P4.1, P6.1 | `scheduling/recurrence*`, `appointment-import` | cada ocorrência com cobertura; consumo da autorização correto | unitários, integração | Pendente **18/11 — PARCIAL:** séries prontas e provadas: a cobertura entra em cada ocorrência (função da agenda para a série) e a guia de Consulta passou a CONSUMIR a autorização (uma unidade por atendimento, idempotente; o gatilho da 0146 confere o saldo sob trava; sem saldo, a guia fica "pendente de dados" com `AUTHORIZATION_EXHAUSTED`). **Achado corrigido:** antes, a guia ligava a autorização concedida sem conferir a quantidade e uma série inteira usava a mesma autorização de 1 unidade (provado por mutação). Prova `health-insurance-series-authorization-db.ts` **4/4** (série de 3 com autorização de 2; reentrega; corrida com 1 unidade). **Falta:** a importação de agenda com convênio, que depende de decisão (faturar ou não atendimentos históricos; `decisoes-pendentes.md`). **26/11 (noite):** segue PASS TÉCNICO LOCAL (0169 candidata: banco 8/8, unitários 5/5); falta aplicar a 0169 no DEV (depois do merge do #64 e do rebase) e o E2E autenticado. Não conta. |

### P5 — Recepção, check-in e coparticipação

| ID (antigo) | Objetivo | Dependências | Arquivos | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **P5.1** (T5.1) | estados administrativos da cobertura e pendências | P1.6, P4.1 | `internal/coverage.ts` | nenhum estado bloqueia o atendimento clínico | unitários, integração | **Concluída (testada) em 18/11**: estados em `coverage-service` (pronta, incompleta, aguardando autorização, negada; senha vencida vira pendência). Prova `health-insurance-coverage-states-db.ts` **3/3** no job sintético: um atendimento em cada estado passa por chegada, atendimento, prontuário assinado e conclusão pelo caminho real sem recusa de Convênios; depois, a pronta vira guia e as outras viram pendência de faturamento com o responsável (no máximo guia "pendente de dados"), sem cobrança ao paciente |
| **P5.2** (T5.2) | resumo administrativo na agenda e no consultório | P5.1 | telas | conforme o perfil; carteirinha mascarada | componente, e2e | **Concluída em 25/11 (na composição):** resumo "Convênio do atendimento" no consultório (operadora, carteirinha mascarada, situação, sem valor) e a faixa da agenda; E2E na tripla. Pendente |
| **P5.3** | ciclo da coparticipação: estimar, conferir, confirmar, cobrar (Asaas se a política permitir), pagar, estornar, ajustar | P5.1, P10.5 | `internal/copay-service.ts`, telas | nada é cobrado sem confirmação; estorno pelo fluxo existente | unitários, integração, e2e | **Concluída (testada; pagamento homologado no Sandbox)** (14/11): estimar, conferir, confirmar, cobrar e pagar (P10.5, Sandbox); estornar pelo livro ou direto no Asaas (R54: coparticipação "estornada" pela 0158; parcial mantém "paga" com recebível parcial — `health-insurance-copay-charge-db.ts` §10); dispensar/cancelar com motivo. Estorno no Sandbox não homologado (a única fixture paga não foi estornada) |

### P6 — Autorizações

| ID | Objetivo | Dependências | Arquivos | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **P6.1** | domínio: pedido, itens, estados (C.8), número, senha, validade, comprovantes (Storage privado), histórico, consumo por sessão, vínculo com itens de guia | P1.7 | `internal/authorizations.ts` | "autorizada" só com número ou recibo real e autor; consumo nunca passa do autorizado | unitários (estado, consumo), integração | **Em execução (15/11, tarde).** Já existia pela solicitação SP/SADT (P6.2): pedido com itens, resposta com evidência (número, senha cifrada, protocolo, autor), negativa, cancelamento, histórico, consumo por sessão na guia e vínculo com o item (harness da SP/SADT). Novo: `internal/authorization-rules.ts` (transições C.8, estado mostrado "consumida"/"vencida", comprovante conferido pelos primeiros bytes; 7 unitários) e `internal/authorizations.ts` (vencimento da senha pela data da clínica, comprovante cifrado no armazenamento privado com compensação, leitura auditada com SHA-256). Harness `health-insurance-authorization-db.ts` **8/8** em Postgres descartável. **Concluída (15/11, tarde).** Também o pedido manual da Guia de Consulta e a resposta da operadora (`requestManualAuthorizationTx`, `recordManualAuthorizationResponseTx`; evidência, datas, número único, quantidades, versão, D24). Harness **12/12**. A tela de registro e o envio do comprovante são a P6.3 |
| **P6.2** | SP/SADT de **solicitação**: gerada a partir da solicitação de exame do prontuário (API pública do `clinical`) ou do plano de sessões; itens TUSS escolhidos pela recepção (busca), sem redigitar dado clínico | P6.1, P8.5 | `internal/sadt-request.ts`, integração com `clinical` | sem `indicacaoClinica` automática (D17); PDF oficial | unitários, e2e | **Concluída (validada no Preview DEV)** (12/11): solicitação persistida (0156) + documento oficial do pedido à operadora (`sadt-request-document.ts`: XML SOLICITACAO_PROCEDIMENTOS validado no XSD + PDF do modelo oficial, congelados e cifrados em `hi_files`, idempotente) + rota autenticada `/financeiro/convenios/solicitacoes/:id/pdf` (lê o arquivo guardado, SHA-256, auditoria, 404/409/429); harness 11/11; E2E no Preview: registrar → conferir → documento → PDF 200 → autorização parcial → sessão ligada |
| **P6.3** | telas: fila de pendentes, vencimentos, registro, comprovantes | P6.1 | `convenios/autorizacoes/*` | acessível e responsiva | componente, e2e | **Concluída (testada) em 17/11**: ver a nota de 17/11 no fim desta célula. Histórico: pendente. **15/11 (noite):** não iniciada. O domínio (P6.1) está pronto e o guard novo (D24 + módulo) já vale no pedido e na resposta. O critério pede e2e no Preview (Playwright), que não roda no notebook e não tem job sintético (precisa de conta e credencial do Preview): a tela pode ser feita e testada por componente, mas só fecha com o e2e autorizado. **16/11 — em execução (fatia 1):** `/convenios/autorizacoes` (fila com 4 blocos: vencendo ou acabando pelo cálculo da P6.6, aguardando a operadora, concedidas, encerradas) e `/convenios/autorizacoes/[id]` (procedimentos e saldo, resposta, comprovantes só com metadados, histórico); formulário da resposta da Consulta (`_lib/authorization-ui.tsx`) e a action `recordConsultaAuthorizationResponseAction` pelo `write()` (portão, clínica e autor da sessão, auditoria sem a senha). Testes: 5 da action, 5 do formulário, 9 das telas. A SP/SADT responde pela solicitação. **Falta:** envio e leitura do comprovante (limite global das actions é 4,25 MB e o domínio aceita 10 MB; o `next.config` é compartilhado e não foi mudado), o pedido manual da Consulta na tela e o **e2e** (`e2e/convenios-authorizations-preview.spec.ts` + fixture `setup-authorizations`, preparados e **não executados**: sem navegador remoto autorizado e sem Chromium pesado no notebook; BLOCKED por infraestrutura) **16/11 (fim do dia):** comprovante da autorização **até 10 MB em partes de 3 MiB** sem mudar o `next.config` global (token selado com a chave da clínica, partes cifradas no bucket privado, montagem conferida por tamanho e SHA-256, anexo pelo domínio com tipo pelo conteúdo e auditoria), download pela rota `/financeiro/convenios/comprovantes/[id]` (regra `readReceipt`, leitura auditada, 404 sem oráculo), limpeza de envio abandonado na manutenção. Achado corrigido: a conferência de órfãos podia apagar comprovantes registrados. Provas: 4 unitários, 36 das actions, telas, rota, `health-insurance-receipt-upload-db.ts` 4/4 no job sintético (43908184912). **Não concluída:** o e2e no Preview não foi executado (sem navegador remoto autorizado). **17/11 — concluída:** e2e no Preview `convenios-authorizations-preview.spec.ts` **4/4** (run 44199425344, `303d6b23`): fila e detalhe, resposta da operadora com evidência, comprovante pequeno e de exatamente 10 MB em partes com download e SHA-256 conferidos, reenvio idempotente, acima do limite e tipo falso recusados, recepção baixa, médica, outra clínica e sem sessão recebem 404/sem PDF; axe A/AA sem violação; celular (390 px): fila, detalhe e formulário sem rolagem lateral e axe sem violação (run 44209098997, `07a3913d`). |
| **P6.4** | porta `OperatorConnector` + `ManualAdapter` (padrão) | P6.1 | `internal/connectors/*` | o manual é o comportamento padrão e completo | unitários | **Concluída (15/11, tarde).** `internal/connectors/operator-connector.ts` (porta: 7 operações do WSDL), `manual-adapter.ts` (passos e a tela/ação de registro que existem hoje) e `resolve-connector.ts` (sem homologado é manual; credencial guardada não liga envio; eletrônico fora do ar volta ao manual sem estado falso; pedido de outra operadora não é transmitido). 8 unitários, incluindo o contrato com as rotas e os textos das telas. O transporte SOAP é a P6.5 (B5) |
| **P6.5** | `TissSoapAdapter` genérico (WSDL 4.03.00: lote, solicitação e status de autorização, elegibilidade, status de protocolo, demonstrativo, recurso), credenciais cifradas, circuito, timeouts | P6.4, P9.1, P12.5 | `internal/connectors/tiss-soap/*` | testado contra stub que valida o envelope pelo XSD; **sem operadora, estado máximo "Testado"** | contrato + stub | **Concluída no teto "Testado" (19/11, madrugada).** `tiss-soap/operations.ts` (as 7 operações com os nomes do `tissWebServicesV4_03_00.xsd`; três conteúdos mudam de nome no webservice), `ws-message.ts` (monta o `*WS` a partir da `mensagemTISS` validada, com o login no fim do cabeçalho e o hash recalculado; lê a resposta com o leitor estrito e confere o namespace), `tiss-soap-adapter.ts` (HTTPS obrigatório, sem redirecionamento, teto de resposta; tempo, retentativa e circuito da P2.5; consulta repete, envio só com deduplicação declarada; resposta só vira aceita depois de XSD, hash, origem = registro ANS da operadora e lote conferidos; senão `invalid_response`), `credential.ts` (único ponto que decifra, P12.5), `stub-operator.ts` (operadora local que valida no XSD, confere hash, login e destino e responde `tissFault`). Mensagens novas de consulta em `tiss/messages/consultas-operadora.ts` (válidas no XSD da `mensagemTISS`). Motor XSD com entrada do webservice (`getTissWsXsdEngine`). Provas: 18/18 no adaptador, 29/29 nos conectores, 553 na pasta TISS, credenciais 6/6 em Postgres 17. **Sem endereço, SOAPAction ou codificação de senha inventados:** vêm da homologação (configuração). Registro de produção vazio (gate) |
| **P6.6** | alertas de senha vencendo e de sessões autorizadas acabando | P6.1, P12.6 | cron `insurance-reconcile` | alerta antes do vencimento | unitários | **Concluída (testada) em 17/11**: ver a nota de 17/11 no fim desta célula. Histórico: pendente. **15/11 (noite):** não iniciada. Depende da P12.6 (o cron `insurance-reconcile` não existe; criar um cron mexe no `vercel.json`, comum a todas as branches). O cálculo dos alertas (sobre `expireAuthorizationsTx` e `remainingQuantity` da P6.1) pode ser feito antes, como função pura com unitários, mas a tarefa só fecha com a entrega do alerta. **16/11 — em execução:** `internal/authorization-alerts.ts` (senha vencendo de 0 a N dias antes, na data da clínica; sessões acabando depois de usadas; política validada; chave estável por alerta para a entrega não repetir aviso; 17 unitários). O teste pegou um defeito: validade malformada sumia como "vencida" sem alerta, porque o estado mostrado compara texto; agora falha alto. A tela da P6.3 mostra os alertas na leitura. **Falta a entrega**, que depende da escolha de onde roda o cron (P12.6) **16/11 (fim do dia):** decisão do fundador: a manutenção roda no fim do `financial-reconcile`, depois das obrigações financeiras, sem cron novo. Vence as autorizações a cada execução e, na janela das 06:00 de Brasília, emite o resumo diário só com contagens (senha vencendo, sessões acabando, pedido parado, revisões, cancelamentos). Falha ou falta de tempo não interrompe o financeiro (teste da rota). Provas: 21 unitários de manutenção e rota, `health-insurance-maintenance-db.ts` 6/6. **Não concluída:** o alerta chega à clínica só na tela da P6.3 (na leitura); não há entrega ativa (aviso no app ou e-mail) definida. **17/11 — concluída com entrega validada:** migration **0166** `hi_authorization_alerts` (um aviso por fato; aberto → visto pela pessoa da sessão ou encerrado como obsoleto; entrega com lote, tentativas e carimbo; só com o módulo ligado; RLS), **aplicada no DEV** (17/11 23:11 UTC, 6,2 s, pós-voo 7/7). A manutenção do fim do `financial-reconcile` cria os avisos (senha vencendo, vencida, sessões acabando, operadora demorando) a cada hora e quando algo vence, encerra o obsoleto e pede a entrega pelo outbox (até 3 lotes por clínica em 24 h, ponto de salvamento para nunca desfazer o vencimento). Canal: o e-mail transacional existente (Resend) a quem opera Convênios, só com contagens. **Prova no DEV pelo caminho real** (`deliver-alerts`, evidência `tiss-ciclo-2026-11-17-0166-dev/p66-entrega-dev-AV1117A.json`): aviso criado pela manutenção, worker do outbox com o handler real, Resend `delivered`, recebido no inbound consentido sem dado de paciente, desativada e médica sem e-mail, segunda rodada sem aviso novo, "visto" com a pessoa da sessão. Prova sintética 9/9; handler 10 unitários; tela com o painel "Avisos enviados à clínica". Achados corrigidos no caminho: gatilhos da 0166 sem `SECURITY DEFINER` (42501 em `hi_session_actor`, pego pela prova antes do DEV). |

### P7 — Guia de Consulta

| ID (antigo) | Objetivo | Dependências | Arquivos | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **P7.1** (T6.1) | numeração de guia, lote, transação e recurso | P1.4, P1.8 | `hi_next_counter` (0144), `tiss/numbering.ts`, `internal/numbering.ts` | 100 chamadas concorrentes dão números únicos | concorrência | **Concluído** (`9e702b27`): alocação atômica no banco (`INSERT … ON CONFLICT DO UPDATE … RETURNING`, SECURITY INVOKER) na transação do documento; formato com limites do XSD, sem truncar; ordem canônica contra deadlock. Provas no harness local: **400 alocações concorrentes em 24 conexões = 1..400**, independência por clínica/tipo/escopo, rollback devolve o número, retentativa da transação inteira não pula, RLS, limite 999999999999 recusado; no DEV com ROLLBACK: sequência, independência, RLS e `anon` sem EXECUTE |
| **P7.2** (T6.2) | `GuideAssembler` Consulta | P2.x, P3.1, P4.1 | `tiss/assembly/consulta-assembler.ts` | puro; teste prova a ausência de CID; padrões D11 | U3 | **Concluído** (`80236869`): montador puro e escolha do contrato vigente (plano específico antes do geral, versão substituída ignorada, ambiguidade apontada); retorno dentro da janela vira tipo 2 ou não gera guia; pendências com responsável; a guia montada passa no validador com a terminologia real e gera lote com hash conferido. 12 testes. A ligação com os cadastros reais é da P7.4 |
| **P7.3** (T6.3) | `GuideValidator` Consulta: regras de B.10.9 e B.10.13 (CBO `999999` recusado no executante) | P7.2, P1.3 | `…/consulta/validator.ts` | cada regra com teste positivo e negativo | U4 | **Concluído** (`71dc5b46`): 36 regras negativas + positivos com a terminologia real 202609; a ordem P7.2 → P7.3 era só sequência, o validador recebe os dados prontos |
| **P7.4** (T6.4) | handler de conclusão (genérico por tipo) + reconcile "convênio sem guia" | P7.1–P7.3, P1.6 | `internal/billing-recovery.ts`, `billing-gap-policy.ts`, `billing-reconcile.ts`, `billing-gap-candidates.ts`, `billing-gap-actions.ts`, `handlers/insurance-completed.ts`, 0149 | reentrega não duplica; particular não cria guia | U10, E8, E9 | **Concluído** (`b450a560`). Um caminho só para o evento, o reconcile (no cron `financial-reconcile`, sem cron novo) e a correção administrativa: todo convênio concluído termina com guia pronta para conferência ou com **pendência persistente** (0149) com motivo exato, responsável, recuperação automática ou humana, estado do evento de conclusão e tentativas. Fechar exige prova no banco (guia viva pronta, retorno não faturável, atendimento não concluído, ou decisão humana com motivo). Guia automática em edição é reavaliada (mesma guia, mesmo número) quando chegam contrato, carteirinha ou autorização da operadora; guia mexida por usuário nunca é sobrescrita. Cobertura depois do atendimento só por correção com pendência aberta, nota e autor. Falha técnica: savepoint, espera crescente, suporte depois de 8 tentativas. Prova **19/19**: evento perdido, duplicado, fora de ordem; worker interrompido; falha temporária e persistente; cobertura cadastrada depois; contrato corrigido; autorização depois da consulta; duas reconciliações simultâneas; particular; cancelado; guia emitida; guia substituída; prova no banco; RLS; nenhuma cobrança; LGPD. A SP/SADT automática é a P8.7 |
| **P7.5** (T6.5) | ciclo de vida genérico: estados, edição controlada, aprovação, cancelamento, substituição, histórico | P7.4 | `internal/guide-lifecycle.ts`, `internal/guide-issuance.ts` | transições inválidas recusadas; "enviada" só com registro | U6 | **Concluída (testada) em 16/11 (fim do dia)**: ver a nota de 16/11 no fim desta célula. Histórico: em execução. No banco (0147): estados, edição controlada, reabertura, cancelamento, substituição e histórico. **Emissão (este ciclo):** `approveConsultaGuide` faz permissão fresca, leitura auditada da carteirinha da guia e uma transação que monta o conteúdo a partir do conferido, valida com a terminologia da versão da guia, cifra e aprova. Prova **6/6**: corrida deixa um snapshot; reprovação não emite; revisão 2 preserva a 1; adulteração recusada e auditada. Falta: ações das demais transições e a tela (P7.7). **15/11 (noite, 2ª rodada):** a reabertura já existe ("devolver" uma guia aprovada é a transição `approved → ready_for_review`, com motivo e revisão nova); a aprovação passou a gravar `health_insurance.guide.approved` em `audit_events`, na mesma transação da emissão; conferir, devolver, ajustar e emitir exigem também o módulo ligado. **Falta**, e por isso continua em execução: a **substituição** de guia já enviada (exportada, enviada ou em análise → substituída, com a substituta ligada por `replaces_guide_id`, que o banco da 0147 aceita). Não há action nem tela para ela. É regra de domínio com a operadora: não foi inventada neste ciclo. **16/11 — estudo do contrato** (`docs/convenios/substituicao-guia.md`): o XSD 4.03.00 tem `cancelaGuia`/`reciboCancelaGuia` com `statusCancelamento` (Tabela 46 da TUSS: 1 cancelado com sucesso … 6 protocolo inexistente) e **não** tem campo de "guia substituta"; para a operadora, substituir é cancelar a original e enviar guia nova. Lacuna: a 0147 marca `replaced` na aprovação da substituta sem registro do recibo de cancelamento (risco de cobrança dupla). Desenho, efeitos e 8 testes documentados. **Depende** de decisão (exigir o recibo situação 1, recomendado), da operadora piloto (B5) e de migration nova **16/11 (fim do dia) — concluída:** regra do fundador (substituta só vira substituição com o recibo de cancelamento da operadora, Tabela 46 situação 1). Migration **0165** `hi_guide_cancellations` (pedidos e recibos, guardas, gatilho `hi_guides_bz_replacement_receipt` que recusa aprovar a substituta sem cancelamento confirmado), **aplicada no DEV** (07:55 UTC, pós-voo 8/8, coordenação §23). Serviço `internal/guide-cancellation-service.ts`, XML `cancelaGuia` (`tiss/messages/cancela-guia.ts`) validado no XSD oficial, actions com portão e auditoria, tela de substituição na guia (pedir, registrar o recibo, baixar o XML, criar a substituta). Prova `health-insurance-guide-cancellation-db.ts` **9/9** no job sintético (43825927031 e seguintes). Limites: sem operadora real (o recibo é registrado por pessoa, com canal e protocolo, nunca fabricado); e2e da tela não executado. **17/11 — validada no Preview:** `convenios-p75-preview.spec.ts` **5/5** (run 44205907092, `f6ff446f`): guias conferidas, aprovadas e levadas à operadora pela tela (lote, XML no XSD, envio, protocolo); pedido com motivo e XML `cancelaGuia` baixado; recibo 4 não libera; recibo 1 confirma; substituta conferida e aprovada; original "Substituída" com histórico; recibo 2 recusa; recepção e outra clínica recusadas. **Achado do E2E, corrigido:** o servidor criava a substituta sem o recibo 1 quando chamado direto e devolvia a substituta de outra guia para uma chave reaproveitada; agora exige a original na operadora e o cancelamento confirmado, e recusa a chave de outra guia (prova de banco 10/10). |
| **P7.6** (T6.6) | PDF oficial da Consulta (campos 1–29) | P7.2 | `src/lib/pdf/guia-consulta.tsx`, rota | 29 rótulos no PDF; comparação visual com o modelo oficial (P13.7) | `pdfjs` + captura | **Concluída** (12/11, `88858789`): `tiss/print/` (layout extraído do PDF oficial, 28 campos), bloco do impresso congelado no snapshot na emissão, `renderIssuedGuidePdf` pela leitura auditada `guide_pdf`; testes de conformidade (22) e verificação visual (P13.7). A rota de download e a persistência do PDF são da P12.7 |
| **P7.7** (T6.7) | tela da guia (todos os tipos): pendências no topo com ação, edição, PDF, aprovação, histórico | P7.5, P7.6 | `financeiro/convenios/guias/[id]/*` | médico vê só os próprios atendimentos | componente, e2e | **Concluída (validada no Preview DEV)** (12/11): E2E de navegador (`e2e/convenios-preview.spec.ts`) — guia de Consulta conferida → aprovada/emitida → PDF oficial 200 do snapshot; recepção vê sem ações; médica sem acesso; dois cliques = uma transição; desktop e celular sem erro nem rolagem horizontal |

### P8 — Guia SP/SADT

| ID | Objetivo | Dependências | Arquivos | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **P8.1** | modelo SP/SADT: itens, solicitante e executante, equipe, autorização, valores, guia principal | P1.8 | `internal/guides/sp-sadt/types.ts` | cobre `ctm_sp-sadtGuia` (B.10.3), sem outras despesas (D13) | tipos + testes | **Concluído** (`06377f7a`): modelo e elemento XML na ordem do XSD; valores em centavos com fator e arredondamento testados; 6 XMLs aprovados no XSD oficial |
| **P8.2** | `GuideAssembler` SP/SADT: a partir de atendimentos, autorização e contrato; **agrupamento de sessões** sob a mesma autorização conforme regra da operadora | P8.1, P6.1, P4.7 | `tiss/assembly/sp-sadt-assembler.ts` | soma dos itens = valor total; sequenciais corretos | unitários | **Concluído** (`a0858182`): o chamador decide o agrupamento (regra da operadora, P2.5) e o montador gera uma linha por sessão em ordem de data, com o contrato vigente na data de cada sessão; autorização só se concedida pela operadora (sem ela, bloqueio); saldo autorizado e validade da senha conferidos; indicação clínica só se o médico informou; equipe por item configurável; consumo por procedimento devolvido para P8.7. 11 testes; a guia passa no validador com a terminologia real |
| **P8.3** | `GuideValidator` SP/SADT (regras da aba `loteGuias` SP/SADT) | P8.2 | `…/sp-sadt/validator.ts` | uma regra por teste | unitários | **Concluído** (`c28b927c`): 36 regras negativas, positivos com a terminologia real, conferência das quantidades autorizadas e indicação clínica direcionada ao médico |
| **P8.4** | itens executados adicionais: registro opcional no consultório (só itens de contrato, sem campo clínico) e na conferência | P8.1, P2.3 | consultório e tela da guia | o médico não é obrigado; a recepção completa | componente, e2e | **Concluída em 25/11:** P8.4-r de ponta a ponta; E2E da conferência 7/7 no #55 (`35730f46`, HS25-55E) e do consultório na tripla; defeito do item livre na emissão SP/SADT corrigido (`302b6381`). **Em execução (22/11) — PARCIAL, decisão de negócio pendente.** Parte da guia (conferência) implementada sobre a candidata **0167** (`docs/convenios/migrations/0167_hi_appointment_extra_items.candidate.sql`, fora do journal): banco e serviço 14/14 em Postgres descartável (`health-insurance-extra-items-db.ts`, run `45004606248`); painel 5/5; ações 5/5 (regra de quem confere, `operateOrBill`); política P8.4-r com 4 alternativas testadas (9/9) e a vigente "sem decisão" (registra, não fatura, a guia não muda). Faltam: a decisão P8.4-r; aplicar a 0167 no DEV (D23) para o E2E; o registro no consultório (tela do #56) |
| **P8.5** | PDF oficial SP/SADT (solicitação e cobrança), conforme o modelo do Conteúdo e Estrutura | P8.2 | `src/lib/pdf/guia-sp-sadt.tsx` | campos e numeração do modelo oficial (mapeamento registrado) | `pdfjs` + captura | **Concluída (gerador)** (12/11, `88858789`): um modelo para cobrança e solicitação (71 campos, mapeamento em `docs/convenios/pdf-guias-mapeamento.md`), paginação 5/5/4 linhas, folha de continuação. Nenhuma SP/SADT real é impressa ainda: a emissão da SP/SADT é da P8.7 e a solicitação persistida, da P6.2 |
| **P8.6** | XML SP/SADT no builder | P8.2, P9.1 | `tiss/xml-builder` | corpus SP/SADT de P13 aprovado | P13 | **Em execução.** Implementado: SP/SADT no gerador do lote (`06377f7a`). Validação interna: 6 válidos e 3 negativos de SP/SADT no corpus `c1` como esperado no XSD oficial e nas regras. Externa: A aceitou os 6 válidos; B não apontou erro próprio além dos defeitos B1–B3 (G.6). Falta: P8.2 (montador) e o arquivo vir do fluxo real, não do corpus. **Concluída em 15/11 (noite, 2ª rodada):** a P8.2 já estava concluída (`a0858182`); o XML SP/SADT agora sai do **fluxo real** (solicitação → sessão concluída → guia automática → emissão com snapshot cifrado → lote → XML validado no XSD oficial e guardado), prova 1b do `health-insurance-sadt-db.ts`, 12/12 no job sintético do Actions (43775580281, `7dee0df8`). Limites: os validadores externos (A e B) avaliaram o corpus, não esse arquivo; o B1 (`schemaLocation`) segue com a operadora piloto (P13.6/P15.4); nada com operadora real |
| **P8.7** | automação na conclusão (handler P7.4 com tipo SP/SADT, agrupamento e consumo da autorização) | P8.2, P7.4 | handler | idempotente; consumo correto | E2 SP/SADT | **Concluída (testada)** (12/11, `233d225e`): sessão concluída que executa um item da solicitação vira item da guia SP/SADT pelo caminho real (Scheduling → outbox → handler); consumo da autorização uma vez por sessão (chave + gatilho 0146 sob trava); contrato da data da sessão; agrupamento da operadora (por sessão ou por solicitação, separado por executante); pendências específicas (sem solicitação, aguardando, negada, senha vencida, saldo esgotado, contrato); emissão com snapshot cifrado e XML validado no XSD; 10/10 |

### P9 — Faturamento, lotes, retornos e glosas

| ID (antigo) | Objetivo | Dependências | Arquivos | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **P9.1** (T7.1) | `TissXmlBuilder`: lote (Consulta e SP/SADT), recurso de glosa, solicitação de procedimento; ISO-8859-1; MD5 | P7.2, P0.7 | `tiss/xml-builder/*` | hash recalculado de forma independente; não-latin1 recusado | golden files | **Concluído.** Lote, Consulta e SP/SADT (`dc56b5d4`, `06377f7a`, `d29ddc44`); **solicitação de procedimento SP/SADT** (`tiss/messages/solicitacao-procedimento.ts`: indicação clínica só a escrita pelo profissional, sem CID, nada copiado do prontuário) e **recurso de glosa** (`tiss/messages/recurso-glosa.ts`: protocolo, guia completa ou itens; justificativa sempre humana), com o mesmo cabeçalho e hash (`prestador-message.ts`) e validadores semânticos próprios (`message-validators.ts`). Corpus **c2** com 14 cenários (5 válidos, 9 negativos): **14/14** no libxml2 e no .NET estrito; a prova pegou um erro meu (`nomeContratado` saiu do `ct_contratadoDados` na 4.00.00) antes de qualquer uso |
| **P9.2** (T7.2) | `TissXsdValidator` | P0.8 | `tiss/xsd-validator.ts` | C.13; `xmllint-wasm` em `serverExternalPackages`; validação numa rota Node **na Preview da Vercel** (worker_threads e `.wasm` incluídos no bundle), com memória e tempo medidos; checagem própria de codificação (o XSD não detecta UTF-8 declarado como ISO-8859-1) | P13.2 | **Concluída e validada na Preview** (12/11, `61494392`): 401/200, válido/inválido/hostil, namespace, lote de 2,96 MiB em 631 ms, timeout, teto de memória e fila no runtime da Vercel |
| **P9.3** (T7.3) | lotes: regras (operadora, tipo, versão, até 100), numeração, exportação só se o XSD aprovar, `hi_files` com SHA | P9.1, P9.2, P7.5 | `internal/batch-service.ts`, 0150 | 101 recusado; guia em dois lotes recusada; concorrência segura | unitários, concorrência | **Concluído** (serviço; a rota de download é da P12.7). O XML sai dos SNAPSHOTS aprovados que entraram no lote (leitura auditada), passa nas quatro camadas (XSD oficial, regras, hash recalculado, codificação) e é gravado cifrado por clínica no armazenamento privado, com `hi_files` e a transição na mesma transação e compensação se ela não confirmar. Sem validador XSD, a exportação é recusada. Prova **13/13**: 1, 3 e 100 guias (100 em ~2 s, válido no XSD); 101 recusado; operadora, tipo e versão misturados recusados; guia repetida e em lote ativo recusadas; exportação concorrente gera 1 arquivo; falhas (XSD, validador ausente, gravação, banco depois da gravação, compensação falhando) nunca deixam "exportado" sem arquivo; reprocessamento encadeia a versão nova; cancelamento e lote substituto; arquivo adulterado recusado na leitura; RLS; nenhum lançamento financeiro |
| **P9.4** | envio: registro manual (data, quem, protocolo, comprovante) e envio pelo conector (P6.5) com recibo real | P9.3, P6.4 | `internal/batch-service.ts`, 0150 | nenhum "enviado" sem registro ou recibo | unitários | **Em execução.** Manual feito na 0150: "enviado" só com canal, data, autor e evidência; reenvio rastreado (contagem e histórico); "recebido" só com protocolo, idempotente e único por operadora; "processado" só com retorno ou conferência registrados, idempotentes por SHA-256. **Conector no teto "Testado" (20/11):** evento `health_insurance.batch.send_requested` (um por lote e versão), handler destacado que lê o XML guardado pela leitura auditada, envia pelo conector SOAP e só então registra "enviado" (canal `connector`) e "recebido" (protocolo) com o recibo conferido, guardado cifrado; nunca reenvia sozinho (2ª tentativa sem deduplicação pede conferência no portal); recusa e indisponibilidade não viram "enviado"; registro de homologadas por registro ANS **vazio em produção** (gate); botão na tela só com operadora homologada e credencial. Harness `health-insurance-batch-connector-db.ts` 7/7 no job sintético. **Falta:** recibo real de uma operadora homologada (B5) |
| **P9.5** (F13.5) | importação de demonstrativos XML (análise de conta, pagamento): validação no XSD, conciliação por guia e item, divergências | P9.2, P1.9 | `internal/return-importer.ts`, tela | idempotente por SHA; divergência listada, nunca aplicada em silêncio; códigos de glosa da tabela 38 fora do XSD (B.10.13) aceitos com aviso | corpus de retorno sintético | **Concluída (testada)**: importação de análise de conta e de pagamento com envelope, hash, XSD e leitor estrito antes de qualquer efeito; operadora, clínica, lote, protocolo, guia e item conferidos; divergências preservadas; idempotente; 9/9 |
| **P9.6** (T7.4) | ciclo de glosa (6 estados), registro manual ou importado | P1.9 | `internal/glosses.ts` | só "definitiva" gera `write_off` (P10.3) | unitários | **Concluída** (12/11, 0152 + `internal/insurance-account-service.ts`): 6 estados com transições fechadas; registro manual (de uma pessoa) ou do demonstrativo (idempotente pela chave do retorno); só a glosa **definitiva** reduz o que a operadora deve; aceitar e reverter exigem pessoa e motivo; decidida não volta. O `write_off` no livro financeiro é a P10.3; a importação do XML do demonstrativo, a P9.5 |
| **P9.7** (F12.6) | recurso de glosa: XML oficial (`recursoGlosa`), PDF ou registro, protocolo, resposta | P9.6, P9.1 | `internal/gloss-appeals.ts` | XML no XSD; estados coerentes | corpus | **Concluída (testada)**: XML do recurso gerado do registro, XSD no motor do app, cifrado, `hi_files`, anexado na apresentação; 6/6 |
| **P9.8** (T7.4/F13.6) | pagamentos parciais e integrais; conciliação com divergência; ajustes | P10.2 | `internal/payments.ts`, `insurance-reconcile` | faturado = recebido + glosado definitivo + pendente | unitários, integração | **Concluída (validada no Preview DEV)** (13/11): pagamento parcial, alocação por guia, estorno (lançamento compensatório) e realocação, demonstrativo repetido recusado, pelo navegador; carga financeira com glosa/estorno/repasse íntegra (livro = conta) |
| **P9.9** (T7.5) | telas Financeiro › Convênios: guias (filtros, busca, paginação), lotes, arquivos, retornos, glosas, recursos | P9.3–P9.8 | `financeiro/convenios/*` | ações de correção; estados claros; responsivo; acessível | componente, e2e | **Concluída (validada no Preview DEV)** (13/11): 19 de 19 testes numa ÚNICA execução (12,7 min, clínica sintética zerada `e2e-hi-config-mwf3d1lt`, evidência `e2e-jornada-completa-19-de-19.log`), jornada inteira pelo navegador na clínica configurada pela interface —consulta encerrada → guia automática → conferir/emitir → lote → XML no XSD na Vercel → enviado → protocolo → análise → glosa → análise → contestação → recurso (XML no XSD) → envio → resposta → pagamento parcial → estorno → realocação → repasse → coparticipação. Menu depois da branch de UI |
| **P9.10** (T8.4/F12.5) | relatórios por operadora e período; indicadores de faturamento, glosa, prazo médio e inadimplência; exportação CSV | P9.8 | queries + tela | somas conferem com o ledger | unitários de query | **Concluída (validada no Preview) em 18/11**: tela `/convenios/relatorios` (aba "Relatórios") e CSV em `/financeiro/convenios/relatorios/csv`, pela data de envio do lote, sobre a conta da guia: faturado, recebido, glosa em aberto e definitiva, pendente, % de glosa, prazo médio de recebimento e idade do pendente ("em atraso" = pendente com mais de 30 dias do envio, porque não há prazo contratual de pagamento cadastrado). Só quem vê os valores do faturamento (servidor: `seeValues`; recepção e médica 404); exportação auditada; CSV com BOM, `;`, valores em reais, célula de fórmula neutralizada, sem paciente nem carteirinha; até 366 dias e 10 mil guias. Provas: unitários 6 + rota 4 + tela 4; banco `health-insurance-report-db.ts` **4/4** (somas = conta da guia = recebível da operadora; livro sem divergência; período; operadora; isolamento por RLS; trilha da exportação); Preview `convenios-reports-preview.spec.ts` **5/5** (run 44363366410, `3cf3aa7a`) |

### P10 — Financeiro existente

| ID (antigo) | Objetivo | Dependências | Arquivos | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **P10.1** (T8.1) | desvio no handler de conclusão por `billingMode`; reconcile coerente | P1.10, P14.1 | `financial/internal/handlers/appointment-completed.ts`, `financial-reconcile` | testes atuais verdes; convênio sem recebível cheio | caracterização + novos | **Concluído** (`bcead678`): convênio não cria recebível do paciente nem snapshot de repasse na conclusão (D16); evento anterior à 0148 (sem a chave) segue como particular; testes atuais verdes mais 4 novos; reconcile só para particular. A troca do CHECK de `lancamentos` (D3) continua na P1.10, porque o recebível da operadora ligado à guia ainda não existe |
| **P10.2** (T8.2) | recebível da operadora na aprovação; cancelamento na cancelada sem baixa | P1.10, P7.5 | `financial/internal/handlers/guide-approved.ts` | idempotente por guia | unitários, integração, falha no meio | **Concluída em ambiente isolado** (0153): recebível da operadora no ENVIO da guia (faturado = enviado), cancelado na guia substituída sem valores |
| **P10.3** | `write_off` para glosa definitiva; reversão por lançamento compensatório auditado | P10.2, P9.6 | handler de desfecho | `write_off` nunca apagado | unitários | **Concluída em ambiente isolado** (0153): baixa sem caixa por glosa DEFINITIVA (`valor_glosado`); estorno = reembolso compensatório ligado ao pagamento |
| **P10.4** (T8.3) | repasse de convênio: testes de caracterização do atual (feito na leitura, B.9) + elegibilidade por política (D16), mapeada nos status e revisão atuais | P10.2, P14.1 | `financial/internal/professional-payout.ts` | particular inalterado; convênio sem antecipação; ajustes rastreáveis | caracterização + novos | **Concluída (testada)** (12/11, `63e55f9d`, 0157): regras reais de `professional_payout_rules`, política D16 em `hi_clinic_settings` (padrão no recebimento); previsto/elegível/autorizado/devido/repassado/pendente ao vivo da conta da guia; tetos, idempotência e trava no banco; regra fixa com glosa parcial vira decisão humana; criação automática com a guia pronta (isolada em ponto de salvamento); tela `/convenios/repasses`; 12/12; particular inalterado |
| **P10.5** | coparticipação no financeiro: recebível do paciente com valor confirmado; link Asaas só desse recebível e só se a política permitir | P5.3, P10.1 | handlers, `payments/policy.ts` | sem cobrança automática não confirmada | unitários, integração | **Concluída e homologada no alcance do Asaas Sandbox** (13/11, `164a2af0`/`695b1859`): checkout real de R$ 45,00; pagamento por cartão de teste feito pelo fundador; webhooks PAYMENT_CONFIRMED e CHECKOUT_PAID → UMA baixa; outbox processado logo depois do webhook (sem cron); coparticipação paga sem ação manual e auditada (`health_insurance.copay.synced_from_payment`); reentrega do mesmo evento `ignored`, evento novo do mesmo pagamento `already_paid`, token errado 401 (evidence/tiss-p105-coparticipacao-sandbox-2026-11-13). Fora do alcance: estorno feito direto no Asaas (R54) e produção |
| **P10.6** | Caixa e relatórios existentes separam paciente × operadora | P10.2 | `financeiro/*`, `caixa/*` | totais e filtros coerentes | componente | **Concluída em 25/11 (tela na composição):** aberto por origem e filtro de origem no Financeiro (`getOpenReceivablesByOrigin`, `origem` em `listLancamentosPage`, fórmula `valor - valorPago - valorGlosado`); Caixa sem o recebível da operadora (0153); patch `56-financeiro-p106`; ponte 19/19. Pendente. **15/11 (tarde):** análise feita com a UI (handoff-ui.md §9.4): os nomes novos do Caixa (UX-015) mudam só o texto, a ação e a permissão são as mesmas; na resolução fica a versão da UI do "hoje" e do `run` (`b3ce5501`). A separação paciente × operadora no Caixa espera o rebase da UI (19 arquivos em comum, §9.5) para não editar o mesmo arquivo nas duas branches |

### P11 — WhatsApp e IA

| ID (antigo) | Objetivo | Dependências | Arquivos | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **P11.1** (T9.1) | `list_insurance_options` + `prepare_appointment` com modalidade; prompt; handoff; fallback D12 | P4.1; estado do PR #28 | `ai-agent/tools/*`, `prompts/system.ts` | só dados cadastrados; nunca afirma cobertura, elegibilidade ou autorização; sem dado clínico | unitários, guardas | **Concluída (28/11):** ligada às ferramentas reais no registro existente (sem agente novo; a branch do #28 não foi tocada): `list_insurance_options` (16ª da whitelist), `prepare_appointment` com operadora/plano resolvidos no servidor, reconferência no "SIM", cobertura como automação, guarda de saída no texto livre do modelo, prompt v18. Unitários (agent-insurance 25/25, list 6/6, prepare 24/24, pending 6/6 + 14/14, system 26/26, register 4/4) e `agent-insurance-tools-db.ts` 10/10 (local; CI do SHA final no PR #55). Ver `handoff-agente-p11.md` (28/11, tarde). |
| **P11.2** (T9.2) | jornadas (particular, convênio, não aceito, dúvida, autorização exigida) | P11.1 | `scripts/smoke-agent-journeys.ts` | particulares intactas | smoke | **Concluída (28/11):** as cinco jornadas pela conversa, turno real (`persistInbound` → `processInbound` → ferramentas → banco), modelo com roteiro fixo como no `smoke-agent-journeys.ts`, Postgres descartável: `scripts/security/agent-insurance-conversation-db.ts` 6/6 no #55 e 6/6 na composição (local; workflow sintético e gate de cobertura). Particular intacto (sinal elegível como antes); convênio fora do sinal pelo handler real. Fora do critério e registrado: verificação com o Gemini real no Preview (custo de tokens, só com autorização). |

### P12 — Segurança, LGPD, auditoria e observabilidade

| ID (antigo) | Objetivo | Dependências | Aceite | Testes | Status |
| --- | --- | --- | --- | --- | --- |
| **P12.1** (T10.1) | isolamento de todas as tabelas `hi_*` | P1.x | zero linhas cruzadas | `security:tenant` | **Concluída (testada)** (14/11, noite): gate estático no CI (`tenant-isolation-gate.test.ts`: toda `hi_*` e `patient_external_refunds` com RLS habilitada e forçada e toda política, inclusive WITH CHECK, pelo predicado da clínica); catálogo real com a cadeia do DEV (`health-insurance-tenant-isolation-db.ts` 5/5: 41 tabelas, 42 políticas, `anon` sem privilégio, sem TRUNCATE, inserção com a clínica B pela sessão da A recusada em 41/41 sem nenhuma linha nascer — 20 pela RLS, 13 sem privilégio, 8 pelos gatilhos de guarda antes da RLS —, leitura da B invisível); leituras por fluxo nos harnesses de cada tabela |
| **P12.2** (T10.2) | matriz de permissões por action e rota; negativos | P1.12 | financeiro sem anamnese; médico só os próprios | unitários, integração | **Concluída (testada) em 17/11**: ver a nota de 17/11 no fim desta célula. Histórico: pendente (dependia da P1.12). **15/11 (tarde):** desenho e pedido de autorização em coordenacao-migrations.md §19; nada aplicado. Parte que já existe e foi provada neste ciclo: recepção e outra clínica chamando a server action diretamente são recusadas no Preview (spec `convenios-guide-states-preview`, 12/12 no `a87fbded`); guarda estática `actions-gate.test.ts` (as 40 actions passam pelo portão; uma exceção listada). **15/11 (noite):** continua **parcial**. A guarda prova autenticação e passagem pelo portão, não a autorização por papel: o mapa ação → papel está na matriz I.2 (§4) e vira teste na P1.12-b. Exceção da indicação clínica analisada: tem controles próprios equivalentes e a posse (só a solicitante interna); faltava a checagem comercial, agora incluída no serviço (prova de banco pendente). Lacuna anotada: a aprovação não grava linha própria em `audit_events` (fica no histórico da guia e na leitura auditada da carteirinha). **15/11 (noite, 2ª rodada):** lacuna fechada (`health_insurance.guide.approved` na mesma transação da emissão; 2 unitários); portão próprio da indicação clínica com 5 unitários e a prova de banco 11 (12/12 no job sintético). Continua **parcial**: a autorização por papel de cada operação depende da P1.12 **16/11 (fim do dia):** o mapa ação → regra virou código e teste (`actions-gate.test.ts`: toda action passa pelo portão; todo evento escrito tem regra, com falha fechada para evento novo; as regras das escritas seguem D-1, D-2, 4.2 e 4.3; aprovar e exportar o lote conferem a permissão fresca de faturar), escopo e valores em banco descartável 6/6. Continua **parcial**: os negativos por papel no Preview não foram executados. **17/11 — concluída:** matriz por action e rota com negativos: `actions-gate.test.ts` (toda action no portão; todo evento com regra, falha fechada), escopo e valores em banco descartável 6/6 e, no Preview, as server actions chamadas DIRETO por papel sem o direito (financeiro em preço e política; recepção em preço, política e faturamento; médica fora da posse; sem permissão; outra clínica; recepção no recibo de cancelamento) recusadas sem detalhe interno. "Financeiro sem anamnese": o pacote `financial` não tem `view:prontuario` e Convênios não lê prontuário (nenhuma coluna de CID, diagnóstico ou prontuário, provado nos harnesses). "Médico só os próprios": D-4 no Preview (lista, busca, paginação, detalhe, PDF, arquivos, id adulterado). Leituras privilegiadas com gate permanente (§1–§4). |
| **P12.3** (T10.3) | LGPD: exportação, anonimização e retenção (B6) | P3, P7 | decisão aprovada | testes LGPD | **Concluída** (01/12/2026): decisão empresarial do fundador, sem parecer jurídico. Cinco anos a partir do exercício seguinte como referência mínima dos documentos de cobrança, sem descarte automático; prazo maior prevalece; prontuário segue 20 anos (`consulta-juridica-b6.md` §7; `retention-catalog.ts` e teste) |
| **P12.4** (T10.4) | auditoria completa | P2–P10 | 100% das actions | inventário | **Concluída (testada) em 18/11**: `audit-coverage.test.ts` segue cada server action de Convênios (4 arquivos, 80+ actions) e cada rota de download até o `logAudit` (direto, pelo `write` ou pelo serviço), com 5 exceções nominais e o motivo (catálogo público, lista mascarada, partes transitórias do envio); a lista de exceções não acumula nome morto. **Achado corrigido:** a leitura do XML do pedido de cancelamento não gravava trilha (agora `health_insurance.guide.substitution_xml_read`); o teste reprova o código antigo (conferido por mutação) |
| **P12.5** | credenciais de operadora: cifra, rotação, acesso só pelo adapter, nunca em log | P2.5 | teste de vazamento | segurança | **Concluída no alcance sem operadora (19/11).** (14/11): cifra por clínica, rotação que revoga, revogação, leitura sem segredo, isolamento (harness 5/5); ação exige gerenciar o financeiro, auditoria sem o segredo, segredo nunca em log, resultado ou mensagem de erro (unitários 7); gate estático: só o módulo de credenciais toca a coluna e nenhum código decifra. Em 19/11: a leitura em claro existe só em `tiss-soap/credential.ts` (credencial ativa de login, marca `last_used_at`, RLS por clínica; harness 6/6) e o gate prova que nenhum código do app a chama enquanto não houver operadora homologada (B5) |
| **P12.6** | observabilidade (C.14): métricas, logs, alertas, `insurance-reconcile`, dead letters | P7.4, P10.2 | métricas no `check:observability`; alerta disparando em teste | unitários + ensaio | **Concluída (29/11/2026):** regra `6424502` disparou em teste e o e-mail chegou (confirmado pelo fundador). Antes: Pendente. **15/11 (noite):** parte entregue, sem fechar o critério: `premium.denied` emitida em toda negativa comercial (campos: recurso, motivo e origem; uma vez por negativa; a falha da emissão não muda a decisão; 8 unitários). Faltam: o `insurance-reconcile` (cron novo no `vercel.json`, comum a todas as branches); as buscas salvas no `log-search.md` (o `check:observability` confere doc → código); o "alerta disparando em teste". **16/11:** buscas salvas de Convênios no `docs/runbooks/log-search.md` (`premium.denied`, `insurance.xml.validation_failed`, `insurance.file.missing`, `insurance.file.orphan`, `insurance.billing_gap.processing_failed`, `insurance.payout.ensure_failed`, `insurance.authorization.expired`, `insurance.reconcile.run`), com o que cada uma significa; o `check:observability` confere 22 eventos no código. **Não feito, por depender de decisão:** o cron. O `check:observability` reprova rota de cron sem entrada no `vercel.json`, então o `insurance-reconcile` não pode nascer sem a mudança compartilhada. Alternativa sem `vercel.json`: rodar o vencimento e os alertas dentro do `financial-reconcile`, como a P7.4 (C.7), mas isso muda um cron global e fica com o fundador. O alerta no provedor é configurado à mão (alerting-setup.md) **16/11 (fim do dia):** o `insurance-reconcile` virou a etapa final do `financial-reconcile` (sem mudar o `vercel.json`), com orçamento próprio (para de começar clínica aos 53 s, encerra até 56 s). Métricas `insurance.maintenance.run`, `.daily_summary`, `.clinic_failed`, `.error`, `.skipped_budget` só com contagens, nas buscas salvas (`check:observability`: 26 eventos). Leitura entre clínicas auditada (auditoria das leituras privilegiadas §4, gate 3 usos). **Não concluída:** o alerta no provedor não foi configurado nem visto disparar. **17/11:** falhas da manutenção de Convênios (etapa inteira, clínica, sincronização dos avisos) vão também ao Sentry por `captureBackgroundError` (tag `flow`, clínica como tag escalar, com stack); a métrica de falha dos avisos leva o SQLSTATE e a restrição. **Continua BLOCKED:** criar a regra de alerta e vê-la disparar exige credencial do provedor. O `SENTRY_AUTH_TOKEN` local não é token (o valor é uma URL; a API responde 401) e não há credencial do Better Stack. Reproduzível quando houver token: regra de issue alert no projeto do Sentry, ambiente `preview`, filtro `flow` começando por `cron.insurance-maintenance`, destino de teste do fundador. **18/11:** concorrência da manutenção provada (`health-insurance-maintenance-concurrency-db.ts` **6/6**: quatro execuções simultâneas sem vencimento, aviso ou entrega em dobro; seis sincronizações só de avisos sem impasse; linha presa até o `lock_timeout` sem efeito parcial; conexão derrubada no meio; falha parcial com nova tentativa; clínicas diferentes em paralelo). A sincronização dos avisos passou a travar por clínica. A manutenção não usa lease nem Redis (a exclusão é do banco). **Alerta no provedor continua BLOCKED** (credencial). |
| **P12.7** | arquivos XML, PDF e comprovantes **em armazenamento privado** (D20 aprovada em 11/11), cifrados por clínica, gerados em memória, acesso só por rota autenticada e auditada, sem URL pública; metadados, SHA-256 e versão TISS no banco | P9.3, P6.1 | IDOR negativo; nenhum arquivo identificado fora de proteção; sem sobrescrita; retenção e descarte controlados (B6) | segurança | **Concluída; validada no DEV**: bucket privado `tiss-files` criado só no DEV (API de Storage, sem SQL/DDL, sem política pública) e aceite 13/13 contra ele; produção pendente de autorização |
| **P12.8** | aderência ao **Componente de Segurança e Privacidade** da ANS (202511): análise transversal na **seção N** (fonte, matriz dos 53 requisitos vigentes, detalhamento de 81–85, 67, 41, 36, 42, 43, 69 e 77, arquitetura do "perfil de segurança TISS" e decisões S1–S9) | — | decisões S1–S9 aprovadas e cada obrigatório atendido ou com exceção decidida | testes por requisito (N.3) | **Em execução**: análise e matriz concluídas em 11/11 (`data/tiss/seguranca/202511/requisitos.json`); implementação global aguardando aprovação (B10) |
| **P12.9** | perfil de segurança TISS ligado: inatividade no servidor (R83), prazo e histórico de senha (R81, R82), símbolo (R67), por clínica com convênio (S1–S4) | P12.8, aprovação | sessão bloqueada recusa action com token válido; E2E de N.9 | unitários (já), integração, E2E | Preparado (políticas em `security-profile`), aguardando S1–S4 **26/11 (noite) — S2 implementado, PASS TÉCNICO LOCAL:** `authenticate()` recusa a sessão do alcance parada há 10 min mesmo com token válido (`SESSION_LOCKED`; cookie assinado preso a usuário e sessão; sem registro, só o login recente segura); guarda do shell com aviso aos 9 min, flush do prontuário, duas abas e encerramento por action (`s2-inatividade-pacote.md`). S3 e S4 seguem PASS técnico. Falta o E2E de N.9 no Preview. Não conta. |
| **P12.10** | auditoria compartilhada imutável por 180 dias e retenção de acesso (R84, R85, S5): N.9 | aprovação S5 | adulteração bloqueada e detectável; DETACH < 180 d recusado | integração | Pendente (S5) **26/11 (noite):** 0171 com 7/7 (prova nova: excluir clínica com histórico TISS é recusado); `audit:partitions --retain` recusa < 6 meses; revisão do #59 (tabelas disjuntas, mesmo padrão; #59 renumera para 0172); reset:prod/dev precisa preservar a trilha antes da promoção. Detecção pelo catálogo (parte 2 da ADR-075) e hash encadeado externo não feitos: PARCIAL. |
| **P12.11** | identificação do software (R36, S7): fornecedor, software e versão do build nas telas e PDFs | branch de UI | valor vem do build, nunca manual | componente, PDF | **Concluída em 25/11:** fornecedor, software e versão do build (`VERCEL_GIT_COMMIT_SHA`) no cabeçalho de Convênios e no rodapé dos PDFs; o E2E confere o SHA na tela (HS25-55E). Pendente (aguarda a UI) |
| **P12.14** | **bloqueio comercial do trial em Convênios (D24)**: decisão central no banco (`qoro_premium_denial`, 0151), primitiva `src/lib/premium-access`, gatilhos em todas as operações novas, worker e reconcile com pendência automática `subscription_inactive`, leitura e fatos da operadora preservados | 0150 | trial (1º e 14º dia), expirado, sem assinatura, pendente, cancelada, vencida, plano sem recurso, API direta, worker, reprocesso, trial → paga, nada apagado | `premium-gate` 9/9; cadeia unida com o #53 8/8; lotes 14/14; unitários | **Concluída** (12/11): `docs/convenios/bloqueio-comercial-trial.md` |
| **P12.15** | D24 em cobrança de pacientes (Asaas) e Agentes de IA: usar a decisão central nos fluxos do #53 e do núcleo (checkout, conta, crons proativos, webhook do agente) e fechar as brechas de trial legado e de assinatura cancelada | P12.12, #53 | trial e assinatura cancelada não cobram nem acionam o agente | testes nos fluxos do #53 | **Concluída em 25/11 (conferência na tripla):** 126 testes do #53 na composição (central, checkout, entrada do agente, jobs proativos) e o bloqueio comercial D24 no legado da tripla; nota ao #53: a conexão da conta Asaas e do WhatsApp não consulta a central (não cobra nem aciona o agente). **Em execução no #53** (12/11, `9ddc432a`): o #53 criou a central `src/lib/entitlements` (consulta a `qoro_premium_denial` do #55 quando existe) e fechou entrada do Agente de IA, jobs proativos, ferramenta do agente (revalidada na transação), checkout de cobrança e o prazo único de trial. A decisão do banco e a do #53 concordam em 8 estados (cadeia unida 9/9). Falta conferir, no #53, a conexão da conta Asaas e do WhatsApp com assinatura paga que caiu (nota na seção 6 de `docs/convenios/bloqueio-comercial-trial.md`) |
| **P12.12** | login (S8): último acesso (R42), fail-safe do limite de tentativas sem Upstash (R69), interpretação do R43 | aprovação S8 | ≤ 5 tentativas mesmo sem Upstash; recuperação disponível | unitários, disponibilidade | Pendente (S8) **26/11 (noite):** R69 e R42 com PASS técnico; o R42 entrou no shell do #56 na composição local sem conflito (`56-s2-r42-shell-login-editor.patch`). Falta incorporar pelo #56/#64 e o E2E autenticado. PARCIAL. |
| **P12.13** | exclusão definitiva (LGPD) de paciente com guia | P1.8, B6 | `docs/convenios/retencao-lgpd.md`, `patient/internal/hard-delete.ts` (reuso) | sem exclusão indevida nem bloqueio silencioso; resultado explicado e auditado | integração, LGPD | **Concluída** (01/12/2026, decisão do fundador: `consulta-juridica-b6.md` §7). Técnico feito: o expurgo existente anonimiza o paciente com guia e preserva a guia, a carteirinha e a autorização ligadas; paciente só com cobertura é excluído por inteiro (a cobertura sai em cascata pela 0148). Prova no ponta a ponta. B6 decidida: prazo (P12.3); descarte só por procedimento humano auditado; acesso pela permissão de faturamento com leitura auditada; texto ao titular da pesquisa (art. 16, I); carteirinha sem vínculo fica cifrada até existir o procedimento seletivo (a falta de guia não basta) |

### P13 — Validação TISS em múltiplas camadas

| ID | Objetivo | Dependências | Aceite | Status |
| --- | --- | --- | --- | --- |
| **P13.1** | corpus sintético (G.4) gerado pelo código real: um cenário por linha da matriz, todos os tipos suportados | P0.10, P9.1, P8.6 | manifesto com SHA de cada arquivo; dados 100% fictícios | **Concluído** (`d29ddc44`): `data/tiss/corpus/4.03.00/c1`, 39 cenários e 38 arquivos, oráculo nos dois sentidos por camada; regenerado byte a byte pelo teste. Ficam para o corpus `c2`: V25 (recurso de glosa) e V26 (demonstrativo), que dependem de P9.7 e P9.5 |
| **P13.2** (T11.2) | camada interna no CI: XSD + regras; válidos passam, inválidos falham com o erro esperado | P9.2, P13.1 | 100% / 100% | **Concluída** (12/11): o corpus c1 e c2 inteiro passa pelo motor XSD do app dentro do `vitest` (`xsd-engine.test.ts`), portanto no CI; válidos passam, inválidos falham na camada esperada (a versão antiga no cabeçalho é recusada antes do XSD, de propósito) |
| **P13.3** | Validador A (Paniquar), roteiro manual de G.5 | P13.1 | resultado registrado por arquivo | **Concluído** (`6dd862e3`): 38 arquivos em 10/11; resultado, captura e SHA por arquivo em `evidence/tiss-validadores-2026-11-10/paniquar/` |
| **P13.4** | Validador B (TISS Manager), roteiro de G.5, **só sintéticos** (envio ao servidor) | P13.1 | idem | **Concluído** (`6dd862e3`): 37 de 38 arquivos com resultado (M21 sem resposta em 60 s); defeitos B1–B3 do validador classificados (B.11) |
| **P13.5** | Validador C — **critério trocado em 26/11 pelo fundador: validação composta** (libxml2 + .NET + Voa + regras do Qoro) | P13.1, B7 | idem | **Concluída (26/11, política composta autorizada pelo fundador):** execução local A 38/38 (c1) e 14/14 (c2), B 38/38, C `--check` e reprodução do falso positivo, D suíte TISS 524 testes (`evidence/local-2026-11-25/b7`); a ANS não exige ferramenta (Organizacional 202609, item 142); exigência de operadora vira pergunta da B5; sem terceiro motor XSD independente (ressalva). Histórico: **Bloqueado (B7). Instalação na máquina principal não autorizada** (fundador, 11/11): telemetria do aparelho e dos arquivos e licença grátis que veda uso comercial. Candidato pendente; alternativas em B7. **Substituto da independência de motor:** XSD validado também com o motor .NET `System.Xml.Schema` da Microsoft, que já vem no Windows (`validate-xsd-dotnet.ps1`, 38/38), sem software de terceiros |
| **P13.6** | análise de divergências e ciclo de correção (G.5 passos 5–10) | P13.2–P13.5 | toda divergência classificada pela ANS; correção no código, nunca no XML | **Em execução**: todas as divergências de A e B classificadas (G.6); nenhuma exige mudança no gerador. Pendentes: B1 (`schemaLocation`) a confirmar com a operadora piloto (P15.4) e a camada C. **15/11 (noite):** sem mudança. Bloqueio **externo**: a operadora piloto (B5) e o Validador TISS para Windows (B7, instalação não autorizada). Não há trabalho autônomo que feche a tarefa. **16/11:** sem mudança; nenhuma homologação simulada |
| **P13.7** | conformidade dos PDFs com os modelos oficiais (Consulta, SP/SADT solicitação e cobrança), comparação lado a lado | P7.6, P8.5 | relatório com capturas | **Concluída** (12/11): `scripts/tiss/print/visual-check.ts` (PNG ao lado das p. 469 e 520 da ANS, `report.json`): 5 casos, desvio 0 pt, 0 rótulo faltando, 0 valor fora da caixa. Evidência em `evidence/tiss-ciclo-d24-pdf-2026-11-12/pdf-visual/` |

### P14 — Qualidade

| ID (antigo) | Objetivo | Dependências | Aceite | Status |
| --- | --- | --- | --- | --- |
| **P14.1** | testes de caracterização **antes** de mexer em agenda, financeiro, payments e IA: sinal, saldo, régua, reconcile, repasse, Caixa, jornadas | — | linha de base verde registrada | **Concluído**: inventário dos testes existentes por comportamento (sinal, saldo, régua, reconcile, repasse NET/GROSS) + 1.233 testes verdes + caracterização nova da régua (`76ceff59`) |
| **P14.2** | concorrência (G.7) | P7.4, P9.3, P10.2 | sem duplicata nem inconsistência | **Concluída (testada)** (14/11, fim da noite): G.7 inteira com prova executada neste ciclo — `health-insurance-concurrency-db.ts` (harness 5/5; lote de harnesses 27/27: mesma consulta finalizada 4× ao mesmo tempo → 1 guia; 3 aprovações simultâneas → 1 vence, as outras com conflito legível; lotes com guia em comum ao mesmo tempo → nenhuma guia em dois lotes; o mesmo pedido de lote 3× → 1 lote) e os harnesses dos outros cenários (evento N vezes e worker interrompido em billing-reconcile; correção só por substituição e exportação concorrente em batches; falha no recebível em ledger-bridge; demonstrativo simultâneo em statement-import). **Três defeitos corrigidos** (a integridade já estava garantida pelo banco; o que falhava era a resposta): (1) aprovação simultânea → a perdedora recebia "Este registro já existe." (23505 do snapshot); a emissão da Consulta e da SP/SADT trava a linha da guia e responde "só se emite guia conferida"; (2) guia já em lote ativo (também no caso sequencial) → a função do banco levanta 23505 com mensagem clara, que a ação trocava por "Este registro já existe."; o serviço entrega a regra GUIDE_IN_ACTIVE_BATCH com o que fazer; (3) o mesmo pedido de lote em paralelo (duplo clique) → as gêmeas falhavam; com savepoint, devolvem o lote já gravado pela chave. **Correção de 15/11 (madrugada):** a camada de ações não reconhecia o `GuideIssuanceError`, então na tela a aprovação concorrente ainda caía na mensagem genérica ("Não foi possível concluir agora…"); o harness só provava o serviço. Agora a ação mostra "Esta guia já foi aprovada e emitida (etapa: Aprovada); atualize a tela" e, em validação reprovada, a primeira pendência (actions.test.ts). **Regressões complementares no Preview `a87fbded` (15/11, tarde):** duplo clique na mesma aba em salvar, conferir e aprovar (no banco: uma de cada, revisão 1), segunda aba desatualizada tentando aprovar (conflito específico) e a mesma aba atualizada (Aprovada, sem botão), sessão expirada (mensagem e /login, nada salvo), pendência real (sem conferir). **Validada na tela em 15/11 (manhã):** publicada com a P4.6. A mensagem foi reescrita para "Esta guia já foi aprovada e emitida (etapa: Aprovada). Atualize a página para ver a situação mais recente". No Preview, duas abas aprovaram no mesmo instante: uma emitiu, a outra recebeu essa mensagem, e o histórico tem um único "Conferida → Aprovada" |
| **P14.3** (T11.1) | E2E na Preview (G.3) | P2–P11 | todos verdes | Pendente **18/11:** SP/SADT pela tela no Preview: **10/10** com navegador remoto (`convenios-sadt-preview.spec.ts`; fase 1 run 44230107145 em `ba23b2d0`: recepção registra e confere, médica solicitante informa a indicação cifrada, outra médica recebe 404 e a action dela é recusada, PDF do pedido aberto e XML no XSD só para quem vê o faturamento, resposta sintética da operadora 8 de 10 com senha, três sessões ligadas, financeiro e outra clínica recusados, sem sessão vai ao login; fase 2 run 44231387176 em `0f69fb59`, depois de concluir as sessões pelo caminho real no DEV: uma guia SP/SADT com as 3 sessões, conferida, aprovada, lote SP/SADT, XML com `guiaSP-SADT` 4.03.00, envio e protocolo; recepção sem controles de faturamento). Achado corrigido no caminho: o link do XML guardado aparecia para a recepção. Nada transmitido a operadora (evidência `evidence/tiss-ciclo-2026-11-18/`). **18/11 (2º ciclo):** relatório por operadora (P9.10) 5/5 no Preview. |
| **P14.4** (T11.5) | desempenho (H.2) com números reais | P7–P10 | metas cumpridas ou desvio registrado | **Concluída (19/11):** 6 metas cumpridas com folga e 1 desvio registrado (fila do outbox no pico com o lote de produção; correção só de configuração, decisão do fundador). Harness `health-insurance-performance-db.ts` 7/7 no job sintético; Preview só leitura; ver H.2 |
| **P14.5** (T11.3) | gates completos | tudo | verdes ou preexistentes provados | Pendente |

### P15 — Documentação, homologação e publicação

| ID (antigo) | Objetivo | Dependências | Aceite | Status |
| --- | --- | --- | --- | --- |
| **P15.1** (T11.4) | documentação: domínios, schema, `known-limitations` (declaração de suporte de A.3), central de ajuda, **runbooks operacionais** (faturar, corrigir guia, reprocessar, rollback, incidente) | tudo | links válidos; revisão | **Concluída (20/11).** Runbooks operacionais (faturar, corrigir guia, reprocessar, rollback, incidente) conferidos contra as telas; domínio `docs/domains/health-insurance.md`; `known-limitations` com a declaração de suporte de A.3 e o desvio do outbox; **central de ajuda: 5 tópicos do TISS na central de documentação que já existe** (`/documentacao/convenios`, `-guias`, `-lotes`, `-retorno`, `-duvidas`), sem central paralela; `content.test.ts` prende disponibilidade (assinatura paga + módulo ativado; trial só demonstração), limites e envio pelo portal. Link de entrada nas telas de Convênios proposto ao #56 (handoff §17) |
| **P15.2** | homologação interna na Preview com clínica de teste e fluxos reais de clínica (dados sintéticos), roteiro por perfil | P14.3 | roteiro executado com evidência | Pendente |
| **P15.3** (T11.6) | homologação com operadora: Guia de Consulta | P13, B5 | protocolo de aceite real | **Bloqueado (B5).** Roteiro, perguntas para a operadora, cenários H1–H12 e modelo de registro prontos em [`docs/convenios/homologacao-operadora.md`](docs/convenios/homologacao-operadora.md) (11/11). Nenhum cenário executado |
| **P15.4** | homologação com operadora: SP/SADT | P13, B5 | idem | **Bloqueado (B5).** Mesmo roteiro (H5, H6, H9–H12) |
| **P15.5** | revisão de segurança (checklist + `/security-review`) | P12 | sem achado crítico aberto | Pendente **18/11 — PARCIAL:** revisão executada (`docs/convenios/revisao-seguranca-p15-5.md`): checklist de 14 áreas com os gates permanentes e as provas de Preview, varredura estática (SQL montado, HTML injetado, log de dado, segredo no cliente: nada) e revisão dirigida das superfícies novas; **nenhum achado crítico aberto**; 3 achados do ciclo corrigidos. O `/security-review` da branch inteira (997 arquivos) foi substituído pelos gates e pela revisão dirigida. Fica PARCIAL porque depende da P12 (S1–S8 ainda mudam código): reexecutar depois. |
| **P15.6** | revisão financeira (conciliação ponta a ponta com o fundador) | P10 | aprovada | **Concluída (29/11/2026):** aprovada pelo fundador por manifestação expressa; seção 7 do roteiro |
| **P15.7** | ensaio de migrations e rollback em banco descartável ou branch de DB | P1 | ensaio registrado | **Concluída (testada e executada no DEV)** (12/11): `hi-dev-migrator-rehearsal.ts` (migrador REAL, ledger e dados do backup da janela: 0144–0158 exatas, segunda execução sem efeito, dados intocados, reversão `reversao-cauda-0144-0158.sql` byte a byte, candidata do #53 como 0159); aplicação no DEV em 108,9 s, pós-voo 16/16 (`aplicacao-0153.md` §11) |
| **P15.8** | prontidão de release + aprovação humana + ativação controlada por flag numa clínica piloto | P15.1–P15.7 | aprovação registrada | Bloqueado (humano) |
| **P15.9** | monitoramento pós-implantação (7 dias) | P15.8 | sem alerta crítico sem tratamento | Bloqueado (depende de P15.8) |

**Contagem:**

| Fase | Tarefas | Quantidade |
| --- | --- | ---: |
| P0 | P0.1–P0.10 | 10 |
| P1 | P1.1–P1.14, sem P1.11 | 13 |
| P2 | P2.1–P2.7 | 7 |
| P3 | P3.1–P3.3 | 3 |
| P4 | P4.1–P4.7 | 7 |
| P5 | P5.1–P5.3 | 3 |
| P6 | P6.1–P6.6 | 6 |
| P7 | P7.1–P7.7 | 7 |
| P8 | P8.1–P8.7 | 7 |
| P9 | P9.1–P9.10 | 10 |
| P10 | P10.1–P10.6 | 6 |
| P11 | P11.1–P11.2 | 2 |
| P12 | P12.1–P12.7 | 7 |
| P13 | P13.1–P13.7 | 7 |
| P14 | P14.1–P14.5 | 5 |
| P15 | P15.1–P15.9 | 9 |
| | **Total** | **109** |

Fórmula do percentual: `Concluído ÷ 109`.

As tarefas que dependem de terceiros ou de humanos entram no total, mas aparecem em L.2. São 7: P6.5 (homologação), P13.5, P15.3, P15.4, P15.8, P15.9 e P15.2 (só a parte de clínica real).

---

## E. Harness de desenvolvimento

Instruções específicas deste repositório, nas 20 rubricas pedidas.

### E.1 Preparar o ambiente

- Worktree `C:/dev/Qoro_convenios_tiss_20261110`. Nunca a `main`, nunca o checkout `C:/dev/ClinicaOS_V2` (snapshot com alterações locais), nunca worktrees de outros agentes (billing, UI).
- Dependências:
  - crie a junction `node_modules → C:\dev\ClinicaOS_V2_pricing_depcheck_20261027\node_modules` (`cmd /c mklink /J node_modules <destino>`). **Não use o `node_modules` do checkout principal**: ele está desatualizado (zod 3 e next 15.5.24, contra zod 4 e next 15.5.28 da `main`). Antes de criar, confira as versões do destino contra o `package.json` da branch;
  - **remova só com `cmd /c rmdir node_modules`**, porque `rm -rf` apaga o `node_modules` compartilhado;
  - **nunca rode `pnpm <script>` aqui**, porque ele tenta purgar o compartilhado. Use `npx`, `node` ou `tsx` direto.
- Variáveis de ambiente: `.env.local` do checkout principal (lido por scripts). Nunca imprimir segredos.
- Banco: só DEV/Preview (`pqhkirrszzpwezdaqrai`). Produção (`shlcbxawrxuaebazuiue`) é proibida sem autorização. Leitura de produção só com `BEGIN READ ONLY`, nunca `SET SESSION` (pooler).
- Fontes ANS: ver B.10. Cópias de trabalho no scratchpad da sessão; no repositório entram só XSDs e artefatos de terminologia com manifesto.

### E.2 Carregar o contexto

1. Este documento.
2. `docs/CONVENTIONS.md`, `docs/architecture/context-map.md`, `docs/database/schema.md`, `docs/domains/scheduling-financial.md`.
3. README do contexto tocado.
4. ADRs 049, 051, 059 e 067 (quando existir).

### E.3 Identificar a branch correta

`git -C <worktree> branch --show-current` precisa mostrar `feat/convenios-tiss-20261110`. Se o #53 tiver sido mergeado, rebase na `origin/main` antes de criar migration, sem force push de branch alheia. Divergência de base vai para o Registro.

### E.4 Verificar a arquitetura

```bash
npx madge --circular --extensions ts,tsx --ts-config tsconfig.json src
npx eslint <arquivos>
npx tsx scripts/arch-graphs.ts --check
```

Rode também `npx tsx scripts/arch-db-check.ts`. Nenhum import de `internal/*` entre contextos.

### E.5 Verificar migrations

1. `git fetch -q origin`.
2. Listar o maior número em todas as branches remotas:
   ```bash
   for b in $(git branch -r --format='%(refname:short)' | grep -v HEAD); do
     git ls-tree --name-only $b drizzle/migrations/ | grep -o '/0[0-9]\{3\}' | sort | tail -1 | sed "s#^#$b #"
   done | sort -k2 -r | head
   ```
3. Usar o próximo número livre global e conferir `meta/_journal.json`.
4. `npx tsx scripts/check-migration-safety.ts` e `arch-db-check`.
5. Aplicar só no DEV pelo script oficial (`scripts/db-migrate-dev.ts`), **depois de conferir quais migrations o DEV já tem** (consulta só de leitura em `drizzle.__drizzle_migrations`). O DEV é compartilhado com outras branches. Regras (refinadas em 10/11, depois de ler o script):
   - o `drizzle-kit migrate` aplica as entradas do journal com `when` maior que o da última aplicada no DEV. Em 10/11 a última era a 0142 do billing, com `when` = `1794326400000` (16:00 UTC, valor redondo no futuro). A nova entrada precisa de `when` maior: a 0143 usa `1794330000000`;
   - migration **só aditiva** com `when` posterior pode ser aplicada no DEV;
   - **troca de constraint, mudança de dado ou qualquer coisa que altere o comportamento de outras branches no DEV exige coordenação explícita** (registrar em L.2 antes);
   - o `idx` do journal **é o prefixo do arquivo** (regra de `src/lib/db/migration-journal.test.ts`): 0143 = `idx` 143, 0144 = `idx` 144. A rev. anterior deste item dizia "sequencial, 136", o que quebrava esse teste desde `a5faadda`; corrigido em 11/11 sem tocar no SQL aplicado. O migrator usa a `tag` e o `when`, não o `idx`;
   - **método de prova sem tocar no DEV:** além do ensaio transacional, `scripts/security/health-insurance-clinic-db.ts` sobe um Postgres 17 descartável local com **todas** as migrations reais (`scripts/security/scratch-schema.ts`) e roda as provas como o runtime. Cada migration nova ganha um harness assim;
   - o worktree não tem `.env.local`, e segredo não é copiado para ele. O invólucro lê o `.env.local` do checkout principal, confirma o projeto DEV (`pqhkirrszzpwezdaqrai`) e recusa o de produção antes de passar as variáveis ao processo;
   - **estratégia desde 11/11 (D19):** enquanto o PR #53 estiver aberto, migration nova **não** é aplicada de forma persistente. Ela é validada por ensaio transacional: abrir transação, executar o SQL, rodar as sondas (RLS por clínica, `authenticated`, `anon`, `service_role`), conferir e dar `ROLLBACK`. O ensaio não grava em `drizzle.__drizzle_migrations` e não muda o estado visto pelas outras branches;
   - **`when` do journal = relógio real** no momento da criação. Valor no futuro faz o DEV pular, em silêncio, migrations de outras branches criadas depois com `when` menor (R19);
   - antes de criar: ler `drizzle.__drizzle_migrations` (só leitura) e o journal de `origin/feat/billing-abacatepay-20261107` e `origin/ui/refactor-qoro-20261108`. Em 11/11: DEV com **144 registros** (o maior `id` é 161), o último é a nossa 0143 (`1794330000000`); o billing segue até a 0142 (três commits novos em 11/11, sem migration); a UI carrega só a 0136 do billing. **Desde 11/11:**
     - rodar o ledger por hash (`evidence/tiss-migrations-2026-11-11/drizzle-ledger.mjs`, só leitura) e conferir `docs/convenios/coordenacao-migrations.md`;
     - o gate do #53 exige `idx` contíguo, então a faixa e a ordem são combinadas antes de criar (aviso no topo deste documento);
   - **latência:** o pooler do DEV (`us-west-1`) leva cerca de 10 s para aceitar conexão daqui, e o pool do app tem `connect_timeout` 10 s. Espere `CONNECT_TIMEOUT` intermitente. Rode em segundo plano, com log em arquivo, e confira o estado por consulta só de leitura antes de repetir. Matar o processo desfaz a transação (verificado).

- **Desde 11/11 à noite (D23): nenhum ensaio de DDL no DEV compartilhado sem aprovação específica.** O passo de "ensaio transacional" acima fica suspenso. A prova de cada migration nova é: Postgres 17 descartável com todas as migrations reais (`scripts/security/*-db.ts`), a **cadeia unida** com as do #53 na ordem do DEV (`health-insurance-union-chain-db.ts`), dados representativos e concorrência. Leitura pura do DEV (ledger por hash) continua permitida.

### E.6 Escolher a próxima tarefa

A de menor ID com status Pendente, dependências Concluído e decisões aprovadas. Bloqueio externo não para tarefas independentes: escolha a próxima disponível.

### E.7 Identificar dependências

Leia a coluna de dependências. Para cada uma, confira o status **e** reexecute o teste da evidência. Falhou: a dependência volta a Em execução e a tarefa fica Bloqueado.

### E.8 Executar modificações

Só os arquivos da tarefa, com os padrões existentes:

- `withTenant`;
- `idempotentMutation`;
- outbox com `publishEvent`;
- `encryptForTenant`;
- Zod na borda;
- dinheiro em centavos.

Nada de `any`, `@ts-ignore` ou cast sem prova. Commit com caminhos explícitos e `git --literal-pathspecs`. Nunca `add -A` (há `.webm` de evidência apagados no disco).

### E.9 Validar o código

Cada comando com seu próprio código de saída. Não encadeie com pipe.

```bash
npx prettier --check <arquivos>
npx eslint <arquivos>
npx tsc --noEmit
```

### E.10 Testes unitários

`npx vitest run <caminhos>`. Suíte completa antes de cada PR: `npx vitest run` (cerca de 5 min).

### E.11 Testes de integração

Contra o DEV, com scripts `tsx --conditions=react-server` no padrão de `scripts/smoke-*`. Dados sintéticos com prefixo identificável (`TISS-TESTE`). Limpeza só dos próprios ids, nunca em lote.

### E.12 Testes E2E

Playwright contra a Preview da branch, com `E2E_AUTH_REUSE=1` e a conta de teste autorizada. **Nunca specs `production-*`.** Nunca em paralelo com outra automação logada.

### E.13 Validar arquivos TISS

1. `npx tsx scripts/tiss/corpus.ts` gera o corpus com o código real e valida internamente (XSD + regras), gravando o SHA.
2. Validadores externos: roteiro de G.5.
3. Registro na tabela de G.6.

**Nunca editar XML à mão para passar.**

### E.14 Registrar resultados

Entrada no Registro (M) com:

- data, tarefa e arquivos;
- comandos e resultado resumido (contagens);
- capturas (caminho) e SHA de arquivos;
- commit.

Sem segredo, PII ou dado real.

### E.15 Registrar falhas

Mesmo formato, com sintoma, causa raiz, correção e teste que prova. Falha preexistente é provada na `origin/main`.

### E.16 Resolver bloqueios

Entrada em L.2 com dono e o que destrava. Siga com tarefas independentes. Bloqueio externo nunca vira Concluído.

### E.17 Executar rollback

| Alteração | Procedimento |
| --- | --- |
| Código | revert do commit ou deploy |
| Migration | migration nova compensatória; nunca reescrever a aplicada |
| Dado financeiro | estorno ou lançamento compensatório auditado, nunca DELETE |
| Guia e XML | cancelar ou substituir, nunca apagar |
| Módulo | flag por clínica e interruptor de plataforma (P1.13) |

Detalhes em J.

### E.18 Retomar uma sessão interrompida

Protocolo de Retomada + `git status`/`diff` + testes da tarefa "Em execução". Reverter só o que é seu.

### E.19 Verificar a Definition of Done

Percorrer K item por item, com o link da evidência de cada um. Faltando uma, **não é Pronto para produção**.

### E.20 Preparar e homologar uma versão

1. P14.5 (gates).
2. P13 (validação).
3. P15.2 (homologação interna).
4. P15.3–P15.4 (operadora, quando houver).
5. P15.5–P15.7 (revisões e ensaio).
6. P15.8: aprovação humana e flag numa clínica piloto.
7. P15.9: monitoramento.

**Deploy de produção e ativação são do fundador.**

### E.21 Quando parar (risco)

Pare e registre quando a tarefa:

- trocar constraint ou dado existente fora do previsto;
- afetar cobrança real;
- quebrar teste de financeiro ou Payments sem explicação;
- esbarrar em dúvida regulatória sem fonte oficial;
- precisar de produção;
- precisar de dependência nova não aprovada;
- conflitar com billing ou UI;
- precisar instalar software de terceiros.

### E.22 O que exige aprovação humana

- Decisões novas materiais.
- Dependência npm nova além do `xmllint-wasm` (D7).
- Migration destrutiva.
- Produção: escrita, migration ou deploy.
- Merge de PR.
- Habilitar cliente.
- Contato com operadora real.
- Instalar o Validador C (B7).
- Uso de credencial de super admin.

---

## F. Ciclo de execução

`ANALISAR → IMPLEMENTAR → TESTAR → VALIDAR → DOCUMENTAR → REVISAR → AVANÇAR`

| Etapa | Neste projeto |
| --- | --- |
| ANALISAR | E.2, E.7 e E.21; ler os arquivos; linha de base dos testes vizinhos; planejar no Registro |
| IMPLEMENTAR | E.8 |
| TESTAR | E.9–E.12 + regressão (P14.1) |
| VALIDAR | aceite da tarefa + B.10 + G.4 quando houver TISS |
| DOCUMENTAR | E.14 e ESTADO ATUAL |
| REVISAR | diff contém só o objetivo; tipos, nulos e erros tratados; sem PII em log; autoavaliação contra K |
| AVANÇAR | E.6 |

---

## G. Estratégia de testes

Formato de cada cenário: **entrada · pré-condições · passos · esperado · obtido · evidência**. "Obtido" só com resultado real.

### G.1 Funcionais (unitários e de componente)

| ID | Alvo | Cenários mínimos |
| --- | --- | --- |
| U1 | elegibilidade cadastral | credenciado, não credenciado, plano específico × todos, vencido, contrato fora de vigência |
| U2 | contratos | TUSS inexistente, fora de vigência, valor negativo, nova versão preserva a antiga, importação com linha inválida |
| U3 | assembler Consulta e SP/SADT | snapshot completo; **sem CID mesmo com CID no prontuário de entrada**; sem `indicacaoClinica` automática; PF/PJ; CNES nulo com e sem declaração; agrupamento de sessões |
| U4 | validators | uma regra por teste, positivo e negativo |
| U5 | valores | centavos; coparticipação fixa e percentual; arredondamento; zero contratual; redução e acréscimo SP/SADT; soma = total |
| U6 | máquinas de estado | guia, autorização, glosa, coparticipação, cobertura: válidas e inválidas |
| U7 | numeração | formatos e limites (20, 12) |
| U8 | XML | golden files por tipo; escape; ordem; latin1; MD5 independente |
| U9 | carteirinha | cifra, hash, últimos 4, preferencial |
| U10 | handlers | idempotência; modalidade ausente = particular |
| U11 | glosa → ledger | só definitiva gera `write_off`; reversão compensatória |
| U12 | repasse de convênio | elegibilidade conforme D16; particular inalterado |
| U13 | importador de demonstrativo | arquivo válido, inválido, repetido (SHA), divergente |
| U14 | autorizações | consumo, vencimento, parcial, negada |

### G.2 Integração (banco DEV, outbox real)

Eventos entre contextos: conclusão → guia; aprovação → recebível; desfecho → ledger e repasse. Reconcile (financeiro e `insurance-reconcile`). Proteções contra cobrança indevida (sinal, saldo, régua). Rotas de PDF e XML. Importação de demonstrativo.

### G.3 Ponta a ponta (Playwright, Preview)

| ID | Cenário | Esperado |
| --- | --- | --- |
| E1 | particular completo | igual a hoje |
| E2 | Consulta por convênio completa | guia pronta, PDF, aprovação, lote, XML válido, recebível da operadora, sem cobrança ao paciente |
| E3 | SP/SADT com autorização e sessões | solicitação, autorização registrada, sessões, guia agrupada, lote, XML válido |
| E4 | convênio não aceito pelo profissional | opção ausente; backend recusa a submissão forjada |
| E5 | carteirinha incompleta | agenda; guia com pendências |
| E6 | autorização pendente | atendimento não bloqueado |
| E7 | guia com dados faltantes (CBO) | pendência com link para resolver |
| E8 | duplicidade (reentrega) | uma guia |
| E9 | reprocessamento após falha | guia criada, sem duplicata |
| E10 | correção depois da exportação | só substituição |
| E11 | coparticipação | estimada → confirmada → cobrada → paga; estorno |
| E12 | glosa | informada → recurso (XML) → revertida e definitiva → ledger coerente |
| E13 | demonstrativo importado | pagamentos e glosas conciliados; divergência listada |
| E14 | WhatsApp convênio | lista só cadastrados; handoff na dúvida |
| E15 | flag desligada | nada aparece; particular normal |

### G.4 Matriz de validação TISS (corpus sintético)

Cada linha é gerada pelo código real, para Consulta e SP/SADT quando aplicável.

| # | Cenário | Esperado |
| --- | --- | --- |
| V1 | Consulta válida (PF, PJ, CNES real, 9999999, tipos 1–4, regimes 01–05) | válido |
| V2 | SP/SADT válida (1 item; vários itens; sessões agrupadas; com e sem autorização; com redução e acréscimo) | válido |
| V3 | lote com 1 guia | válido |
| V4 | lote com 100 guias | válido |
| V5 | lote com 101 guias | inválido (XSD) |
| V6 | registro ANS com 5 dígitos ou não numérico | inválido |
| V7 | carteira com 21 caracteres ou vazia | inválido |
| V8 | CBO fora do domínio | inválido |
| V9 | conselho fora do domínio | inválido |
| V10 | TUSS inexistente | inválido (regra interna; XSD aceita texto). Esperado: rejeição pelo validador interno e possivelmente pelos externos com TUSS |
| V11 | TUSS fora de vigência na data | inválido (regra interna) |
| V12 | CNES ausente ou com 8 dígitos | inválido |
| V13 | CNPJ em formato incorreto | inválido |
| V14 | campo obrigatório ausente (um por obrigatório principal) | inválido |
| V15 | datas inconsistentes (atendimento futuro; validade da senha antes da autorização) | inválido (regra) |
| V16 | valor com 3 casas ou negativo | inválido |
| V17 | arquivo em UTF-8 com acento declarando ISO-8859-1 | inválido |
| V18 | caracteres especiais válidos em latin1 (acentos, `&`, `<`) | válido, com escape |
| V19 | namespace incorreto | inválido |
| V20 | hash MD5 incorreto | inválido (hash) |
| V21 | XML corrompido (truncado) | inválido |
| V22 | guias duplicadas no lote (mesmo número) | inválido (regra) |
| V23 | tipos de guia misturados no lote | inválido (XSD `choice`) |
| V24 | versão `Padrao` incompatível (ex.: 4.02.00 com estrutura 4.03.00) | inválido |
| V25 | recurso de glosa válido e inválido | conforme |
| V26 | demonstrativo de retorno válido e inválido (entrada do importador) | conforme |

**Ciclo por cenário:**

1. Gerar com o código.
2. Validar internamente.
3. Submeter a pelo menos dois validadores externos acessíveis.
4. Registrar.
5. Investigar divergências.
6. Corrigir o código.
7. Regerar.
8. Repetir.
9. Guardar a evidência.
10. Atualizar este documento.

### G.5 Roteiro dos validadores externos (manual e reproduzível)

**Regras comuns:**

- Só arquivos do corpus sintético, nunca dado real.
- Registrar o SHA-256 do arquivo **antes** da submissão.
- Captura da tela de resultado.
- Data e hora.
- Versão do validador declarada na página.

| Validador | Procedimento |
| --- | --- |
| **A — Paniquar** | abrir `https://www.paniquar.com/validador-tiss/` num navegador limpo; arrastar o arquivo; anotar o resultado e as mensagens. Processamento local declarado pela página. |
| **B — TISS Manager** | abrir `https://tissmanager.com.br/validador-tiss-online` (plano grátis: **o arquivo vai ao servidor deles**, por isso só sintético); arrastar; anotar a contagem de erros. O detalhe exige conta: **não criar conta sem autorização**. Arquivo até 3 MB, então lotes grandes ficam só nas camadas A e C. |
| **C — Validador TISS (Windows)** | só após autorização B7: instalar `ValidadorTISS_Instalador-4.30.0.exe` (versão gratuita); abrir o arquivo; anotar o resultado. Registrar a licença usada. |

**Automação:** nenhuma das três tem API. Não automatizar envio a sites de terceiros. O próprio agente pode operar A e B pelo navegador controlado, se o fundador autorizar a sessão de navegador, **somente com o corpus sintético**.

### G.6 Registro de validação cruzada

| Arquivo | SHA-256 | Esperado | Interno | A (versão, data) | B (versão, data) | C (versão, data) | Divergência | Classificação ANS | Correção | Evidência |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Corpus `c1`: 13 válidos (Consulta e SP/SADT, inclusive lotes de 100) | no `MANIFEST.json` | válido | XSD 13/13; regras, hash e codificação sem pendência | **aceito 13/13** (10/11, página "4.03.00") | **sem erro próprio 13/13**; só B1, B2 e B3 (10/11) | não executado (B7) | B1–B3 | defeitos do validador B, sem base na ANS (B.11) | nenhuma | `evidence/tiss-validadores-2026-11-10/` |
| 12 negativos de XSD (N05–N16a, N23, M19, M21) | idem | inválido | XSD recusa 12/12 | **recusa 12/12** | recusa 11/11 executados (M21 sem resposta) | — | nenhuma | coerente | nenhuma | idem |
| M20 (hash zerado) | idem | inválido | hash recusa | **recusa** (hash não confere) | **recusa** | — | nenhuma | coerente | nenhuma | idem |
| M17 (UTF-8 declarado ISO-8859-1) | idem | inválido | codificação e hash recusam; XSD aceita | **recusa** (pelo hash) | **não detecta** | — | B não detecta | consequência do defeito B3 | nenhuma no Qoro | idem |
| N22, N24, N15a, N11 (guia repetida, versão 4.02.00, data futura) | idem | inválido | regras recusam | **atenção ou aviso** em todos | **recusa** em todos | — | A só avisa | A trata como alerta; coerente | nenhuma | idem |
| N-cpf-dígito-errado | idem | inválido | regras recusam | aceita | **recusa** | — | A não confere DV | limite de A | nenhuma | idem |
| N16b, N10, N15b, N-sadt-sem-indicação, N-operadora-diferente, N-cnpj-dígito-errado; e a vigência TUSS do N11 | idem | inválido | **só as regras internas recusam** | aceita | aceita | — | nenhum externo cobre | regras de negócio fora do escopo dos dois; B declara TUSS "vigente" sem conferir | nenhuma | idem |

Consolidação por arquivo, com SHA-256 e veredito de cada camada: [`evidence/tiss-validadores-2026-11-10/cross-validation.json`](evidence/tiss-validadores-2026-11-10/cross-validation.json).

**Critério de aprovação:**

- válidos aprovados em todos os validadores aplicáveis;
- inválidos rejeitados de forma coerente com o erro introduzido;
- divergência sem explicação bloqueia P13.6.

**Nunca registrar resultado não executado.**

### G.7 Concorrência

| Cenário | Esperado |
| --- | --- |
| finalizações simultâneas da mesma consulta | uma guia |
| evento entregue N vezes | sem efeito duplicado |
| aprovação concorrente | uma vence, a outra recebe conflito |
| dois usuários montando lote | guias não repetidas |
| correção após exportação | só substituição |
| falha no meio da criação do recebível | rollback, retentativa e um recebível |
| retentativa do worker; processo interrompido | consistência transacional |
| importação concorrente do mesmo demonstrativo | uma aplicação |

### G.8 Segurança

- Isolamento e RLS.
- Papéis, com testes negativos por action e rota.
- IDOR nas rotas de arquivo.
- Carteirinha e snapshot cifrados no banco (consulta direta não mostra o claro).
- Auditoria presente.
- Exportação protegida.
- Credencial de operadora nunca devolvida nem logada.
- Logs sem PII (teste de sanitização).
- `security:inventory`.

### G.9 Regressão

Caracterização (P14.1) antes das mudanças, cobrindo:

- agendamento particular;
- sinal, saldo, Asaas e régua;
- prontuário;
- Caixa;
- repasses;
- jornadas da IA.

As suítes atuais de scheduling, financial, payments e ai-agent ficam verdes.

### G.10 Desempenho

Ver H.2. Os números entram só depois de medidos (P14.4).

---

## H. Resultados mensuráveis

### H.1 Indicadores de aprovação

| Indicador | Meta |
| --- | --- |
| guias de aceite com vínculos corretos | 100% |
| duplicatas em reprocessamento e concorrência | 0 |
| acesso entre clínicas | 0 |
| corpus válido aprovado, interno e externo | 100% |
| corpus inválido rejeitado com erro coerente | 100% |
| guia "enviada" sem registro ou recibo | 0 |
| CID exigido ou enviado | 0 |
| cobrança Asaas indevida a paciente de convênio em testes | 0, com métrica de bloqueio > 0 nos cenários de convênio |
| `write_off` sem glosa definitiva | 0 |

### H.2 Desempenho (medido em 19/11 na P14.4)

Medido com o código real em Postgres 17 descartável (`scripts/security/health-insurance-performance-db.ts`, 7/7) e, para conclusão → guia, também no Preview (DEV, só leitura). Números de máquina local; a meta tem margem grande em todos menos o pico do outbox. Evidência: `evidence/tiss-p14-4-desempenho-2026-11-19/`.

| Operação | Meta | Justificativa | Medido (19/11) | Resultado |
| --- | --- | --- | --- | --- |
| conclusão → guia (p95) | ≤ 2 min | outbox a cada minuto (`vercel.json`) | descartável, no pico: p95 133 ms (150 conclusões); Preview: p50 2,9 s, p95 16,4 s (13 conclusões reais, amostra pequena) | **cumprida** (a guia sai do evento da própria conclusão, sem esperar o cron) |
| PDF de guia | ≤ 2 s | comparável aos PDFs clínicos atuais | consulta 279 ms; SP/SADT com 10 itens 538 ms (primeiro render) | **cumprida** |
| XML de lote com 100 guias, gerado e validado | ≤ 5 s, memória < 256 MB | função Vercel com `maxDuration` 60 s | 106 ms (consulta, primeiro); pico de 149 MB num processo Node limpo | **cumprida** |
| validação de XML com 1.000 guias (importação de retorno grande) | ≤ 15 s | medir no P0.8 | demonstrativo de análise com 1.000 guias (1,1 MB): 149 ms, pico 126 MB | **cumprida** (o lote de envio vai só até 100 guias no XSD) |
| consultas de faturamento (lista de 10 mil guias, filtros) | p95 ≤ 800 ms | índices por status e operadora | `listGuides` real com RLS, 8 filtros: pior p95 23 ms | **cumprida** |
| import da TUSS 22 (cerca de 6 mil termos) | ≤ 30 s | script em lote | 5.969 termos em 362 ms (mesmo núcleo do operador do DEV) | **cumprida** |
| pico: 50 conclusões por minuto numa clínica | sem atraso acumulado > 5 min | outbox em paralelo | guia: imediata. Demais eventos da conclusão (3 por atendimento): com o lote de produção (50/min), 6 min de fila depois de 3 min de pico, pior atraso 7 min; com `OUTBOX_BATCH_SIZE=200`, 1 min | **desvio registrado** (só configuração; ficha "Outbox" em `decisoes-pendentes.md`) |

### H.3 Matriz de consistência (Etapa G): funcionalidade → tarefa → teste

| Funcionalidade (A.4) | Tarefas | Testes |
| --- | --- | --- |
| operadoras, planos, categorias | P2.1, P2.6 | U1, E2 |
| credenciamento da clínica e do profissional | P2.2 | U1, E4 |
| contratos, TUSS, vigência, valores, importação | P2.3, P2.7 | U2 |
| regras de retorno | P4.6 | U3, U5 |
| coparticipação | P5.3, P10.5 | U5, E11 |
| autorização (manual e conector) | P6.1–P6.6 | U14, E3 |
| identificação do prestador e configurações por operadora | P2.4, P2.5 | U4, G.8 |
| carteirinhas e pendências pré-consulta | P3.1–P3.3 | U9, E5 |
| agendamento (recepção) | P4.1–P4.5, P4.7 | E1, E2, E4 |
| WhatsApp | P11.1–P11.2 | E14 |
| check-in e resumo | P5.1–P5.2 | E6 |
| prontuário integrado sem CID | P7.2, P8.2, P8.4 | U3, V-matriz |
| Guia de Consulta | P7.x, P9.x | E2, V1 |
| Guia SP/SADT | P8.x, P9.x | E3, V2 |
| lotes, XML, histórico de arquivos | P9.1–P9.3 | V3–V24 |
| envio e protocolo | P9.4 | U6 |
| demonstrativos | P9.5 | U13, E13, V26 |
| glosas e recurso | P9.6, P9.7, P10.3 | U11, E12, V25 |
| pagamentos e conciliação | P9.8 | G.2 |
| relatórios e indicadores | P9.10 | queries |
| recebíveis paciente × operadora | P10.1, P10.2, P10.6 | E2, G.2 |
| repasse de convênio | P10.4 | U12 |
| proteção contra cobrança indevida | P4.5, P10.1, P10.5 | G.2, H.1 |
| flag, disponibilidade e plataforma | P1.13 | E15 |
| permissões | P1.12, P12.2 | G.8 |
| segurança, LGPD e auditoria | P12.x | G.8 |
| observabilidade | P12.6 | ensaio |
| validação multicamadas | P13.x | G.4–G.6 |
| homologação e publicação | P15.x | K |

Resultado da revisão: **todas as funcionalidades de A.4 têm tarefa, dependência, aceite e teste.**

---

## I. Governança e permissões

### I.1 Regras

O agente não faz nada disso sem aprovação:

- marcar tarefa sem validação;
- inventar resultado;
- afirmar conformidade ou homologação sem evidência;
- usar mock em produção;
- esconder erro;
- remover funcionalidade;
- migration destrutiva;
- produção;
- dado crítico sem backup e rollback;
- decisão sem registro;
- avançar com bloqueio de segurança ou regulatório.

### I.2 Matriz de permissões (direção aprovada; validar com os papéis em P1.12)

| Permissão | owner | gestor | attendant | financial | doctor |
| --- | :-: | :-: | :-: | :-: | :-: |
| `view:convenios` | ✔ | ✔ | ✔ | ✔ | ✔ (só o necessário ao próprio atendimento) |
| `manage:convenios` | ✔ | ✔ | — | — | — |
| `operate:convenios` | ✔ | ✔ | ✔ | — | — |
| `view:faturamento_convenio` | ✔ | ✔ | — | ✔ | só as guias dos próprios atendimentos |
| `manage:faturamento_convenio` | ✔ | ✔ | — | ✔ | — |

O financeiro não ganha `view:prontuario`. O escopo "próprios" do médico é filtro no backend. Sem vínculo a plano comercial por enquanto (D8). O controle é pela flag da clínica e pelo interruptor de plataforma (P1.13).

---

## J. Publicação, rollback e recuperação

### J.1 Caminho até produção

1. desenvolvimento;
2. testes automatizados;
3. validação XSD oficial;
4. validação cruzada externa;
5. homologação interna na Preview;
6. fluxos reais de clínica com dados sintéticos;
7. homologação com operadora (B5);
8. revisão de segurança;
9. revisão financeira;
10. verificação e ensaio de migrations;
11. preparação da release;
12. **aprovação humana**;
13. ativação por flag numa clínica piloto;
14. monitoramento;
15. critérios de rollback (J.4).

### J.2 Migrations

0143–0151 (provisório), em ordem de dependência. Todas aditivas, salvo a troca do CHECK (P1.10), testada antes. Cada uma compatível com o código anterior.

### J.3 Ativação

Flag por clínica, desligada por padrão. Interruptor de plataforma. **Nunca ligar para a base inteira.**

### J.4 Critérios de rollback

| Gatilho | Ação |
| --- | --- |
| cobrança indevida detectada | desligar a flag da clínica e corrigir; estornar pelo fluxo existente |
| divergência financeira > 0 sem explicação | idem |
| handler `failed` recorrente | desligar a geração automática (interruptor) e manter o manual |
| XML rejeitado em massa pela operadora | suspender lotes daquela operadora |

### J.5 Reversibilidade

| Alteração | Como reverter |
| --- | --- |
| código | revert; dados novos ficam inertes |
| tabelas novas | ficam (sem uso) ou saem por migration nova aprovada |
| `billing_mode` | ignorada pelo código antigo |
| CHECK (P1.10) | migration nova, depois de conferir que não há recebível de operadora; exige aprovação |
| recebíveis, `write_off`, guias, XML | **exigem recuperação de dados**: estorno ou compensação, cancelamento ou substituição; **nunca DELETE** |

### J.6 Versões TISS

Guias antigas mantêm a versão. Lote com uma versão só. Versão nova = builder + XSD + corpus novos.

### J.7 Recuperação

| Falha | Recuperação |
| --- | --- |
| handler parado | reconcile abre pendência; reentrega cria a guia |
| XML perdido | regenerar do snapshot cifrado (o hash precisa bater) |
| demonstrativo aplicado errado | reverter por lançamentos compensatórios |
| conector fora do ar | fallback manual |

---

## K. Definition of Done (Production Ready)

O módulo só é **Pronto para produção** quando todos os itens tiverem evidência:

1. escopo de A.4 implementado conforme a matriz A.3;
2. jornadas de G.3 aprovadas;
3. fluxos financeiros consistentes (H.1);
4. zero cobrança indevida conhecida;
5. guias suportadas geradas corretamente;
6. PDFs conforme os modelos oficiais (P13.7);
7. XMLs aprovados na validação oficial (P13.2);
8. validação externa executada e divergências resolvidas (P13.3–P13.6), com P13.5 dependente de B7;
9. arquivos versionados com SHA;
10. regras TISS e TUSS respeitadas;
11. geração idempotente (G.7);
12. multi-tenant validado (P12.1);
13. testes críticos aprovados;
14. nenhum bug crítico ou bloqueante aberto;
15. observabilidade funcionando (P12.6);
16. rollback documentado e ensaiado (P15.7);
17. este documento atualizado;
18. documentação operacional completa (P15.1);
19. homologações exigidas comprovadas (P15.3–P15.4) para os tipos de guia liberados.

**Estado "Publicado":** P15.8 e P15.9, com autorização. Aprovação técnica não equivale a aceite por todas as operadoras.

---

## L. Decisões, bloqueios e riscos

### L.1 Registro de decisões

| ID | Decisão | Status |
| --- | --- | --- |
| D1 | base `origin/main`; migrations a partir de 0143 com reconferência; rebase depois do #53; telas só com primitivos compartilhados | **Aprovada** (diretriz de 10/11, com reconferência obrigatória) |
| D2 | contexto `health-insurance` | **Aprovada** (auditoria rev.2 confirma, C.1) |
| D3 | recebível da operadora ligado à guia; troca do CHECK `lancamentos_auto_origin_chk` | **Aprovada como direção**; a troca só é aplicada depois dos testes rigorosos de P1.10 |
| D3b | ~~glosa como `write_off` direto~~ → **só glosa definitiva gera `write_off`**; os demais estados não mexem no ledger; reversão compensatória | **Aprovada** (diretriz §3.10) |
| D4 | recebível da operadora na aprovação para faturamento | **Aprovada** |
| D5 | ~~coparticipação simples~~ → **ciclo completo** (C.8), cobrança só depois de confirmada e se a política permitir | **Aprovada** (diretriz §3.9) |
| D6 | terminologia em tabelas globais importadas do oficial com SHA | **Adotada**: decorre do requisito "versões e códigos configuráveis"; pode ser vetada |
| D7 | `xmllint-wasm` 5.3.0 (MIT, libxml2 2.13.8, 892 KB, sem dependência de runtime; `@types/node` é peer `>=16`) | **Aprovada para adoção** depois da avaliação local de P0.8; o runtime na Vercel é critério de aceite de P9.2. A dependência só entra no `package.json` em P9.2. |
| D8 | matriz I.2; **sem vínculo a plano comercial**; flag por clínica + controle de plataforma; nada ligado por padrão | **Aprovada** |
| D9 | carteirinha cifrada + hash + últimos 4 | **Adotada**: requisito de proteção (§7.5) |
| D10 | snapshot da guia cifrado com hash | **Adotada**: idem |
| D11 | valores padrão da Consulta (regime 01, acidente 9, tipo 1, ou 2 em retorno contratual), editáveis antes da aprovação | **Adotada** |
| D12 | `ai_clinic_config.convenios` só como fallback sem o módulo | **Adotada** |
| D13 | matriz de escopo A.3: Consulta e SP/SADT (tabela 22) integrais; outras despesas fora desta versão e declarado; internação, honorários, odonto e anexos n/a | **Adotada** pelo agente (escopo delegado pela diretriz §3.5); reavaliar outras despesas com demanda |
| D14 | validação externa manual, só com corpus sintético; sem automação contra sites de terceiros | **Adotada** (diretriz §4.3 e §4.6) |
| D15 | conectores de operadora: porta + adapter manual + adapter SOAP genérico testado contra stub; "Homologado" só com operadora real | **Adotada** (diretriz §3.6) |
| D16 | repasse de convênio: elegibilidade configurável por clínica (`na_conclusao` / `na_aprovacao` / `no_recebimento`), **padrão `no_recebimento`** (sem antecipação); fluxo particular inalterado | **Adotada** (diretriz §3.11); a clínica muda a política conscientemente |
| D17 | `indicacaoClinica` da SP/SADT (opcional) nunca preenchida automaticamente a partir do prontuário; só com ação explícita do médico, quando a operadora exigir | **Adotada** (finalidade limitada, LGPD) |
| D18 | CNPJ alfanumérico aceito no validador compartilhado (`src/lib/validation/cnpj.ts`), com forma canônica idêntica para CNPJ numérico (hash e dados existentes inalterados) e `/join` normalizando como o perfil; o documento do **titular da cobrança** continua só numérico até cada gateway provar suporte (B11), mas as letras deixaram de ser descartadas | **Aprovada** pelo fundador em 11/11 (correção transversal autorizada); commit isolado `fcfaa449` |
| D19 | DEV compartilhado: nenhuma migration nova é aplicada de forma persistente enquanto o PR #53 estiver aberto; cada migration nova é validada por **ensaio transacional no DEV** (`BEGIN` → SQL → sondas de RLS e privilégio → `ROLLBACK`), sem tocar em `drizzle.__drizzle_migrations`; o `when` do journal é o relógio real do momento da criação, nunca um valor no futuro | **Adotada** pelo agente (diretriz de 11/11: "evitar interferências entre os agentes") |
| D20 | ~~arquivos do convênio no banco~~ **revisada (N.7) e aprovada em direção técnica pelo fundador em 11/11 (S10).** No Postgres ficam registros, relacionamentos, metadados, SHA-256 e versão TISS. Os bytes de XML, PDF e comprovantes ficam em armazenamento privado, cifrados por clínica e gerados em memória, com acesso só pelo servidor, leitura e exportação auditadas, sem sobrescrita, com versões rastreáveis e retenção, backup e descarte controlados. **Ressalvas:** (a) o alcance do requisito 56 continua questão regulatória aberta (S9, pergunta 2), sem conformidade presumida; (b) nenhum arquivo obrigatório é apagado por alteração de registro; (c) a política de retenção depende da orientação jurídica (B6) | **Aprovada (direção)**, 11/11; 0146 e 0147 seguem o modelo |
| D21 | HMAC de busca da carteirinha sobre `clínica:registro ANS:número normalizado` (não o HMAC global do CPF): a mesma carteirinha não gera o mesmo hash em duas clínicas | **Adotada** pelo agente em 11/11 (privacidade; requisitos 62 e 79) |
| D22 | ordem de integração: **primeiro estabilizar e integrar o #53; depois reconciliar e integrar o #55**. **Corrigida em 11/11:** a orientação anterior ("o #53 começa em 0146 ou acima") estava errada, porque a 0146 e a 0147 são do convênio. Regra atual (`docs/convenios/coordenacao-migrations.md`): (1) o que está aplicado no DEV (0000–0143) não muda; (2) caminho preferido: o #53 entra sem migration nova, e o #55 faz rebase e mantém 0143–0147 (a união passa no gate do #53, provado em `migration-ledger.test.ts`); (3) se o #53 precisar de migration antes do merge, para e combina com o fundador. A saída prevista: incluir a 0143 byte a byte, numerar a dele como 0144, e o #55 renumera as não aplicadas; (4) nenhuma aplicação persistente no DEV antes disso | **Direção do fundador** (11/11); não autoriza merge |
| D23 | DEV compartilhado: **nenhum ensaio de DDL**, nem com ROLLBACK, em tabelas do DEV sem autorização específica do fundador (o ensaio da 0148 travou `appointments` e `lancamentos` por ~7,6 s). Provas de migration só em Postgres descartável, banco ou schema isolado, com dados representativos e simulação de concorrência. Ensaio no DEV, se preciso, é pedido antes com justificativa, impacto de lock e recuperação | **Decisão do fundador** (11/11, noite). Substitui o ensaio transacional da D19 |
| D24 | **Trial de 14 dias é para conhecer o Qoro.** Convênios TISS, cobrança de pacientes pelo Asaas e Agentes de IA só com assinatura paga e ativa, no plano que inclui o recurso; bloqueio efetivo no servidor (não basta esconder botão); sem exceção ao limite de 15 recebíveis; suspensão comercial não apaga dado (só barra operação nova); a fonte de "pago" é a liberação por fatura paga verificada do #53. Para Convênios, assinatura paga não substitui a habilitação controlada do módulo. `past_due` com a clínica ativa segue a graça do dunning (ADR-016), ajustável numa linha se o fundador preferir | **Decisão do fundador** (11/11, definitiva). Corrige a orientação provisória do R33 |
| D25 | **Conta da guia dentro do módulo** (0152: `hi_glosses`, `hi_payments`, `hi_payment_allocations`, visão `hi_guide_accounts`) é a fonte de faturado, pago, glosado e pendente; o lançamento no livro financeiro da clínica (P1.10/P10.2/P10.3) vem depois, a partir dela | Adotada em 12/11 (técnica): a ponte muda tabela compartilhada e depende da D23 |
| D26 | **Carência limitada e preservação** (D24 + seção 7 da orientação de 12/11): operação nova negada com período pago vencido fora do `grace_period_until` gravado pelo billing (`period_expired`, mesma regra do #53); glosa, recurso, pagamento, retorno, download e auditoria seguem com a assinatura suspensa | Adotada em 12/11; pendentes de aprovação: D24-a (recurso como preservação), D24-b (duração da carência), D24-c (assinatura antiga sem período) |
| D24-a | **Aprovada (12/11):** recurso de glosa é preservação de obrigação anterior; segue com a assinatura suspensa, com vínculo real verificado (glosa da guia enviada, justificativa humana, protocolo ou evidência) e auditoria; não cria operação nova. Prova: glosas 16/16 (cenário 15), XML do recurso 6/6 |
| D24-b | **Aprovada (12/11):** nenhuma carência própria em Convênios; vale a política central do billing (#53). A 0154 trouxe para o banco as duas regras de período do #53 que faltavam; cadeia unida compara em 10 estados |
| D24-c | **Aprovada (12/11):** assinatura antiga sem período pago verificável não tem acesso premium indefinido: Convênios exige fatura paga cobrindo hoje (`period_unverified` sem ela); cobrança e IA na compatibilidade transitória do #53 com alerta administrativo (`qoro_subscription_period_audit`); sem backfill |
| D27 | **Adotada (12/11):** o recebível da operadora nasce no ENVIO da guia (faturado = enviado); dinheiro recebido e ainda não alocado a guias fica na conciliação de Convênios (não entra no livro até alguém alocar); a glosa nunca vira movimento de caixa |
| D28 | **Adotada (12/11):** a interface de Convênios mora em `/convenios` (módulo próprio, como o Caixa): sob `/financeiro` o `loading.tsx` faria o 404 de guia ou lote inexistente sair como 200 (HTTP-001). As rotas de download continuam em `/financeiro/convenios/arquivos` e `/financeiro/convenios/guias/[id]/pdf` |

### L.2 Bloqueios

| ID | Bloqueio | Afeta | Destrava quando |
| --- | --- | --- | --- |
| B4 | PR #53 aberto (0136–0142, aplicadas no DEV; head `a5984e23`) e UI não mergeada | aplicação de migrations no DEV (E.5) e merge final | merge ou ordem decidida; o #53 sem migration nova até lá (D22 corrigida) |
| B5 | operadora e clínica piloto para homologação | P6.5 (homologação), P15.3, P15.4 | piloto definido pelo fundador |
| B6 | orientação jurídica de retenção de guias e carteirinhas | P12.3 | orientação |
| B7 | Validador C (Validador TISS para Windows) | P13.5 | **instalação na máquina principal não autorizada** (11/11). Alternativas a avaliar: licença comercial (preço não público; contato com o fornecedor), máquina ou VM isolada sem dado real, autorização expressa do fornecedor para uso no desenvolvimento. Validação já em vigor: XSD oficial com dois motores independentes (libxml2 e .NET), camada interna e validação cruzada A/B. O Qoro **não depende** desse validador para operar |
| B8 | aprovação humana de release e ativação | P15.8, P15.9 | fundador |
| B9 | ~~conexão com o DEV instável (10/11, tarde)~~ **resolvido** | P1.3 | a carga entrou; a lentidão segue registrada em R17 |
| B10 | aderência do Qoro ao Componente de Segurança e Privacidade da ANS (seção N): direção do fundador em 11/11 para S1–S10 (N.8.1). **Nada é ligado para usuários reais nem para clínicas reais** sem aprovação específica; desenvolvimento e testes só em ambiente isolado | P12.9–P12.13, P15 | aprovação de cada ligação e respostas da consulta S9 |
| B11 | CNPJ alfanumérico do titular da cobrança | liberar o alfanumérico na cobrança (D18) | **Asaas: sandbox aceita e confere o DV** (11/11, `evidence/tiss-gateways-2026-11-11`); falta produção ou assinatura e decisão do fundador. **AbacatePay: delegado ao agente do PR #53** (não testado aqui, para não concorrer nos mesmos endpoints) |

B1–B3 da rev.1 foram resolvidos pela diretriz de 10/11 (D1–D8).

### L.3 Riscos

| ID | Risco | Prob. | Impacto | Mitigação |
| --- | --- | :-: | :-: | --- |
| R1 | cobrança Asaas indevida | média | alto | P14.1 antes; P4.5, P10.1, P10.5; métrica de bloqueio |
| R2 | quebra do UNIQUE de lançamento por atendimento | baixa | alto | D3 |
| R3 | XML válido recusado pela operadora | média | médio | P13 + P15.3/4 + mensagens claras |
| R4 | dados obrigatórios ausentes | alta | médio | pendências guiadas |
| R5 | CNPJ não normalizado | média | médio | D18: perfil, fornecedores e `/join` normalizam e validam; restam os CNPJs já gravados pelo `/join` com a pontuação digitada (sem migração; o `cnpj_hash` não é usado em consulta) |
| R6 | colisão de migrations | média | alto | E.5 |
| R7 | conflito visual com a UI | alta | baixo | primitivos compartilhados |
| R8 | IA prometer cobertura | média | alto | P11 + guardas |
| R9 | repasse antecipado ou preso | média | médio | D16 + P10.4 |
| R10 | terminologia desatualizada | média | médio | vigência por termo; import por competência |
| R11 | `xmllint-wasm` inadequado em produção | baixa | médio | P0.8 antes de adotar |
| R12 | validador externo indisponível ou divergente | média | baixo | três camadas; ANS como referência; operação nunca depende deles |
| R13 | DEV compartilhado com migrations de outras branches | média | alto | E.5 passo 5 |
| R14 | agrupamento de sessões diferente por operadora | alta | médio | regra por operadora (P2.5) + conferência humana |
| R15 | escopo grande demais para uma clínica piloto inicial | média | médio | flag por clínica e por operadora; tipos de guia liberados um a um |
| R16 | ~~o validador de CNPJ compartilhado só aceita dígitos~~ **mitigado em 11/11** (D18, `fcfaa449`): os dois formatos são aceitos no cadastro, com compatibilidade provada contra a implementação antiga em 5.000 CNPJs numéricos; segue aberto só o titular da cobrança (B11) | baixa | médio | B11 |
| R17 | DEV compartilhado instável ou lento (pooler em outra região) atrasa a validação conectada | média | médio | scripts com log, conexão própria e transação única; repetir; código puro avança em paralelo |
| R18 | o Qoro não atender aos requisitos obrigatórios do Componente de Segurança e Privacidade da ANS ao tratar dados TISS | alta | alto | P12.8 + B10 antes de "Pronto para produção" |
| R19 | **sombra de `when` no DEV**: o `drizzle-kit migrate` só aplica entradas com `when` maior que a última aplicada; uma migration nossa com `when` no futuro faria o DEV pular em silêncio uma migration do billing criada depois com `when` menor | média | alto | D19: `when` = relógio real e nada persistente até o merge do #53. Em 11/11 17:34 UTC a 0143 (17:00 UTC) já estava no passado |
| R20 | validador externo com defeito induzir correção errada (ex.: "corrigir" o hash para o cálculo em UTF-8 do B) | média | alto | ANS como referência; correção só com classificação em G.6; nunca editar XML para passar |
| R21 | bloqueio por inatividade de 10 min (R83 da ANS) gerar fricção na recepção e no consultório ou perda de dado em formulário | alta | médio | rascunho no servidor antes do bloqueio; aviso aos 9 min; desbloqueio que restaura o contexto; perfil só nas clínicas com convênio (N.4) |
| R22 | colisão de migrations entre o #53 e o #55. A 0143 do convênio está aplicada no DEV, e o gate do #53 exige `idx` contíguo, então qualquer migration nova do #53 antes do merge colide | média | alto | aviso no topo; D22 corrigida; `docs/convenios/coordenacao-migrations.md` com a mensagem ao agente do #53; `migration-ledger.test.ts`; ledger do DEV por hash; nada aplicado no DEV até a ordem ser resolvida |
| R23 | variáveis `ASAAS_*` sem sufixo no `.env.local` apontam para **produção** | média | alto | **trava `src/lib/payments/sandbox-guard.ts`** (`eed6ab06`): lê só `_DEV`, sem fallback, e exige host de sandbox e chave de homologação |
| R24 | a D20 original (bytes no banco) ter sido adotada com leitura incompleta do requisito 56 | baixa (corrigida) | médio | revisão N.7; nenhum byte de arquivo foi gravado no banco; a 0146 já segue a opção B |
| R25 | CHECK de texto obrigatório que aceita NULL (`char_length(NULL)` dá NULL e o CHECK passa). Aconteceu na 0146: excesso de consumo com aprovador e sem motivo era aceito | baixa (corrigida) | alto | `IS NOT NULL` explícito na 0146 e na 0147; regressão no harness; teste estático em `guide-migration.test.ts`. Regra: todo CHECK de motivo obrigatório testa a ausência |
| R26 | evidência citada e não versionada: o `.gitignore` ignora `*.log`, e os logs das provas de migration nunca tinham entrado no git | baixa (corrigida) | médio | logs sanitizados versionados com `git add -f` (`922cbaa2`); conferir `git ls-files` ao citar evidência |
| R27 | exclusão definitiva de paciente (LGPD) falhar quando há guia, porque a 0147 recusa, por retenção | média | médio | P12.13; nenhuma guia existe em produção; o fluxo de exclusão precisa tratar o caso antes da ativação |
| R29 | o gatilho de segurança da 0148 em `lancamentos` (tabela do financeiro) recusar um caminho legítimo do financeiro | baixa | médio | só age em recebível ligado a atendimento de convênio (inexistente até a ativação); particular e lançamento avulso provados iguais; ensaio no DEV com lançamentos reais intactos; conferir na reconciliação (checklist da coordenação) |
| R30 | coparticipação confirmada sem cobrança automática (sem link Asaas nem régua) até a política da P10.5 | média | baixo | recebível aparece no Caixa pelo valor certo; a recepção cobra no balcão; nada é cobrado sem confirmação |
| R31 | convênio concluído sem cobertura, ou SP/SADT, não gera guia automática | média | médio | **mitigado (P7.4):** vira pendência persistente com motivo e responsável, retomada pelo reconcile; nenhum recebível cheio é criado. A SP/SADT segue manual até a P8.7 |
| R32 | o ensaio com ROLLBACK da 0148 travou `appointments` e `lancamentos` do DEV compartilhado enquanto rodava (~7,6 s) | baixa | médio | **encerrado pela D23:** nenhum ensaio de DDL no DEV sem aprovação; provas só em Postgres descartável |
| R28 | arquivos editados depois de aplicados (0033, 0037, 0051, 0071, 0093, 0124: hash diferente do DEV) | baixa | baixo | o Drizzle não confere hash; registrado no ledger; sem ação neste PR |
| R33 | ~~clínica em avaliação no limite de 15 recebíveis: a coparticipação confirmada não vira recebível~~ | — | — | **Encerrado em 12/11 pela D24**, com prova: clínica em trial não liga Convênios nem marca atendimento como convênio (servidor e banco), então não existe coparticipação no trial; o limite de 15 não mudou e não há exceção (cadeia unida com o #53 `e8309aee`, 8/8) |
| R34 | o bucket privado `tiss-files` ainda não existe em nenhum ambiente; sem ele a exportação falha e nada é marcado como exportado | alta (até criar) | médio | pré-requisito de implantação; criar privado, sem URL pública, só com service role |
| R35 | ~~validação XSD no app depende da P9.2~~ | — | — | **Mitigado em 12/11:** motor XSD no app, testado no `vitest` e no build isolado (rota de prontidão no `security:http`); resta a chamada na Preview da Vercel |
| R36 | ~~PDFs oficiais ainda não existem~~ | média | médio | **Mitigado em 12/11:** PDFs da Consulta e da SP/SADT no modelo oficial, testados e comparados com a ANS. Falta: rota de download (P12.7), tela (P7.7), emissão da SP/SADT (P8.7) e o aceite do impresso pela operadora (H13, H14) |
| R37 | **Mitigado (12/11 tarde):** a ponte da conta da guia com `lancamentos` está pronta como candidata 0153 (18/18 em Postgres descartável, ensaio de aplicação em 1 M linhas: 3,8 s, maior espera de escrita 412 ms). Fica aberto até a aplicação autorizada da cauda 0144–0154 no DEV | alta | média | aplicação pelo plano `docs/convenios/aplicacao-0153.md` |
| R38 | o gatilho `validate_payment_transaction_insert` (0057/0073, código da `main`) somava pagamentos por `lancamento_id` sem índice utilizável (a RLS compara `clinic_id::text`): leitura do livro inteiro a cada pagamento — **24,9 ms por pagamento particular (runtime) e 110 ms (service_role) com 1 M de pagamentos**, crescendo linearmente | média | alta (com volume) | **Corrigido na branch, testado (12/11):** 0155 acrescenta `clinic_id = NEW.clinic_id` à soma (o app e o ramo de convênio já filtravam); com 1 M: 8.137 → 4 páginas lidas, 24,9 → 0,66 ms (runtime), 110 → 0,58 ms (service_role), 148 → 785 pagamentos/s com 16 clínicas; equivalência diferencial 366/366 operações e estado final idêntico; pré-voo no DEV 0 linhas divergentes. **Pendente:** aplicação (junto da cauda, com aprovação) |
| R41 | fila do validador XSD: custo fixo por validação (worker novo + compilação do wasm) | média | média | **Mitigado** (12/11, `8b720c7c`): pool de workers persistentes, wasm compilado 1×, instância nova por validação; concorrência 2: 1 guia 2,2 → 31,6/s, 100 guias × 30 itens 1,6 → 5,0/s; chave `TISS_XSD_POOL=off`. Aberto: exportação assíncrona (R45) e medição nos vCPUs da Vercel |
| R42 | o gancho do repasse no faturamento podia desfazer a guia se a criação do repasse falhasse | alta | baixa | **Corrigido** (12/11): ponto de salvamento; falha vira métrica `insurance.payout.ensure_failed` e o repasse é criado depois |
| R43 | testes de PDF estouravam 30 s com CPU disputada e cobertura | baixa | média (local) | **Corrigido e medido** (12/11): render e leitura uma vez por documento, limite próprio medido só nos blocos que renderizam; 3 rodadas sob 2× sobrecarga: 22/22, pior 18,5 s |
| R44 | configuração do convênio sem tela | alta | certa | **Resolvido** (13/11): clínica sintética zerada configurou tudo pela interface no Preview DEV (`convenios-config-preview.spec.ts`); só a habilitação operacional segue com o Qoro (decisão, não lacuna) |
| R45 | exportação assíncrona do lote exigia leitura delegada | média | certa | **Resolvido** (13/11, `779a5702`): `readBatchGuidesDelegated` (escopo do lote, permissão de quem pediu conferida na execução, auditoria em nome dela), handler destacado, harness 10/10 com o worker real e validação no Preview (job processado em 10,4 s, leitura `exportacao_xml_delegada` auditada) |
| R46 | constante exportada de módulo `use client` usada em Server Component vira referência de cliente (500 no detalhe da solicitação) | alta | ocorreu | **Corrigido** (12/11, `f7d40dec`) + `client-boundary.test.ts` |
| R47 | motor XSD fora do rastreamento das funções em `/convenios/**` (só `/financeiro/convenios/**` era incluído) | alta | ocorreu | **Corrigido** (12/11, `d163455a`); lote validado no XSD na Vercel pelo navegador |
| R48 | `<span class="sr-only">` em cabeçalho de tabela escapa do contêiner e alarga a página no celular | média | ocorreu | **Corrigido** (13/11, `bf59cbc3`) em 4 telas; nome acessível por `aria-label` |
| R49 | Preview e DEV não têm cron do outbox: a guia da conclusão, o recebível da coparticipação e o XML em segundo plano nunca saíam fora de produção | alta | ocorreu | **Mitigado** (13/11): processamento logo depois da resposta só pelas chaves do request (`runOutboxEventsNow` via `after`), cron como garantia |
| R50 | remarcar um atendimento de convênio o transformava em particular (abria sinal e saldo cheio) | alta | ocorreu | **Corrigido** (13/11, `67c2dee6`): a remarcação mantém `billing_mode`; o banco confere habilitação e D24 |
| R51 | React #418 (hidratação) | média | ocorreu | **Causa determinística corrigida** (13/11, `60cd228c`): reproduzido SEMPRE com relógio do navegador adiantado e fuso de Tóquio em `/consultorio` e `/caixa` — `Date.now()` na renderização ("aguardando há X min") e hora sem fuso explícito; corrigido com `useHydratedNow` e fuso explícito (`QORO_DATE_TIME_ZONE`/`todayYmdIn`), regressão de hidratação (vitest, com controle) e `e2e/hydration-r51-preview.spec.ts` (desktop e celular). A jornada voltou a reprovar qualquer erro de página. **Aberto**: variante HTML rara na conciliação (1 em 60+ cargas, não reproduz sob comando); instrumentada (HTML do servidor, DOM do cliente, rota, SHA). A branch de UI já corrige o fuso em conversas, consentimento, prontuário e auditoria **14/11:** o agente AbacatePay reproduziu 1 em 7 no dashboard do `a04a1535` (assinatura `$RS`/parentNode do streaming); a varredura ganhou sonda no momento do erro (pilha, readyState, segmentos S:/B:/P: sem conteúdo) e rodada de estresse (rede lenta + cache quente): 1 ocorrência em ~120 navegações (conciliação, gestora, desktop, argumento HTML = divergência de elemento) sem captura (o reporter list não gravava anexos; o lançador agora grava JSON); 2 repetições da gestora e 64 cargas de estresse limpas. Continua **aberto** **14/11 (noite):** ver o registro M; continua **aberto**. **15/11:** jornada 25/25 (`2273f96d`) e etapa do histórico 1/1 (`c5fce3fa`): 25 testes de navegador com a asserção de erro de página, **0 ocorrências** (o relatório anterior somou as duas execuções como "26 etapas"; são 25 testes de navegador em dois SHAs, mais a prova DEV sem navegador). A UI corrigiu o "hoje" do Caixa com o fuso da clínica vindo do servidor (`ClinicTimeZoneProvider`), a mesma divergência que o TISS corrigiu com `todayYmdIn()`: no rebase fica a versão da UI (handoff-ui.md §9.4). Evidência positiva, causa da variante rara **não** demonstrada. **15/11 (tarde):** **1 ocorrência** do #418 variante HTML (`args[]=HTML`) em `/convenios/guias/<id>` no Preview `a87fbded` (~15h56), no teste de trial das regressões complementares (página final: guia com o aviso "Convênios faz parte das assinaturas ativas"); as asserções funcionais passaram e o teste reprovou só pelo erro de página, como deve (sem tolerância); a repetição completa passou limpa (12/12). Evidência em `evidence/tiss-ciclo-2026-11-15-tarde/` (log e contexto da página). Continua **aberto**, sem causa atribuída |
| R52 | o protocolo do lote aceitava texto livre, mas o recurso de glosa TISS 4.03 exige `numeroProtocolo` numérico de até 12 dígitos: o XML do recurso falhava no XSD depois | alta | ocorreu | **Corrigido** (13/11, `f364c6ec`): a action e o campo só aceitam de 1 a 12 dígitos |
| R53 | "Gerar link de cobrança" da coparticipação sempre avisava "pedido registrado", mesmo quando nada era cobrado (clínica sem conta Asaas) | média | ocorreu | **Corrigido** (13/11, `e60df9e2`): o aviso mostra o resultado real (link criado ou "receba no Caixa") |
| R54 | estorno feito direto no Asaas não era refletido no Qoro | média | ocorreu | **Resolvido no código** (14/11, `1b09267e`, 0160 aplicada no DEV): estornos DONE lidos com a chave da clínica (webhook ou varredura do financial-reconcile), atribuição contra as intenções confirmadas, idempotência pelo patamar acumulado (`patient_external_refunds`), compensação no livro ligada à baixa original, pendência, repasse suspenso, coparticipação estornada; revisão humana para disputa, intenção aberta e valor divergente. Provas: 14 + §10 da coparticipação + unitários. **Não homologado no Sandbox** |
| R55 | `hi-r38-ledger-equivalence-db.ts` não rodava desde a 0156 | baixa | ocorreu | **Resolvido** (14/11): causa no teste (cadeia parada na 0154 com o código atual, que grava colunas da 0156); agora cadeia completa e a diferença V0/V1 é só o corpo da função (0153 × 0155), pelos arquivos reais; 4/4, 366 operações idênticas, mesmas asserções e tolerâncias |
| R56 | composição de migrations entre #53 e #55: o Drizzle pularia em silêncio uma migration que chegue com `when` menor que a última aplicada (0159 × 0160) | alta | prevenido | **Mitigado com guarda automático** (14/11, noite): `src/lib/db/migration-composition.ts` + manifesto da fronteira (0136–0143, 0158–0160) nos migradores de produção e de DEV; prova com o migrador real em descartável (11/11) e contra o ledger do DEV (só leitura). Aberto até o lançamento coordenado: o ledger de produção não foi lido (consulta negada nesta sessão) **14/11 (fim da noite):** a cauda 0143–0158 inteira fixada (o release do #53 a congela do `4d0ed1d5`, idêntica ao HEAD); pré-voo do ledger de produção pronto, só leitura provada (BEGIN READ ONLY, papel sem escrita, 14/14), aguardando autorização |
| R57 | deriva histórica de hash no ledger do DEV (6 migrations da `main` anteriores à 0136: 3 aplicadas em CRLF, 3 sem variante que bata) | baixa | ocorreu | Registrado como aviso, não bloqueio (o Drizzle nunca relê migrations aplicadas); hash estrito a partir da 0136 e em toda fixada. Conferir em produção pelo `--check-composition` antes do lançamento **14/11 (fim da noite):** classificadas (coordenacao-migrations.md §15): 3 só CRLF, 3 textuais sem efeito no catálogo do DEV; nada corrigido; o release do #53 aceita exatamente essas seis |
| R58 | eventos do Preview no Sentry com `environment=production` | média | ocorreu | **Corrigido no #55** (14/11, noite) com o mesmo trecho do #53 (`68de428c`/`a5984e23`): `VERCEL_ENV` no servidor/edge e `NEXT_PUBLIC_VERCEL_ENV` no navegador; teste 8/8. Conferência do bundle do Preview no registro M |
| R59 | respostas erradas sob concorrência (achadas na P14.2): aprovação simultânea, guia já em lote e lote pedido duas vezes ao mesmo tempo respondiam "Este registro já existe." | média | ocorreu (harness; nunca visto em uso) | **Corrigido** (14/11–15/11): trava da linha da guia na emissão, regra GUIDE_IN_ACTIVE_BATCH no serviço de lote, idempotência do lote sob pedidos paralelos (savepoint); integridade já estava garantida pelo banco; harness de concorrência 5/5 e lotes 16/16. **15/11:** a mensagem da aprovação concorrente só chegava certa ao serviço; a ação agora a traduz (ver P14.2) |
| R61 | **(20/11, noite: R61-B implementado e provado em composição com o #53; aguarda o #53 aplicar o patch e o GO R61-C)** outbox compartilhado sem capacidade para o pico: com `OUTBOX_BATCH_SIZE=50`, um pico curto de 50 conclusões/min deixa até 8 min de atraso (meta H.2: 5), e o regime de 50/min por 15 min faz a fila crescer 106/min (atraso de até 33 min; capacidade sustentada atual de cerca de 15/min) nos eventos do cron (recebível particular, reserva do prontuário, demais clínicas); consumidor em pane pode levar o tick além dos 60 s já hoje | média | alto | benchmark de 20/11 (25 rodadas, integridade 100%): lote 200 → 1 min no pico, 3 min a 2× o pico; proposta, monitoramento e retorno em `outbox-capacidade.md`; **condição de liberação de produção** (GO do fundador); orçamento de tempo do tick como decisão de plataforma à parte |
| R60 | backup gerenciado do Supabase: ativado (informado pelo responsável), mas tipo, última execução, retenção, PITR e restauração não verificados tecnicamente | alta | aberto | Matriz e plano de ensaio em coordenacao-migrations.md §14; verificação pelo painel; restauração lógica provada no DEV (§12) |
| R39 | a interface de Convênios não está no menu: a navegação está sendo reescrita na branch de UI (`ui/refactor-qoro-20261108`) | baixa | alta | acrescentar a entrada `/convenios` no `modules.ts` depois do merge dessa branch (uma linha) |
| R40 | DEV e Preview sem as tabelas `hi_*` | alta | — | **Encerrado** (12/11, 22:28 UTC): cauda 0144–0158 aplicada no DEV (`aplicacao-0153.md` §11); telas validadas no Preview com a fixture sintética `e2e-hi-*` |

---

## N. Análise transversal: Segurança e Privacidade ANS (aberta em 11/11/2026)

> Seção separada porque o alcance é o Qoro inteiro, não só convênios. **Nada desta seção altera a
> autenticação global sem aprovação (S1–S9 em N.6).** A seção M (Registro) continua sendo a última
> do documento.

### N.1 Fonte, versão e escopo [VERIFICADO no pacote oficial]

- **Fonte:** página oficial do Padrão TISS de setembro/2026 (`gov.br/ans/.../padrao-tiss-setembro-2026`), link "Baixar Componente de Segurança e Privacidade" → `PadroTISS_segurana_202511.zip` (SHA-256 `09af14231ae40b95d055fb3effbadfba1f71bdf676a5a3c69a057bace0d2ff73`), com PDF e planilha de mesmo conteúdo.
- **Extração reproduzível:** `scripts/tiss/security/extract-requirements.ts` → [`data/tiss/seguranca/202511/requisitos.json`](data/tiss/seguranca/202511/requisitos.json) (texto integral de cada requisito, SHA da planilha). A análise abaixo cita esse texto, não resumos.
- **Contagem:** 58 requisitos. Em 11/11/2026, **53 vigentes**: 42 obrigatórios e 11 recomendados. 66, 68, 70, 75 e 76 terminaram em 30/06/2026, substituídos por 85, 81, 84, 82 e 83.
- **Escopo, texto oficial:** "Os requisitos que compõem esta relação, se aplicam a todos os sistemas e portais que tratam os dados que fazem parte do Padrão TISS para troca de informações na saúde suplementar." O Componente Organizacional 202609 (itens 119–126) liga o componente à RN 501.
- **Interpretação do alcance (a confirmar com assessoria regulatória, S9):**
  - a obrigação recai sobre operadoras e prestadores (a clínica), e alcança o Qoro por ser o sistema que a clínica usa para tratar esses dados;
  - "dados que fazem parte do Padrão TISS" são os das mensagens e guias: beneficiário, carteirinha, atendimento, procedimentos, valores e glosas;
  - uma clínica que não fatura convênio pelo Qoro não trata esses dados no Qoro;
  - mas, numa clínica com convênio ligado, o mesmo login dá acesso aos dados TISS, então os controles de autenticação valem para os usuários dessa clínica.
- **Requisitos por sujeito:** vários se dirigem só a operadoras (73, 80) ou a certificados digitais (12–18), e valem só quando houver certificado (assinatura ou conector, P6.5).

### N.2 Matriz requisito × Qoro (situação verificada no código em 11/11)

Legenda: **A** atende · **P** parcial · **L** lacuna · **n/a** não se aplica · **?** depende de configuração do provedor não verificada.

| Req. | Condição | Vigência / prazo | Aplica-se a | Qoro hoje (evidência) | Sit. |
| --- | --- | --- | --- | --- | --- |
| 1, 37 | Obrig. | 2012/2014; 2018 | todo acesso a dado identificado | toda rota e action exige sessão (`requireUser`, `page-guard.ts`; middleware não é o controle primário, ADR-008 D22) | A |
| 2, 3, 38 | Obrig. | 2012/2014; 2018 | portal e webservice | login e senha no Supabase Auth; TOTP opcional (`src/lib/auth/mfa.ts`) | A |
| 12–15, 18 | Obrig. | 2012/2014 | quando houver certificado digital | sem certificado hoje; entram com assinatura ou conector (P6.5) | n/a hoje |
| 30, 31 | Recom. | 2018 | mensagem prestador↔operadora | sem assinatura XAdES; XSD a deixa opcional | recom. |
| 34 | Obrig. | 2018/2018 | sessão cliente-servidor | HTTPS; tokens só em cookie HttpOnly e Secure com geração por sessão (`supabase-session-cookie.ts`); refresh com rotação; epoch revoga na saída e na troca de senha (`session-epoch.ts`) | A |
| 35, 64, 71, 46 | Obrig./Recom. | 2018–2023 | transporte | TLS da Vercel e do Supabase; banco com `ssl: 'require'` (`src/lib/db/index.ts:77`). Versão mínima de TLS e cifras do provedor não conferidas | A? |
| **36** | Obrig. | 2018/2018 | todas as telas e impressões | **não exibe nome do fornecedor nem versão/build** nas telas e PDFs | **L** |
| **41** | Obrig. | 2018/2018 | identidade do usuário | usuário identificado por e-mail; **sem documento pessoal único (CPF) do usuário**; CRM opcional; exclusão: perfil tem `deleted_at` e o último titular é protegido, mas não há regra geral de "não excluir quem operou" | **L** |
| **42** | Obrig. | 2018/2018 | pós-login | **não mostra último acesso nem tentativas falhas** (dados existem em `login_attempts`) | **L** |
| **43** | Obrig. | 2018/2018 | tela de login | senha mascarada e campo limpo após erro (`clear-password-field.ts`); **`autoComplete="current-password"` permite o gerenciador de senhas**, contra o texto do requisito | **P** |
| 44, 45 | Obrig. | 2018/2018 | controle de acesso | RLS FORCE por clínica + permissões por action (`tenant-context.ts`, `permissions.ts`); acesso só pelos canais do app | A |
| 49, 53 | Obrig. | 2018; 2021/2023 | validação | Zod em toda Server Action, no servidor | A |
| 50 | Obrig. | 2018/2018 | gestão de usuários e papéis | convites, papéis, overrides e desativação (`identity`) | A |
| 51 | Obrig. | 2018/2018 | erro de login | mensagem única "Email ou senha inválidos." (`login/actions.ts`) | A |
| 54, 55 | Recom. | 2018 | arquitetura | camadas; banco segregado; acesso por pools com papéis distintos | A |
| **56** | Obrig. | 2021/2023 | componentes de interoperabilidade | módulo novo: **decisão D20** (N.5): XML e PDF de guia ficam no banco (cifrados), não em Storage | decisão do módulo |
| 57, 58 | Obrig. | 2021/2023 | trilha de auditoria | `audit_events` append-only por RLS, na mesma transação (`src/lib/audit`); leitura de prontuário auditada (`prontuario-access.ts`). **O dono do banco ainda pode apagar, e as partições saem por DETACH manual** | **P** |
| 59 | Recom. | 2018 | visualização da auditoria | consultas recentes (`src/lib/audit/recent.ts`); sem tela completa | P |
| 60 | Recom. | 2018 | reautenticação em operação crítica | `requireFreshPermission` e AAL2 do super admin; sem reautenticação de senha por operação | P |
| 62, 79 | Obrig. | 2021/2023 | confidencialidade | CPF, CNPJ e prontuário cifrados por clínica; arquivos privados | A |
| 63, 65 | Recom. | 2021 | captcha | Turnstile próprio no login e na recuperação (`captcha.ts`) | A |
| **67** | Obrig. | 2021/2023 | senha | 8+, maiúscula, minúscula e dígito (`signup-password.ts`, usado no cadastro, reset e convite); **não exige símbolo**; Supabase com mínimo de 6 e HIBP | **P** |
| **69** | Obrig. | 2021/2023 | tentativas inválidas | 5 por e-mail e 10 por IP em 15 min (Upstash, `rate-limit.ts`), bloqueio ≥ 5 min. **Na queda do Upstash, falha aberta com contador local por instância** (F-08) | **P** |
| 72 | Obrig. | 2021/2023 | interrupção da troca eletrônica | sem SLA formal de 48 h para a troca TISS | L (operacional) |
| 73, 80 | Obrig. | 2021/2023 | **operadoras** | Qoro atende prestadores | n/a |
| 74 | Obrig. | 2021/2023 | prestadores | responsabilidade da clínica, com os controles do Qoro | compartilhado |
| **77** | Obrig. | 2021/2023 | armazenamento de senha | senhas no Supabase Auth com **bcrypt**; o texto pede "algoritmo criptográfico no mínimo igual a 256 bits". Sementes TOTP no Supabase | **?** (interpretação) |
| 78 | Obrig. | 2021/2023 | app ↔ banco | TLS e papéis por pool | A |
| **81** | Obrig. | **2025-12-01 / 2026-06-30** | senha | **sem expiração de senha** (o Supabase não oferece) | **L** |
| **82** | Obrig. | **2025-12-01 / 2026-06-30** | troca de senha | **sem histórico**: só impede repetir a atual se o provedor recusar | **L** |
| **83** | Obrig. | **2025-12-01 / 2026-06-30** | sessão | **sem bloqueio por inatividade**: o access token dura 15 min e o refresh renova enquanto houver requisição; o polling do Consultório (20 s) mantém a sessão viva sem ação do usuário | **L** |
| **84** | Obrig. | **2025-12-01 / 2026-06-30** | log de acesso | `login_attempts` (sucesso e falha, `email_hash`, IP) **apagado aos 90 dias** (`retention-policy.ts:43`); o requisito pede ≥ 180 | **L** |
| **85** | Obrig. | **2025-12-01 / 2026-06-30** | dados TISS | auditoria de mutação existe; **leitura de dado TISS sem trilha e sem "finalidade declarada"**; retenção da `audit_events` (90 d quente / 1 a morno, DETACH manual) não garante 180 d imutáveis | **L** (do módulo) |
| 86, 87 | Recom. | 2025-12-01 | segundo fator por e-mail/SMS | TOTP opcional; obrigatório só para super admin (`mfa-policy.ts`) | recom. |

### N.3 Requisitos de maior impacto (os 11 campos pedidos)

**R83 — bloqueio por inatividade (obrigatório; vigente desde 01/12/2025, implantação até 30/06/2026)**

1. Identificador: 83 (substitui o 76, que dava 30 min).
2. Texto e interpretação: "a sessão de usuário deve ser automaticamente bloqueada ou encerrada forçadamente pelo aplicativo após um período de inatividade [...] não [...] superior a 10 (dez) minutos"; a tela deixa de mostrar dados; desbloqueio só com nova autenticação; usuário nenhum desativa o controle. Bloquear não é esconder: a **credencial também** deixa de servir até reautenticar.
3. Condição: obrigatório.
4. Vigência e prazo: 01/12/2025 a 30/06/2026 (prazo vencido).
5. Aplica-se a: sessões de usuários do sistema que trata dados TISS.
6. Qoro hoje: access token de 15 min e refresh com rotação; renovação no servidor (`/auth/session-refresh`); nenhum controle de inatividade no cliente ou no servidor; requisições de fundo (polling de 20 s do Consultório) mantêm a sessão.
7. Lacuna: total.
8. Solução recomendada: **bloqueio no servidor** por geração de sessão. Uma tabela `auth_session_activity` (geração do cookie, usuário, clínica, `last_activity_at`, `locked_at`), atualizada só por **interação do usuário**: requisições com o cabeçalho `x-qoro-activity`, emitido pelo cliente quando há tecla, clique ou rolagem. Polling e prefetch não contam. Na porta única de autorização (`tenant-context.ts`, que já confere o epoch a cada requisição), sessão com `now - last_activity_at > 10 min` passa a `locked`: actions e rotas respondem `SESSION_LOCKED` e páginas mostram a tela de bloqueio. Desbloqueio = senha, mais TOTP se cadastrado, gerando uma nova geração de sessão. No cliente: temporizador sincronizado entre abas (`BroadcastChannel`), aviso aos 9 min, sobreposição que remove o conteúdo sensível do DOM aos 10 min, e salvamento do rascunho (prontuário já tem estado `rascunho` no banco) antes de bloquear.
9. Impacto: usuários das clínicas com o controle ligado reautenticam após 10 min sem interação. Recepção e consultório são os mais afetados. Formulário longo: o rascunho no servidor evita perda. Upload em andamento conta como atividade.
10. Testes: unitários do relógio e da regra; integração da porta de autorização (sessão bloqueada recusa action e rota mesmo com token válido); e2e com relógio controlado (múltiplas abas, polling não renova, rascunho preservado, desbloqueio restaura o contexto); acessibilidade do aviso (anúncio por `aria-live` e tempo para estender).
11. Evidências: relatório dos testes, captura da tela bloqueada, registro do bloqueio e do desbloqueio na auditoria.

**R81 — troca de senha em até 90 dias (obrigatório; 01/12/2025 / 30/06/2026)**

1–4. Id 81 (substitui o 68, que dava 180 dias). "Definir o período máximo de troca de senha como controle do sistema. Este período não deve ser superior a 90 (noventa dias). O sistema deve permitir que o usuário troque sua senha a qualquer momento." Obrigatório.
5. Usuários que autenticam por senha.
6. Qoro hoje: troca a qualquer momento (reset e convite); **sem prazo**. O Supabase Auth não tem expiração de senha.
7. Lacuna: prazo máximo.
8. Solução: tabela `auth_password_events (user_id, changed_at, source)` gravada por **todo** caminho de troca (reset, convite, troca logada, cadastro). Na autorização, se a última troca tiver mais de 90 dias, só a tela de troca fica disponível. **Transição:** para as contas atuais, o relógio começa na data de ativação do controle, com 90 dias de carência e aviso desde o 75º.
9. Impacto: uma troca a cada 90 dias por usuário das clínicas cobertas.
10. Testes: cada caminho de troca grava o evento; conta vencida só acessa a troca; carência da transição.
11. Evidência: testes e registros de evento.

**R82 — sem repetir as 10 últimas senhas (obrigatório; 01/12/2025 / 30/06/2026)**

1–4. Id 82 (substitui o 75, que dava 3). Obrigatório.
5. Todo processo de troca de senha.
6. Qoro hoje: sem histórico.
7. Lacuna: total.
8. Solução segura:
   - histórico **só de derivações lentas e irreversíveis**: `scrypt` com sal aleatório por registro e um *pepper* em variável de ambiente, calculado no servidor no instante da troca, quando a senha nova passa pelo backend;
   - tabela acessível só ao `service_role`, sem leitura pelo runtime nem pelo usuário; guarda as 10 últimas e descarta as anteriores;
   - na troca, a senha nova é comparada com cada derivação (custo controlado);
   - nunca se guarda senha em claro, hash reversível ou o bcrypt do provedor.

   **Transição:** a senha atual de quem já existe é desconhecida, então o histórico começa na primeira troca depois da ativação. A recuperação de acesso continua igual.
9. Impacto: o usuário não pode voltar a uma das 10 últimas senhas.
10. Testes: rejeita a 1ª e a 10ª, aceita a 11ª; derivação não reversível; tabela sem SELECT para o runtime.
11. Evidência: testes, inventário de privilégio e revisão de segurança.

**R84 — log de acesso por 180 dias (obrigatório; 01/12/2025 / 30/06/2026)**

1–4. Id 84 (substitui o 70, que dava 90 dias). "Registrar log de acessos e de tentativas de acesso [...] no mínimo, 180 (cento e oitenta) dias." Obrigatório.
5. Acessos ao sistema.
6. Qoro hoje: `login_attempts` registra sucesso e falha com `email_hash` e IP; retenção de 90 dias em `src/lib/db/retention-policy.ts:43`.
7. Lacuna: retenção.
8. Solução: elevar `LOGIN_ATTEMPTS_DAYS` para 180. É mudança global da política de retenção, então afeta a LGPD: o registro já guarda só o HMAC do e-mail.
9. Impacto: mais 90 dias de linhas pequenas; nenhuma mudança para o usuário.
10. Testes: o teste da política de retenção com o novo valor.
11. Evidência: teste e consulta da linha mais antiga depois de 180 dias.

**R85 — auditoria completa com finalidade, 180 dias imutáveis (obrigatório; 01/12/2025 / 30/06/2026)**

1–4. Id 85 (substitui o 66). O log precisa conter identificação do usuário ou sistema, data e hora, dados acessados, tipo de operação (consulta, inserção, alteração, exclusão) e **finalidade declarada**. Fica disponível à ANS e ao titular por ≥ 180 dias, sem alteração nem remoção nesse período. Obrigatório.
5. "Soluções que operam com dados do padrão TISS": **o módulo de convênios**.
6. Qoro hoje: `audit_events` (mutação, append-only por RLS); leitura auditada só no prontuário; sem finalidade; retenção quente de 90 dias e DETACH manual.
7. Lacunas: leitura de dado TISS, finalidade e imutabilidade de 180 dias.
8. Solução em duas partes:
   - **no módulo, sem mudança global, a fazer junto com P1.5+:** toda leitura de carteirinha decifrada, guia e lote passa por um leitor auditado, como o `prontuario-access.ts`, com `purpose` de um catálogo fechado (`atendimento`, `autorizacao`, `faturamento`, `conferencia`, `recurso`, `atendimento_ao_titular`). Grava só metadado, nunca o conteúdo;
   - **na infraestrutura de auditoria, que é global (S5):** impedir UPDATE e DELETE por qualquer papel enquanto o registro tiver menos de 180 dias, e proibir DETACH de partição antes disso, mais exportação por titular e para a ANS.
9. Impacto: o módulo tem custo de uma linha por leitura sensível; a parte global muda o runbook de retenção.
10. Testes: cada leitor grava o evento com finalidade; leitura sem finalidade falha fechada; DELETE antes de 180 d recusado.
11. Evidência: testes, consulta de exemplo e runbook atualizado.

**R67 — composição da senha (obrigatório; 2021/2023)**: o Qoro exige maiúscula, minúscula e dígito, **falta o símbolo**. Solução: acrescentar a regra em `signup-password.ts`, a única fonte, já usada no cadastro, no reset e no convite. Impacto: só na próxima troca; senhas atuais seguem válidas até a troca de 90 dias (R81). Testes: a regra nova nos três caminhos. **Global (S3).**

**R41 — identidade vinculada a documento único (obrigatório; 2018)**:
- **Situação:** o Qoro não coleta documento pessoal do usuário.
- **Solução:** CPF do usuário, cifrado com hash único por clínica, nas clínicas cobertas; inativar em vez de excluir quem operou (o perfil já tem `deleted_at` e `ativo`). Os fluxos de exclusão LGPD da conta precisam ser compatíveis.
- **Impacto:** cadastro de usuário e convite. **Global (S6).**

**R36 — identificação do software (obrigatório; 2018)**:
- **Solução:** rodapé fixo com "Qoro · <fornecedor> · versão <commit/release>" no shell e nos PDFs.
- **Impacto:** visual, e a branch de UI (`ui/refactor-qoro-20261108`) mexe no shell. **Coordenar com a UI (S7).**

**R42 — último acesso e tentativas falhas (obrigatório; 2018)**:
- **Solução:** aviso pós-login a partir de `login_attempts`; o hash do e-mail já existe.
- **Impacto:** baixo. **Global (S8).**

**R43 — tela de login sem memorização (obrigatório; 2018)**:
- **Conflito:** o texto pede impedir "lembrança automática de senhas associadas a um login", o que hoje significa bloquear gerenciadores de senha. As recomendações atuais de segurança (NIST SP 800-63B) favorecem gerenciadores.
- **Opções:** `autocomplete="off"` só nas clínicas cobertas, ou registrar a interpretação. **Decisão (S8).**

**R69 — bloqueio após 5 tentativas (obrigatório)**:
- **Situação:** atende no caminho normal. Durante uma queda do Upstash o limite vira local por instância.
- **Opção:** falhar fechado para clínicas cobertas, com o custo de indisponibilidade de login durante a queda. **Decisão (S8).**

**R77 — armazenamento da senha**:
- **Situação:** o Supabase usa bcrypt, e não dá para trocar o algoritmo do provedor.
- **Leitura:** "algoritmo criptográfico no mínimo igual a 256 bits" não é um parâmetro de bcrypt.
- **Encaminhamento:** registrar a interpretação, ou perguntar à ANS pelo canal oficial (S9).

### N.4 Arquitetura proposta: "perfil de segurança TISS" por clínica

**Princípio:** os controles novos valem para as **clínicas com o convênio ligado** (`hi_clinic_settings.enabled`), para todos os usuários dessas clínicas, e não para a base inteira do SaaS. Motivos:
- só essas clínicas tratam dado TISS no Qoro;
- o login é compartilhado, então os usuários dessas clínicas acessam dado TISS;
- clínicas que não faturam convênio não sofrem fricção nova.

O fundador pode decidir estender a todos (S1).

| Componente | Arquivos e serviços | Mudança |
| --- | --- | --- |
| Política de segurança | novo `src/lib/auth/security-profile.ts` | perfil por clínica (`standard` ou `tiss`), lido do banco e conferido a cada requisição |
| Porta de autorização | `src/lib/auth/tenant-context.ts` (já confere o epoch a cada requisição) | bloqueio por inatividade, senha vencida e sessão bloqueada |
| Sessão | `supabase-session-cookie.ts`, `/auth/session-refresh`, `src/middleware.ts` | geração da sessão como chave de atividade; refresh recusado se bloqueada |
| Cliente | shell do app (com a branch de UI), hook de atividade e sobreposição de bloqueio | aviso, bloqueio e desbloqueio; `x-qoro-activity`; polling marcado como fundo |
| Senha | `signup-password.ts`, `reset-password/actions.ts`, `convite/actions.ts`, troca logada | símbolo; eventos de troca; histórico com `scrypt` |
| Banco | migrations novas: `auth_session_activity`, `auth_password_events`, `auth_password_history` | aditivas, com RLS; histórico só para `service_role` |
| Retenção e auditoria | `src/lib/db/retention-policy.ts`, `src/lib/audit/*`, runbook de retenção | 180 dias; imutabilidade; exportação |
| Login | `login/page.tsx`, `login/actions.ts` | aviso de último acesso; `autocomplete` conforme S8 |

- **Compatibilidade e transição:**
  - flag desligada = comportamento atual, byte a byte;
  - ligar para uma clínica dá 90 dias de carência na senha e aviso prévio;
  - nada some para os usuários atuais;
  - a recuperação de acesso continua igual.
- **Riscos:** fricção na recepção (R21); perda de dado em formulário (mitigada por rascunho no servidor); falso bloqueio por relógio do cliente (o servidor é a autoridade); conflito visual com a branch de UI (R7).
- **Rollback:**
  - desligar o perfil `tiss` da clínica: volta ao comportamento atual na próxima requisição;
  - as tabelas novas ficam e não são lidas;
  - a regra de símbolo é a única irreversível por usuário, e só vale na próxima troca.
- **Testes:** os de N.3, mais a regressão completa da autenticação (`security:browser-session`, `security:unit`, `tenant-isolation`) com a flag desligada e ligada.

### N.5 O que o módulo faz agora, sem mexer na autenticação global

- **D20:** ~~arquivos dentro do banco~~. **Revisada em N.7** (requisito 79): a recomendação é a opção B, com bytes cifrados em bucket privado e metadados no banco, aguardando aprovação (S10).
- **R85, parte do módulo:** leitores auditados com finalidade para carteirinha, guia e lote, a partir da P1.5 (carteirinhas).
- **R53:** validação no servidor (já é o padrão).

### N.6 Decisões que exigem aprovação do fundador

| ID | Decisão | Recomendação do agente |
| --- | --- | --- |
| S1 | alcance: só clínicas com convênio ligado, ou toda a base | só clínicas com convênio (N.4) |
| S2 | bloqueio por inatividade de 10 min no servidor + cliente (R83) | aprovar o desenho de N.3 |
| S3 | símbolo obrigatório na senha (R67), global ou só no perfil `tiss` | só no perfil `tiss` |
| S4 | expiração de 90 dias e histórico de 10 senhas com `scrypt` (R81, R82) | aprovar, com 90 dias de carência |
| S5 | auditoria imutável por 180 dias e retenção de `login_attempts` de 90 → 180 dias (R84, R85) | aprovar; é global e afeta o runbook de retenção |
| S6 | CPF do usuário e regra de inativar em vez de excluir (R41) | aprovar só no perfil `tiss` |
| S7 | rodapé com fornecedor e versão (R36) | aprovar, coordenando com a branch de UI |
| S8 | tela de login sem memorização (R43), aviso de último acesso (R42) e limite de tentativas fechado na queda do Upstash (R69) | aprovar R42; decidir R43 e R69 |
| S9 | consulta formal à ANS ou assessoria sobre o alcance (N.1) e sobre o R77 | recomendada antes de publicar |

Até a decisão, **nenhuma** dessas mudanças entra no código. Bloqueio B10.


### N.7 Revisão da D20: onde ficam os bytes de XML, PDF e comprovantes (11/11)

**Texto oficial** (`data/tiss/seguranca/202511/requisitos.json`):

- **56 (obrigatório):** "Componentes que manipulam dados identificados do sistema para fins de interoperabilidade, visualização, assinatura e outros, não devem manter tais dados fora do SGBD após o término da operação."
- **79 (obrigatório):** "Dados pessoais e pessoais sensíveis estruturados devem ser armazenados por Sistema(s) de Gerenciamento de Banco de Dados (SGBD) e dados pessoais e pessoais sensíveis não estruturados e não armazenados em SGBD devem atender à requisitos de confidencialidade."
- **62 (obrigatório):** "As bases de dados, mídias ou arquivos que contém dados pessoais e/ou dados pessoais sensíveis devem ser protegidas para garantir a confidencialidade (por exemplo: criptografia, somente acessos autorizados, etc.)"

**Leitura:**

- O 79 **prevê expressamente** dado não estruturado fora do SGBD, desde que confidencial, e o 62 fala em "arquivos" protegidos por criptografia e acesso autorizado.
- O 56 trata de **componentes** (interoperabilidade, visualização, assinatura) que não devem **manter** dado identificado fora do SGBD **depois da operação**: cópias temporárias, arquivos em disco local, caches.
- A D20 original ("todos os bytes no banco") tinha lido o 56 sem o 79. **Ela é substituída pela recomendação abaixo, que aguarda aprovação.**

**Fato do Qoro:** os PDFs clínicos, mais sensíveis que um XML de guia, já ficam no bucket privado `clinical-pdfs`. Upload e download só pelo servidor com `service_role`, e o navegador recebe o arquivo por rota do próprio app que revalida sessão, permissão e clínica (`src/lib/storage/clinical.ts`).

| Critério | A: bytes no Postgres | B: metadados no Postgres, bytes cifrados em bucket privado |
| --- | --- | --- |
| Conformidade | atende 56/79/62 | atende 79/62; atende 56 se a geração não deixar cópia temporária (gerar em memória) e o bucket só guardar **ciphertext** |
| Segurança | RLS no banco; bytes no backup do banco | bytes cifrados por clínica antes do upload (chave fora do Storage); acesso só pelo servidor; nenhuma URL pública |
| Crescimento e custo | o banco cresce com lotes de até 3 MB e PDFs; o plano de banco custa mais por GB | Storage mais barato por GB; o banco só guarda metadados |
| Backup e recuperação | pg_dump maior e mais lento (afeta `db-backup.yml` e o RPO de todo o Qoro) | backup do banco leve; o Storage precisa de cópia própria (runbook) |
| Performance | linhas grandes, TOAST, mais I/O em consultas vizinhas | streaming pelo servidor; banco leve |
| Limites | linhas de vários MB e memória do pooler | limite por objeto do Storage, sobra para PDFs de 10 MB |
| RLS e permissões | RLS direta | RLS nos metadados; o bucket sem acesso de `authenticated` |
| Integridade | hash na mesma linha | SHA-256 do claro e do cifrado nos metadados; conferido no download |
| Retenção e exclusão (LGPD) | DELETE na linha | apagar o objeto e a linha; job de conferência de órfãos |
| Auditoria | igual | igual (leitura pelo servidor, auditada) |

**Recomendação: opção B, com quatro salvaguardas.**

1. Cifrar os bytes por clínica antes do upload (AES-256-GCM, como o `encryptForTenant`).
2. Gerar em memória, sem arquivo temporário (56).
3. Guardar o SHA-256 do claro e do cifrado, conferindo nos dois sentidos.
4. Bucket privado novo, sem `upsert` (imutável), com exclusão ligada à linha.

A 0146 já segue B: os comprovantes guardam só `storage_ref` e SHA-256. **Aprovação pedida (S10)**, e a dúvida sobre o alcance do 56 entra na consulta S9.

### N.8 Decisões S1–S9: estado em 11/11 (direção do fundador e o que foi feito)

| ID | Direção do fundador | Investigado ou feito | Ainda exige aprovação |
| --- | --- | --- | --- |
| S1 | aprovada: perfil TISS para clínicas com convênio, se a separação for segura | **Investigado:** cada usuário tem **uma** clínica (`profiles.clinic_id`; nulo só para super admin), não há troca de clínica para usuário comum, e mudar a clínica do perfil invalida a sessão (`claims_version`). Toda requisição passa pela leitura autoritativa do perfil e pelo epoch (`tenant-context.ts`), então a política avaliada ali vale para token já emitido. Pontos que pedem regra própria: **super admin**, que deve ficar sempre no perfil mais estrito; **workers e crons**, que não têm sessão, então a auditoria registra a identidade do sistema; e **módulos compartilhados** que venham a ler dado TISS, que só podem fazê-lo pela API do módulo com finalidade | a ativação do perfil e a regra do super admin |
| S2 | direção aprovada; sem mudança global ainda | decisão de servidor preparada (`security-profile/tiss-policies.ts`: só interação renova; polling marcado como fundo; bloqueio definitivo até reautenticar); desenho em N.3; testes E2E planejados em N.9 | o desenho de N.3 e N.9 antes de ligar |
| S3 | aprovada, condicionada ao Supabase | a configuração do Supabase de exigir símbolo é **do projeto inteiro** e só vale na próxima troca. Como todas as trocas passam pelo servidor do Qoro (sem SDK no navegador), a regra do perfil TISS entra no servidor. Política preparada e testada | a ligação aos fluxos (cadastro, convite, reset, recuperação, troca logada) |
| S4 | preparação aprovada | o Supabase **não** tem expiração nem histórico nativos (documentação de senha e do hook de verificação); verificador `scrypt` com sal e pepper e decisão de prazo com transição de 90 dias preparados | tabela de histórico (só `service_role`), eventos de troca e a ligação |
| S5 | aprovada no módulo; preparar o compartilhado | **feito no módulo:** leitura de carteirinha com finalidade, permissão e auditoria fail-closed (`membership-access.ts`) | o compartilhado (N.9) |
| S6 | só levantamento | requisito 41: "vinculada minimamente a um documento de identificação pessoal unívoco", com unicidade na inclusão e proibição de excluir quem operou. Hoje: e-mail único, sem documento pessoal. Alternativas a confirmar na S9: CPF para todos, ou registro do conselho + UF para profissionais de saúde e CPF para os demais | a estratégia; CPF **não** obrigatório até lá |
| S7 | aprovada para implementar | **não feito neste ciclo:** o rodapé vive no shell, que a branch de UI está reescrevendo. Plano: `build-info` a partir de `VERCEL_GIT_COMMIT_SHA` e da versão do pacote, no shell e nos PDFs, depois da UI | — |
| S8 | preparação e correções de baixo risco | **proposta de fail-safe do Upstash:** na queda, contar as falhas por `email_hash` nos últimos 15 min em `login_attempts` (Postgres, índice existente), mantendo o teto de 5. Se os dois falharem, bloquear o login com mensagem e métrica (`auth.ratelimit.fallback`), sem bloquear a recuperação, que tem limite próprio. Último acesso: aviso pós-login a partir de `login_attempts`. Gerenciador de senha: manter, com a interpretação registrada (S9) | a solução antes de mexer no login |
| S9 | investigação aprovada | **matriz completa dos 53 vigentes** em `data/tiss/seguranca/202511/matriz-qoro.json`, com teste de cobertura. Obrigatórios: 16 atendem, 6 parciais, 7 lacunas, 4 de interpretação, 9 não aplicáveis. Recomendados: 5 atendem, 2 parciais, 3 pendentes, 1 não aplicável | a consulta formal (perguntas abaixo) |

**Perguntas para a ANS ou assessoria (S9):**

1. No SaaS multi-clínica, o componente vale para toda a plataforma ou só para as clínicas que trocam dados TISS por ela?
2. O requisito 56 impede guardar XML e PDF cifrados em armazenamento de objetos privado, à luz do 79?
3. O 41 aceita o registro do conselho como documento unívoco do profissional?
4. O 43 obriga a bloquear gerenciadores de senha?
5. bcrypt atende ao "no mínimo 256 bits" do 77?

### N.8.1 Decisões S1–S10 do fundador (11/11, segunda rodada) e estado

| ID | Decisão do fundador | Estado depois deste ciclo |
| --- | --- | --- |
| S1 | perfil TISS por clínica aprovado como direção, condicionado ao alcance regulatório; super admin no perfil mais restrito; workers com identidade técnica e finalidade; nenhuma API contorna a regra; **desenvolver e testar em ambiente isolado, sem habilitar para usuários reais** | leituras de guia e lote com identidade técnica dos workers (`readGuidesAsSystem`: serviço listado por operação, sempre dentro do tenant) e super admin registrado também na trilha de impersonação; ativação do perfil não feita |
| S2 | bloqueio de 10 min aprovado como direção: efetivo no servidor, sem renovação por polling, cron ou fundo; proteção de prontuário em edição, rascunho e recuperação; **não habilitar antes dos E2E e da revisão de impacto** | decisão de servidor preparada e testada (`tiss-policies.ts`); E2E planejados (N.9); não ligado |
| S3 | política de complexidade por perfil aprovada, com testes de cadastro, recuperação, alteração e redefinição; sem enfraquecer o Supabase; sem mudar a configuração global se houver solução por perfil | política preparada; a ligação aos fluxos vem com o perfil (S1); não ligada |
| S4 | expiração em até 90 dias, histórico das 10 últimas, transição controlada, verificadores seguros e revogação de sessões: implementar e testar; **a carência de 90 dias é decisão operacional sujeita à conformidade**; não habilitar | verificador scrypt e decisão de prazo preparados; tabela de histórico e revogação a fazer em ambiente isolado; não ligado |
| S5 | aprofundar a arquitetura e implementar os componentes do módulo; distinguir usuário comum de administrador privilegiado do banco; avaliar armazenamento imutável, ancoragem externa de hashes, backups e verificação periódica; preparar a retenção de acesso sem mexer na de outros dados | **feito no módulo:** carteirinha (ciclo anterior); conteúdo de guia e lote com operação, finalidade, identidade, resultado do controle e conferência de integridade (`guide-access.ts`); histórico da guia gravado só pelo banco (o runtime só lê). **Limite declarado:** os bloqueios valem para o runtime e para o dono via gatilho, mas um superusuário pode desligar gatilhos; prova contra o administrador privilegiado exige mecanismo externo (ancoragem de hash fora do banco, backup imutável), ainda em avaliação (N.9) |
| S6 | CPF obrigatório **não** autorizado; continuar a investigação | sem mudança; CPF segue opcional |
| S7 | aprovado; implementar quando houver integração segura com a nova UI, isolando a mudança | não feito (o shell está em reescrita na branch de UI) |
| S8 | preparar e testar último acesso, controle de tentativas, registro de falhas, proteção contra queda do Upstash e bloqueio; avaliar o fallback no Postgres (disponibilidade, concorrência, isolamento, abuso), **sem trocar o Upstash por consultas excessivas**; não mudar o login da base sem revisão | proposta mantida (N.8); avaliação de carga do fallback a fazer antes de qualquer código no login |
| S9 | manter as 5 perguntas; não declarar conformidade integral | mantidas; matriz sem conformidade integral (teste) |
| S10 | D20 revisada aprovada em direção, com os 11 requisitos da seção 4 do pedido | D20 aprovada (L.1); 0146 e 0147 seguem o modelo (referência opaca, SHA-256, versão TISS, append-only, cadeia de versões) |

Nota (01/12/2026): na linha da S6, "CPF segue opcional" trata do CPF de **usuário**. O CPF do **paciente** é
obrigatório no cadastro desde antes do TISS (ADR-050; `CreatePatientSchema`).

### N.9 Auditoria compartilhada (S5) e testes E2E do bloqueio (S2): propostas

**Auditoria imutável por 180 dias** (impacto global, aguarda aprovação):

1. Gatilho em `audit_events` que recusa UPDATE e DELETE para **qualquer** papel, inclusive o dono. A exclusão vale só para a função de retenção, com 180 dias ou mais.
2. O script de partições recusa `DETACH` de partição mais nova que 180 dias.
3. Encadeamento de hash por clínica: cada evento guarda o SHA-256 do anterior, e um job confere a cadeia e alerta.
4. `login_attempts` passa de 90 para 180 dias.
5. Exportação por titular e para a ANS, com o próprio acesso auditado.

Um registro append-only sozinho **não** prova imutabilidade; os itens 1–3 são o que torna a adulteração detectável e bloqueada.

**E2E do bloqueio por inatividade** (Playwright, relógio controlado):

- recepção com polling do Consultório ativa e sem interação: bloqueia aos 10 min;
- digitação contínua no prontuário: não bloqueia;
- duas abas: a interação em uma renova a outra;
- aviso aos 9 min, anunciado para leitor de tela;
- bloqueio remove o conteúdo do DOM;
- action chamada com token válido depois do bloqueio responde `SESSION_LOCKED`;
- rascunho do prontuário salvo antes do bloqueio e restaurado após reautenticar;
- falha de rede durante o aviso: o bloqueio acontece localmente e o servidor confirma na reconexão;
- usuário de clínica sem convênio: comportamento atual.

---

## M. Registro de execução

> Append-only. Mais recente no fim.

### 10/11/2026 — F0 (rev.1): auditoria, verificação regulatória e plano

- **Tarefas:** T0.1, T0.2, T0.3 (agora P0.1–P0.3), concluídas.
- **Worktree:** `git worktree add -b feat/convenios-tiss-20261110 C:/dev/Qoro_convenios_tiss_20261110 origin/main` (HEAD `5620a098`).
- **Numeração:** máximo por branch: billing 0142, UI 0136, main 0135.
- **Worktree `ClinicaOS_V2_ai_convenios`:** em `93da840f`, ancestral da main e sem trabalho.
- **Fontes da ANS:** baixadas e conferidas, com SHA em B.10.
  - XSD 4.03.00: tipos da Consulta, lote e mensagem lidos.
  - Organizacional 202609: itens 28, 62.1, 271 e p. 49.
  - Planilha 202511: aba `loteGuias`.
  - Modelo impresso: p. 469–473.
  - TUSS 202609: tabelas 22, 24, 26, 36, 52, 59, 76 e 87.
- **`npm view xmllint-wasm`:** 5.3.0, MIT, 05/08/2026. Nada instalado.
- **Commit:** `62b53f4e` (rev.1).

### 10/11/2026 — P0.4/P0.5 (rev.2): replanejamento para produção

- **Diretriz do fundador:** "não é MVP". Aprova D1, D2, D3 (com teste rigoroso da constraint), D4, D8 e as diretrizes de coparticipação, glosa e repasse. Autoriza avaliar o `xmllint-wasm`.
- **Reconferência (P0.5):** `git fetch`; máximo remoto **0142** (`origin/feat/billing-abacatepay-20261107`); UI 0136; main 0135. `gh pr view 53` → OPEN, head `4e120afe`.
- **Verificações novas no XSD 4.03.00:**
  - `ctm_sp-sadtGuia`, `ct_procedimentoExecutadoSadt`, `ct_outrasDespesas`, `ct_autorizacaoSADT`, `ctm_sp-sadtAtendimento`, `ct_guiaValorTotal`, `ctm_sp-sadtSolicitacaoGuia`, `ctm_recursoGlosa`, `ct_demonstrativoRetorno`;
  - escolhas de `prestadorOperadora` e `operadoraPrestador`;
  - domínios `dm_caraterAtendimento` (2), `dm_tipoAtendimento` (9), `dm_objetoRecurso` (2), `dm_tipoGlosa` (769) e `dm_etapasAutorizacao` (2).
- **Repasse investigado:** `financial/internal/professional-payout.ts` (B.9.3). GROSS calcula na conclusão; NET espera o recebível do atendimento `pago`. Daí D16.
- **Outbox:** `PoisonPillError` → `failed`; janitor e circuit em `src/lib/outbox`.
- **Validadores externos:** páginas lidas e resumidas em B.11. Nenhuma validação executada ainda.
- **Documento reescrito** (esta revisão): 109 tarefas e mapa D.0.
- **Próxima ação:** P0.6.

### 10/11/2026 — P0.6 a P0.9: ADR, schemas, avaliação do validador e terminologia

- **P0.4 concluída:** plano rev.2 no commit `54e10039`.
- **Ambiente:** junction `node_modules` → `C:\dev\ClinicaOS_V2_pricing_depcheck_20261027\node_modules`, com versões conferidas contra o `package.json` da branch (a única divergência apontada era o prefixo `v` em `@upstash/ratelimit`). O `node_modules` do checkout principal está desatualizado (zod 3.25.76, next 15.5.24); o harness E.1 foi corrigido.
- **P0.6:** ADR-072 e índice, commit `f03e449b`.
- **P0.7:** 7 XSDs 4.03.00 copiados do pacote oficial com `MANIFEST.json`, commit `dfb9a054`.
  - O repositório usa `core.autocrlf=input`; sem o `.gitattributes` local, os CRLF virariam LF e os SHA quebrariam.
  - `npx vitest run src/contexts/health-insurance/tiss/schemas/manifest.test.ts` → 6/6.
  - Mutação (CRLF→LF em `tissV4_03_00.xsd`) → falha `expected '5f05f8e9…' to be 'd4c421c7…'`; arquivo restaurado → 6/6.
  - SHA no índice do Git igual ao manifesto nos 7 arquivos.
- **P0.8 (avaliação local do `xmllint-wasm` 5.3.0, Node v22.23.4, fora do repositório):**
  - **Válidos:**

    | Caso | Tempo | Tamanho |
    | --- | --- | --- |
    | 1 guia, primeira chamada | 197 ms | — |
    | 1 guia, chamadas seguintes | 119 ms | — |
    | 100 guias | 155 ms | 120 KB |
    | acentos em ISO-8859-1 | — | — |

  - **Recusados com mensagem e linha:**
    - 101 guias (`not expected`, linha 807);
    - 1.000 guias (1,2 MB, 164 ms);
    - registro ANS com 5 dígitos (pattern);
    - carteira com 21 caracteres (maxLength);
    - CBO `000000` (enumeration);
    - valor com 3 casas (fractionDigits);
    - namespace errado;
    - versão `9.99.99`;
    - XML truncado;
    - bytes latin1 declarados UTF-8.
  - **Limitação:** UTF-8 declarado como ISO-8859-1 **passa** (mojibake) → checagem própria (P9.2).
  - **Achado:** o caso "CBO `999999` inválido" estava errado. O código existe na tabela 24 ("solicitante desconhecido") e virou regra interna.
  - **Memória e ritmo:** RSS 40–67 MB; 20 validações seguidas de 100 guias em 5,8 s (cerca de 290 ms cada, com um worker novo por chamada).
  - **Runtime:** o pacote cria `worker_threads` e lê o `.wasm` de `__dirname`; no Next exige `serverExternalPackages`, e a confirmação na Vercel fica em P9.2.
  - **Pacote:** sem dependência de runtime; `@types/node` é peer `>=16`.
- **P0.9:** `src/lib/xlsx` (ZIP e XLSX sem dependência, com limites e CRC), conversor por cabeçalho e gerador. Commit `62956289`.
  - 61 tabelas; tabela 22 com 5.969 termos (bate com a extração independente: 5.971 linhas menos título e cabeçalho).
  - Duas execuções deram o mesmo `MANIFEST.json` (`b50b6a4e…`).
  - Testes: xlsx 13/13, conversor 10/10, artefatos 22/22, manifesto 6/6 (51 no total).
  - `npx eslint` 0; `npx tsc --noEmit` 0 erros (projeto inteiro); madge sem ciclo.
  - Duas expectativas de teste estavam erradas (datas `2006-08-15` e `2014-09-01`). Conferi pelos seriais conhecidos 38718 = 01/01/2006 e 41640 = 01/01/2014: o código estava certo e o teste foi corrigido.
  - A tabela 63 usa a coluna "Grupo": o conversor a recusou (sem descarte silencioso) até ganhar o mapeamento e o teste.
  - Cruzamento com o XSD registrado em B.10.13.
- **Arquitetura:** `arch:graphs --check` já acusava drift na `origin/main` (eventos entre financial, payments, messaging e ai-agent; 807 → 918 módulos). Regenerado em `c0192f4b`, incluindo o contexto novo e `lib:xlsx`.
- **Próxima ação:** P0.10.

### 10/11/2026 — P14.1, P1.1–P1.3, P9.1 (Consulta) e P7.3

- **P14.1 (caracterização antes de mudar fluxo existente):**
  - `npx vitest run src/contexts/financial src/contexts/payments src/app/api/cron/financial-reconcile src/contexts/scheduling src/contexts/ai-agent/proactive-jobs src/contexts/ai-agent/tools` → **129 arquivos, 1.233 testes verdes** (linha de base).
  - Cobertura existente conferida por comportamento:
    - recebível cheio na conclusão: `appointment-completed.test.ts`;
    - "sem recebível em aberto NÃO cobra" e saldo por `appointment_id`: `remainder-charge.test.ts`, `appointment-balance.test.ts`;
    - NET pendente até o recebível ser pago: `professional-payout.test.ts`;
    - pendência idempotente: reconcile.
  - Lacuna fechada: a régua só cobra recebível com paciente (`76ceff59`).
- **P1.1/P1.2:** contexto, schema, agregador e migration **0143** (`a5faadda`).
  - Leitura do DEV antes de aplicar: **143 migrations aplicadas**, 136 na `main` mais 7 do billing; a última com `when` = `1794326400000` (0142, 16:00 UTC de 10/11, valor redondo no futuro). Daí a 0143 com `when` = `1794330000000`.
  - **Aplicação no DEV** (script oficial com invólucro que confere o projeto):
    - 1ª tentativa: `CONNECT_TIMEOUT` no primeiro comando;
    - 2ª: encerrada aos 300 s; estado conferido, nada aplicado (transação desfeita);
    - 3ª: sucesso. **144 migrations**, 3 tabelas com RLS ENABLE+FORCE, índices e `_schema_version` `0143-tiss-catalog`.
  - **Privilégios testados no DEV com rollback:** `authenticated` SELECT ok; INSERT e DELETE → `42501 permission denied`; `anon` SELECT → `42501`.
  - Testes: `catalog-migration.test.ts` 9/9. Um falso positivo inicial (a palavra DROP no comentário de rollback) foi corrigido no teste, que agora remove comentários.
- **P1.3 (carga da terminologia): BLOQUEADA (B9).**
  - **Causa medida:** o pooler do DEV (`us-west-1`) leva 9,5–16 s para aceitar conexão daqui, e o pool do app desiste em 10 s. O carregador ganhou conexão própria guardada (`--expected-ref`, recusa prod, lista de exceções do lint e do `arch-db-check`, como `run-signup-recovery-dev.ts`). Commit `7378e8c9`.
  - **Bug encontrado na 1ª carga conectada:** `jsonb_to_recordset(${JSON.stringify(x)}::jsonb)` → "cannot call jsonb_to_recordset on a non-array". O driver descobre que o parâmetro é jsonb e serializa a string de novo. Corrigido com `sql.json(...)`; a confirmação no banco depende do DEV.
  - Tentativas seguintes: `CONNECT_TIMEOUT` (45 s) e `ECONNRESET`. Em todas, **nada persistiu** (0 termos e nenhuma versão, conferido por consulta só de leitura).
  - Nenhum processo órfão ficou rodando (conferido via `Win32_Process`).
- **P9.1 (parcial):** árvore XML, hash do epílogo, Guia de Consulta e mensagem de lote (`dc56b5d4`); 58 testes.
  - O hash bate com um cálculo independente sobre o texto serializado.
  - **XMLs gerados pelo código real × XSD oficial 4.03.00** (`xmllint-wasm` 5.3.0 fora do repositório; corpus em `scratchpad/xmllint-eval/corpus-v0`):

    | Arquivo | SHA-256 (início) | XSD |
    | --- | --- | --- |
    | V1a Consulta PJ, código na operadora | `383c483b…` | **válido** |
    | V1b CNPJ alfanumérico + CNES real | `33cd527a…` | **válido** |
    | V1c PF por CPF, sem nome | `ddf6d9a7…` | **válido** |
    | V1d tipos 1–4 × regimes 01–05 (20 guias) | `744c6cf2…` | **válido** |
    | V1e opcionais presentes e valor máximo | `990150d9…` | **válido** |
    | V4 lote com 100 guias | `86c5ef05…` | **válido** |
    | V18 acentos latin1 | `60588ec7…` | **válido** |
    | V5 101 guias | — | recusado pelo próprio gerador |
    | Nome com caractere fora do latin1 | — | recusado pelo próprio gerador |

- **P7.3:** `validateConsultaGuide` com pendências explicadas por código, campo e responsável; 36 regras negativas e positivos com a terminologia real (`71dc5b46`). Testes do contexto: 149 verdes; `tsc` e `eslint` sem erro.
- **Achado transversal (R16):** `src/lib/validation/cnpj.ts` só aceita dígitos e recusaria CNPJ alfanumérico válido (IN RFB 2.229, emissão desde jul/2026) em todo o Qoro. Criado `isValidCnpjAlphanumeric` (exemplo oficial `12.ABC.345/01DE-35`); a troca do compartilhado fica para decisão.
- **Próxima ação:** repetir P1.3 quando o DEV responder; seguir com SP/SADT (P8.1–P8.3, P8.6).

### 10/11/2026 — P1.3, P8.1, P8.3 e SP/SADT no lote

- **P1.3 concluída:**
  - 5ª tentativa de carga: conectou em 6,3 s; `conferido no banco: 61 tabelas, 7331 termos; versões TISS 4.03.00`; `transação confirmada` em 235,5 s.
  - 6ª tentativa: caiu com `CONNECTION_CLOSED` e foi desfeita.
  - 7ª tentativa (reexecução): mesmas contagens, sem duplicar, confirmada em 340,5 s.
  - A correção do `sql.json` está provada no banco.
- **P8.1:** modelo e elemento XML da SP/SADT na ordem do XSD (`06377f7a`); 110 testes no núcleo TISS.
  - **XMLs SP/SADT gerados pelo código real × XSD oficial 4.03.00** (`scratchpad/xmllint-eval/corpus-v1`):

    | Arquivo | SHA-256 (início) | XSD |
    | --- | --- | --- |
    | V2a 2 sessões com autorização e equipe | `92be3591…` | **válido** |
    | V2b sem autorização nem indicação | `42dcdef8…` | **válido** |
    | V2c itens variados (quantidade, fator 0,70, horários, valor 0) | `60d73f59…` | **válido** |
    | V2d solicitante externo (`99999999999999`, CBO `999999`) | `66ff826b…` | **válido** |
    | V2e consulta como SP/SADT (tipo 04) | `c38fcd88…` | **válido** |
    | V2f lote com 100 guias (378 KB) | `ac34118e…` | **válido** |

- **P8.3:** `validateSpSadtGuide` (`c28b927c`); 84 testes nos dois validadores. Os auxiliares comuns foram para `validation/common.ts`, e o validador da Consulta foi refatorado sem mudar o comportamento (42 testes verdes antes e depois).
- **Achados das regras oficiais da SP/SADT:**
  - a indicação clínica é exigida em terapia e pequena cirurgia. Com a D17, vira pendência do **médico**, e o prontuário nunca é copiado;
  - o solicitante sem código usa `99999999999999`;
  - o CBO `999999` é aceito só no solicitante;
  - a equipe por item (`equipeSadt`) leva grau de participação da tabela 35 (`12` = clínico). **[HIPÓTESE]** As operadoras divergem sobre exigir a equipe em sessões. Confirmar na homologação (P15.4) e deixar configurável por operadora (P2.5).
- **Próxima ação:** P1.4 (migration 0144).

### 11/11/2026 — corpus, validadores externos, CNPJ alfanumérico e consistência do plano

- **Consistência (pedido do fundador em 11/11):**
  - "Testes aprovados: nenhum teste do módulo ainda" estava desatualizado. Rodado de novo: 16 arquivos, 437 aprovados e 3 pulados.
  - **Os "14 XMLs válidos"** eram 14 arquivos com 13 conteúdos distintos: `V3-lote-1-guia.xml` era byte a byte igual ao `V1a` (SHA `383c483b…`), e a tabela de 10/11 omitia o V3.
  - **Dois arquivos daquele lote só passavam no XSD, não nas regras:** o V1b usava o CNPJ `AB12CD34EF5612`, com DV errado, porque o XSD só confere o formato; e o V2b era terapia sem indicação clínica. Os dois foram corrigidos no corpus `c1`. Os outros 11 saem byte a byte iguais aos SHA de 10/11.
  - P8.6 e P9.1 reescritos com o que está implementado, validado internamente e validado por fora.
- **P13.1 (`d29ddc44`):** corpus `tiss-4.03.00-c1` com 39 cenários e 38 arquivos, gerado pelo código do app:
  - 13 válidos e 25 negativos: XSD, regras, hash, codificação, mais os recusados pelo gerador;
  - origem de cada arquivo explícita: gerador, montagem sem travas (101 guias, tipos misturados) ou mutação controlada (UTF-8, namespace, hash, truncado);
  - novos: `verifyEpilogueHash` (hash conferido a partir do texto), `checkTissEncoding` (UTF-8 declarado ISO, que o XSD aceita) e `validateLoteGuias` (guia repetida, operadora diferente, versão, tamanho);
  - XSD oficial: **38/38 como esperado** (`XSD_RESULTS.json`); `vitest`: 195 testes do corpus, oráculo nos dois sentidos.
- **P13.3 e P13.4 (`6dd862e3`):** A e B executados com o corpus, SHA conferido antes de cada envio; resultados em G.6 e B.11.
  - **A (Paniquar):** 13/13 válidos aceitos; negativos de XSD e de hash recusados; nenhuma requisição com corpo.
  - **B (TISS Manager):** os três defeitos foram rastreados até a causa. O cálculo de hash deles foi reproduzido exatamente: MD5 do texto lido como UTF-8, com "?" no lugar dos acentos, em 11 de 11 arquivos.
  - **Nenhuma divergência exigiu mudar o gerador.**
- **Componente de Segurança e Privacidade (202511):** baixado da página oficial e lido. A assinatura digital da mensagem é *recomendada* (req. 30), não obrigatória como afirma o B. Há requisitos obrigatórios que atingem o Qoro inteiro (P12.8, B10, R18).
- **Validador C:** avaliado sem instalar (B.11, B7).
- **CNPJ alfanumérico (D18, `fcfaa449`):**
  - inventário dos consumidores: perfil da clínica (cifra e `hashForLookup`), fornecedores, `/join` (passo da clínica e titular do cartão), `signup/checkout` e checkout hospedado (`parseDocument`), Asaas, AbacatePay (`taxId` não documenta letras), PDF, admin, exportação contábil e validadores TISS;
  - o `/join` gravava o CNPJ com a pontuação digitada, então o hash dependia da grafia. Corrigido no schema do passo, sem tocar na `saga.ts`, que o PR #53 altera;
  - no titular da cobrança, um CNPJ alfanumérico com 3 letras podia virar os 11 dígitos de um CPF de outra pessoa. Corrigido;
  - regressão: linha de base de 120 arquivos e 1.813 testes; depois, 119 arquivos e 1.826 testes. O arquivo a menos é o validador duplicado, que foi removido;
  - nenhum arquivo do PR #53 nem da UI foi tocado; sem migração.
- **ADR renumerado de 067 para 072** (`3a1ad4ae`): o PR #53 usa 067–071. O comentário da `0143` não foi alterado, porque a migration está aplicada no DEV.
- **Migrations (E.5, D19, R19):**
  - DEV lido em 11/11: 144 registros (maior `id` 161; o texto anterior dizia "161 registros", confundindo o `id` com a contagem); o último é a nossa 0143;
  - o billing segue em 0136–0142 (`fd90ded7`); a UI carrega só a 0136; a `main` está parada em `5620a098`;
  - a partir daqui, nada persistente no DEV até o merge do #53.
- **Próxima ação:** P1.4 com ensaio transacional; P7.2 e P8.2.

### 11/11/2026 — P1.4 (0144), P7.2, roteiro de homologação e suíte completa

- **Suíte completa do `vitest`** (como o CI) rodada pela primeira vez nesta branch: 6.592 aprovados e **1 falha preexistente**. O `migration-journal.test.ts` exige `idx` = prefixo do arquivo, e a 0143 tinha `idx` 136 desde `a5faadda`. Os gates de 10/11 (`tsc`, `eslint`, `check:migrations`, `arch:db-check`) não pegavam isso. Corrigido para 143 no journal, sem tocar no SQL aplicado.
- **Gates locais do CI antes do push:** `arch:db-check`, `check:migrations`, `check:observability`, `check:registry:strict` (com os valores falsos do CI) e `madge` sem ciclos. O `security:inventory` estava desatualizado: as linhas do `/join` tinham mudado. Foi regenerado (`bfb875b3`).
- **P1.4 (`807f9035`):** migration 0144 com 9 tabelas por clínica; `when` = relógio real (`1794367436665`), D19.
  - Teste estático: 25 aprovados (política literal do helper, FKs compostas, privilégios, sem seed, journal).
  - **Ensaio transacional no DEV com ROLLBACK: 26/26.** A primeira rodada deu 21/26 por defeito do script de sonda: o `RESET ROLE` em transação abortada mascarava o código do erro, e o nome `'X'` disparava o CHECK do nome em vez do CHECK do CNPJ. Depois de corrigido, 26/26, e o DEV conferido sem tabela, registro nem `_schema_version` novos.
  - **Harness local com todas as migrations reais: 9/9**, inclusive a exclusão da clínica em cascata apesar do contrato imutável.
  - **Não aplicada no DEV.**
- **P7.2 (`80236869`):** `selectEffectiveContract` e `assembleConsultaGuide`, 12 testes. Um falso positivo do teste foi corrigido: `/cid/i` casava com "indicacaoA*cid*ente"; agora a checagem é por elemento.
- **Item 8:** roteiro de homologação em `docs/convenios/homologacao-operadora.md`, com regras, pré-requisitos R1–R8, 15 perguntas para a operadora, cenários H1–H12 e modelo de registro. **Nenhuma homologação executada** (B5).
- **Próxima ação:** P8.2; depois P1.5 e P7.1.
- **P8.2 (`a0858182`):** `assembleSpSadtGuide`, 11 testes (23 nos montadores). A guia montada passa no `validateSpSadtGuide` com a terminologia real e gera lote com hash conferido. Sem indicação clínica, o validador aponta pendência do **médico**, e o montador nunca a preenche sozinho.

- **Suíte completa do `vitest` depois da correção do journal (antes do push):** 596 arquivos, **6.630 aprovados**, 3 pulados, 0 falhas. Os montadores entraram depois e rodaram verdes à parte (23 testes).

### 11/11/2026 — CI do #55, segurança ANS (seção N), P1.5, P7.1, XSD independente, divergências e Asaas

- **CI do PR #55, commit `f3842d88`:** todas as etapas `success`:
  - auditoria de dependências, typecheck, lint, `madge`, `arch:db-check`, `check:migrations`, `check:observability` e `check:registry:strict`;
  - testes com cobertura, inventário de segurança, isolamento entre duas clínicas (Postgres local), build, bundle/HTTP e E2E público;
  - aviso de ADR, Vercel (preview), Snyk e Semgrep: `pass`.
  - O CI não roda o harness `*-db.ts` nem os scripts de XSD; eles estão registrados aqui.
- **Seção N (`035f2f3b`):** pacote oficial 202511 baixado da página de setembro/2026 e extraído integralmente (`data/tiss/seguranca/202511`), com 53 requisitos vigentes. A auditoria da autenticação confirmou no código:
  - bloqueio após 5 tentativas por e-mail e 10 por IP em 15 min, que falha aberto na queda do Upstash;
  - revogação por epoch na saída e na troca de senha;
  - cookies HttpOnly e Secure por geração; token de 15 min com rotação (runbook);
  - **sem inatividade, sem expiração de senha, sem histórico de senha, sem símbolo na senha**;
  - `login_attempts` apagado aos 90 dias;
  - auditoria de leitura só no prontuário;
  - sem CPF do usuário; sem exibição da versão do software.
  - Proposta: "perfil de segurança TISS" por clínica. Decisões S1–S9. **Nenhuma mudança global feita.**
- **P1.5 + P7.1 (`9e702b27`):**
  - migration 0145 e a função `hi_next_counter` na 0144, que nunca foi aplicada;
  - harness local **21/21**, ensaio no DEV com ROLLBACK **16/16**; o DEV conferido ficou com 144 migrations e nenhum objeto `hi_*`;
  - evidências e procedimento de recuperação em `evidence/tiss-migrations-2026-11-11/`.
- **XSD com motor independente (`2a95a4a0`):**
  - .NET `System.Xml.Schema` em modo estrito: **38/38** como esperado, concordando com o libxml2 em todos os arquivos;
  - o modo padrão do .NET aceitava o arquivo com namespace errado (validação frouxa), e o modo estrito recusa.
- **Divergências do TISS Manager (`ad1c28d2`):** `DIVERGENCIAS-TISS-MANAGER.md`, com os campos pedidos por divergência. Reprodução independente: **12/12** hashes "esperados" pelo validador saem da leitura do arquivo como UTF-8. Rascunho de comunicado ao fornecedor **não enviado**.
- **Asaas no sandbox (`9c312bd6`):**
  - aceita o CNPJ alfanumérico (com e sem pontuação) e recusa o DV errado;
  - os 3 clientes criados foram apagados; nenhuma cobrança;
  - a AbacatePay fica com o agente do #53, e nenhum agente estava ativo nesta máquina;
  - achado R23: as variáveis `ASAAS_*` sem sufixo no ambiente local apontam para produção.
- **Validador TISS para Windows:** instalação não autorizada pelo fundador; segue como candidato (B7).
- **Próxima ação:** P1.7 (0146, autorizações) e os leitores auditados com finalidade.

### 11/11/2026 (noite) — P1.7, leitura auditada, D20 revisada, S1–S9, matriz S9, trava de sandbox

- **Estado conferido:** #55 em draft, com CI verde em `8caf27e9` (todas as etapas). O #53 está em draft no head `d9180228`, ainda terminando na 0142. Faixa desta branch: 0143 (aplicada no DEV) e 0144–0146 (não aplicadas).
- **P1.7 (`10d153b8`):** migration 0146. O harness local deu **29/29** depois de duas correções:
  1. **idempotência:** uma retentativa com a mesma chave recebia "sem saldo". Agora o gatilho confere a chave antes do saldo e responde 23505;
  2. **fixture:** o teste reusava uma chave que podia ter sido recusada na corrida.
  - Ensaio no DEV com ROLLBACK: **25/25**; o DEV seguiu com 144 migrations e nenhum objeto `hi_*`.
  - Achado de revisão corrigido antes do teste: o runtime podia alterar `quantity_consumed` direto; agora vale privilégio por coluna.
- **Leitura auditada da carteirinha (R85, parte do módulo):** `membership-access.ts`, com 9 testes, incluindo um invariante: nenhum outro arquivo decifra o número. Um falso positivo de fixture foi corrigido (UUID terminado em 0001).
- **D20 revisada (N.7):** o requisito 79 prevê dado não estruturado fora do SGBD. Recomendação: opção B (S10).
- **S1–S9 (N.8):**
  - S1 investigado: usuário com clínica única e gate autoritativo por requisição;
  - Supabase: regra de composição só no projeto inteiro, sem expiração nem histórico nativos;
  - políticas R67, R81, R82 e R83 preparadas sem ligar (`a5b8ba89`, 9 testes);
  - matriz dos 53 vigentes com teste de cobertura.
- **Trava de sandbox (`eed6ab06`):** R23 mitigado nos scripts novos.
- **Tarefas:** P12.9–P12.12 abertas, total 114; progresso 25/114.

### 11/11/2026 (tarde) — conflito de migrations, P1.8 (0147), leitura auditada de guias e lotes, serviço da Guia de Consulta

- **Estado conferido:**
  - #55 em draft com CI verde em `4fb419f8`;
  - #53 em draft, agora no head `a5984e23`, com 3 commits novos (observabilidade e AbacatePay, sem migration; toca `src/lib/env.ts`, conflito possível);
  - branch de UI parada em `e47ec2f0` (0136);
  - nenhum agente do #53 ativo nesta máquina, então a orientação foi para o documento de coordenação.
- **Conflito de migrations:**
  - ledger do DEV por SHA-256: 144 linhas, a última é a 0143 do convênio; as 0136–0142 do #53 aplicadas com `created_at` = `when`;
  - achado: o gate novo do #53 (`a27be742`) exige `idx` contíguo, então qualquer migration nova dele colide com a faixa do convênio;
  - a orientação "0146 ou acima" foi retirada; estratégia em `docs/convenios/coordenacao-migrations.md`; aviso no topo; D22 corrigida;
  - prova offline da união em `migration-ledger.test.ts`.
- **P1.8 (`71365f20`):** migration 0147, descrita na tabela P1. Provas: harness local **24/24**, ensaio no DEV com ROLLBACK **26/26**, com o DEV ainda em 144 migrations. Também confirmado no Supabase: o dono da tabela, o das funções DEFINER e quem migra são o mesmo papel (`postgres`), premissa do gatilho de estado.
  - O harness pegou um **defeito real**: cancelar sem motivo passava, porque `char_length(NULL)` deixa o CHECK nulo, e um CHECK nulo é aceito.
  - O mesmo defeito existia na **0146**: excesso de consumo com aprovador e sem justificativa. Corrigido; harness 0144–0146 **29/29**, com a regressão.
- **Evidência (`922cbaa2`):** os logs das provas estavam ignorados pelo `.gitignore`; foram versionados sanitizados.
- **Leitura auditada de guias e lotes (`328dcc24`):** `guide-access.ts`.
  - Catálogo fechado de operações de usuário (visualização, PDF, download, consulta administrativa, reprocessamento, lote, exportação XML, faturamento) e de serviços técnicos (integração com operadora, reprocessamento automático).
  - Finalidade e permissão saem da operação.
  - Registro do resultado do controle: concedido, ou negado por permissão, outra clínica ou guia não emitida.
  - Conferência do SHA-256 do snapshot em toda leitura; lote tudo ou nada.
  - Superfície e referências com formato restrito, para o log não carregar número de carteirinha.
  - 17 testes, mais 6 do snapshot.
- **Serviço da Guia de Consulta (`328dcc24`):** `createConsultaGuideForAppointment` com `planConsultaGuide` (sem dado pessoal). Prova contra o schema real: **9/9**.
- **Suíte completa:** 609 arquivos, **6.746 aprovados**, 3 pulados, 0 falhas.
- **Não feito neste ciclo:**
  - XML de recurso de glosa e de solicitação de procedimento (P9.1/P8.6);
  - PDFs oficiais (P7.6/P8.5);
  - emissão com snapshot cifrado (P7.5);
  - ligação ao evento (P7.4, depende da P1.6);
  - `build-info` (S7).
- **CI do `5ee43f6c`: falhou** no passo `arch:db-check` (guard de origem de conexão F-01). O script novo da prova do serviço importava `drizzle-orm/postgres-js`. Causa de processo: rodei o gate antes de criar esse script e não repeti depois. **Correção:** a prova passou a usar o `withTenant` real da aplicação, com o pool apontado para o Postgres descartável, sem origem de conexão nova (9/9 de novo). Entraram também 14 testes unitários do serviço, que rodam no CI. Cobertura local: linhas 63,6% e ramos 82,9% (pisos 29% e 74%). Regra reforçada: todos os gates rodam **depois** da última mudança, antes do push.
- **Tarefas:** P1.8 concluída; P12.13 aberta; total 115; progresso **26/115**.
- **Próxima ação:** P1.6 (0148 candidata), refazendo o E.5 antes.

### 11/11/2026 (tarde, 2º ciclo) — P1.6 (0148), proteção financeira, guia automática ligada à conclusão, emissão cifrada, LGPD

- **CI do `9382c462` (ciclo anterior): verde** em todas as etapas (Lint + Typecheck + Test + Build em 13m48s; Vercel, Snyk e Semgrep).
- **Estado conferido:**
  - #55 em draft; #53 em draft no head `a5984e23`, sem commits novos e ainda na 0142; UI na 0136; `main` na 0135;
  - ledger do DEV com 144 linhas (última = 0143) e 0144–0147 sem linha;
  - a 0148 era o próximo número livre em todas as branches.
- **P1.6 / P10.1 / P4.5 (`bcead678`):** detalhes nas linhas das tarefas.
  - O ponto crítico: o handler financeiro de `appointment.completed` criava sempre o recebível cheio do paciente.
  - Agora nenhum caminho cobra o valor cheio de convênio: handler, sinal, saldo, régua e reconcile.
  - Rede de segurança no banco (gatilho em `lancamentos`).
- **Validação ponta a ponta recomendada pelo fundador**, em ambiente isolado: a conclusão roda pelo `applyTransition` real, os eventos são entregues pelo worker real (`runOutboxOnce`) aos handlers reais.
  - Particular: recebível de R$ 150, como antes.
  - Convênio: guia nº 1 gerada automaticamente, coparticipação calculada, **nenhum recebível do paciente e nenhuma cobrança**.
  - Mais: reentrega, fora de ordem, falha no meio com retentativa, régua e LGPD. **13/13.**
- **Emissão com snapshot cifrado (P7.5):** **6/6**. A prova pegou um defeito meu antes do uso: o validador consulta 11 tabelas da terminologia, não 2. O carregamento foi corrigido.
- **Correção de ambiente nos harnesses (não do produto):**
  - o Supabase concede SELECT em `clinics` ao `authenticated` por privilégio padrão da plataforma, que o cluster local não tem;
  - o mesmo ajuste já existia em dois harnesses.
- **DEV com ROLLBACK:** 0144–0148 **13/13**, com atendimentos reais todos `particular` e lock de ~7,6 s.
- **Coordenação:** `docs/convenios/coordenacao-migrations.md` com a 0148 e um checklist de reconciliação (o teste de união não basta).
- **LGPD:** `docs/convenios/retencao-lgpd.md`.
- **Suíte completa:** 614 arquivos, **6.783 aprovados**, 3 pulados, 0 falhas.
- **Não feito neste ciclo:**
  - P1.9 (lotes);
  - XMLs de solicitação e de recurso de glosa;
  - PDFs oficiais;
  - reconcile "convênio sem guia";
  - SP/SADT automática;
  - ações e tela da guia;
  - `build-info` (S7).
- **Tarefas:** P1.6, P4.5 e P10.1 concluídas; progresso **29/115**.
- **Próxima ação:** reconcile da P7.4 e P1.9 (0149 candidata), refazendo o E.5 antes.

### 11/11/2026 (noite, 3º ciclo) — P7.4 (0149), P1.9 (0150), XMLs de solicitação e recurso de glosa, CI

- **Estado conferido antes:** #55 em draft no `3edb4532`; #53 em draft no `b6965447` (dois commits novos, nenhum em `drizzle/`, última migration 0142); ledger do DEV com 144 linhas. A 0149 e a 0150 eram os próximos números livres.
- **Mudança de método (D23, do fundador):** nenhum ensaio de DDL no DEV compartilhado sem aprovação. Nenhum foi feito neste ciclo.
- **P7.4 — convênio sem guia (0149, `b450a560`):** pendência persistente, reconcile automático no cron `financial-reconcile`, correção administrativa da cobertura. **19/19** em Postgres descartável, com os 14 cenários pedidos.
- **Cadeia unida com o #53 (SQL real, não só o journal):** `main` + #53 0136–0142 (`b6965447`) + #55 0143–0150 na ordem do DEV. **6/6**, inclusive os gatilhos de trial do #53 ao lado dos do convênio em `appointments` e `lancamentos`. Achado R33 (trial no limite barra o recebível da coparticipação).
- **P1.9/P9.3/P9.4 — lotes (0150):** formar, validar e exportar (XSD oficial, regras, hash, codificação), arquivo cifrado no armazenamento privado com compensação, envio com evidência, reenvio rastreado, protocolo, análise, retorno idempotente, processado, reprocessar, cancelar e substituir. **13/13**. Glosas, recursos e pagamentos no banco ficam para a 0151.
- **XMLs (P9.1):** solicitação SP/SADT e recurso de glosa, corpus **c2 14/14** em dois motores XSD. Erro meu pego pela prova: `nomeContratado` foi retirado do `ct_contratadoDados` na 4.00.00.
- **Proteção financeira preservada:** regressão ponta a ponta 13/13; nos 18 atendimentos de convênio da prova da P7.4, nenhum recebível do paciente e nenhuma cobrança; nenhum lançamento em todo o ciclo de lotes.
- **Regressão que eu causei e corrigi:** o teste da rota `financial-reconcile` conferia os campos exatos do heartbeat; o passo de convênio acrescentou campos e uma chamada ao `dbAdmin`. O teste agora isola o passo de convênio e prova que uma falha dele não derruba o cron.
- **Intermitência fora do escopo:** `plan-change-form.test.tsx` (assinatura) falhou uma vez na suíte cheia e passou 22/22 três vezes isolado; a branch não toca essa pasta.
- **CI do `3edb4532`:** tentativas 1 e 2 canceladas no passo `playwright install --with-deps chromium` por **falha de DNS do runner** para `azure.archive.ubuntu.com`, `archive.ubuntu.com` e `security.ubuntu.com` (`ubuntu-26.04`, imagem `20261101.186.1`), com o #53 afetado no mesmo intervalo; **tentativa 3 completa e verde**. Diagnóstico e proposta (sem mexer no workflow compartilhado): `docs/convenios/ci-resiliencia-playwright.md`.
- **Docs:** `coordenacao-migrations.md` (0149, 0150, cadeia unida, D23); `retencao-lgpd.md` (o que a anonimização do cadastro NÃO alcança: snapshots, XML de lote, PDFs, backups, auditoria, identificadores indiretos); inventário de segurança regenerado e revisado (só variáveis sintéticas dos harnesses, `TISS_XMLLINT_WASM_DIR`, `TISS_CORPUS`, `PR53_REF`).
- **Evidências:** `evidence/tiss-ciclo-p74-p19-2026-11-11/` (logs sanitizados) e `data/tiss/corpus/4.03.00/c2/` (XML, manifesto e resultados dos dois motores).
- **Suíte completa:** 619 arquivos, **6.856 aprovados**, 3 pulados e **1 falha fora do escopo**: `plan-change-form.test.tsx` (assinatura, vindo da `main` em `01acc8f6`), intermitente sob a carga da suíte com cobertura (cada rodada cai num teste diferente do arquivo; isolado, 22/22 em quatro rodadas; a branch não toca essa pasta). Na rodada anterior: 3 falhas, 2 delas minhas no teste da rota `financial-reconcile`, corrigidas.
- **Não feito neste ciclo:** PDFs oficiais (P7.6/P8.5/P13.7); 0151 (glosas, recursos e pagamentos); rota de download e bucket; conector (P6.5); SP/SADT automática (P8.7); repasse de convênio (P10.4); cobrança Asaas da coparticipação (P10.5); tela da guia (P7.7).
- **CI do `aa2d969d` (push deste ciclo): completo e verde na 1ª tentativa** (Lint + Typecheck + Test + Build em 11,9 min, E2E incluído; Vercel, Snyk e Semgrep verdes).
- **#53 depois do push:** avançou para `b18407c3` (um commit de billing, sem `drizzle/`; a última migration segue 0142). Único arquivo em comum: `docs/security/acoes.md` (inventário gerado, regenerar na reconciliação). A prova da cadeia unida continua valendo: as migrations do #53 são as mesmas de `b6965447`.
- **Tarefas:** P7.4, P9.1 e P9.3 concluídas; progresso **32/115 (27,8%)**.
- **Próxima ação:** PDFs oficiais e 0151, refazendo o E.5 antes.

### 12/11/2026 — D24: bloqueio comercial do trial (P12.12) e R33 encerrado

- **Decisão do fundador (D24):** trial de 14 dias para conhecer o Qoro; Convênios, cobrança de pacientes (Asaas) e Agentes de IA só com assinatura paga e ativa. Corrige a orientação provisória do R33.
- **Auditoria:** `main` 5620a098 e #53 `e8309aee`. Achados: Convênios sem regra comercial nenhuma; no #53, Asaas e WhatsApp (canal do agente) barrados só para assinatura inscrita na política nova, e a política liberada não volta quando a assinatura cancela; o ator de sistema ignora o status da clínica (ADR-016). Detalhes em `docs/convenios/bloqueio-comercial-trial.md`.
- **Implementado (#55):** migration **0151 `hi_premium_gate`** (decisão `qoro_premium_denial_for`/`qoro_premium_denial`, catálogo plano × recurso, gatilhos comerciais em todas as operações novas de Convênios, motivo `subscription_inactive` em `hi_billing_gaps`); `src/lib/premium-access`; gate nos serviços (cobertura, coparticipação, guia, emissão, lote, correção) e na recuperação de faturamento. Glosas, recursos e pagamentos passam para a **0152**.
- **Provas (Postgres 17 descartável; D23):** `premium-gate` 9/9; cadeia unida main + #53 `e8309aee` + #55 0143–0151 **8/8** (R33 resolvido; "ativa" sem fatura paga verificada continua negada); lotes 14/14 (assinatura cancelada: protocolo e retorno do lote enviado entram, operação nova não); regressões 19/19, 29, 13, 6, 9, 24; unitários 654 aprovados (health-insurance, premium-access, tenant-access, financial-reconcile). Logs em `evidence/tiss-ciclo-d24-pdf-2026-11-12/`.
- **Gates locais:** tsc, eslint dos arquivos alterados, arch-db-check, check-migrations, observability: verdes.
- **Depende do #53 (P12.13):** aplicar a decisão central em Asaas e IA (nota objetiva na seção 6 do documento). Nada foi feito no worktree do #53.
- **CI:** o `6b101e89` (só docs) ficou na fila desde 11/11 20:42 UTC; último commit de código com CI completa aprovada: `aa2d969d`.

### 12/11/2026 — PDFs oficiais (P7.6, P8.5, P13.7), matriz de segurança, teste intermitente e CI

- **Mapeamento oficial:** modelos impressos do Conteúdo e Estrutura 202511 (Consulta p. 469 e legenda p. 470–473; SP/SADT p. 520 e legenda p. 521–531), extraídos do PDF da ANS com SHA-256 (`scripts/tiss/print/extract-official-model.ts` → `src/contexts/health-insurance/tiss/print/models/`). Consulta: 28 campos (1–7 e 9–29; o 8, CNS, saiu); SP/SADT: 71 campos (1–10, 12–68, 89–92). Achados: o impresso exige nome do beneficiário e do contratado executante, que não existem no XML 4.03.00; a SP/SADT tem um formulário único para solicitação e cobrança. Documento gerado: `docs/convenios/pdf-guias-mapeamento.md` (com `--check`).
- **Implementado:** `src/contexts/health-insurance/tiss/print/` (catálogo, layout a partir do modelo oficial, métricas de texto, valores do snapshot, renderização @react-pdf), bloco `print` no snapshot congelado na emissão (fora do XML), `renderIssuedGuidePdf` pela leitura auditada `guide_pdf`, SHA-256 do snapshot na leitura.
- **Testes:** `print.test.ts` 22/22 (rótulos no lugar do modelo, valores dentro da caixa, PDF × XML, nada fictício, paginação, texto longo, acentos, metadados e logs); emissão 7/7 (renomear paciente e clínica depois não muda o PDF); lotes 14/14; verificação visual com 5 casos (0 pt de desvio).
- **Matriz dos 53 (S9):** 36 passa de lacuna a parcial (rodapé dos PDFs com software, guia, revisão e snapshot; faltam fornecedor, versão do build e telas); 57 e 85 continuam parciais, com a leitura auditada de guia (inclusive PDF) e de XML de lote na evidência. Total: 21 atendidos, 9 parciais, 6 lacunas, 4 de interpretação, 10 não aplicáveis, 3 recomendados pendentes. **Sem conformidade integral.**
- **Teste intermitente da assinatura** (`plan-change-form.test.tsx`, idêntico na `main`, no #53 e no #55): 3 falhas em 10 suítes completas (a de 12/11 na suíte com cobertura deste ciclo: 6.894 aprovados, 3 pulados, 1 falha), em dois passos assíncronos diferentes; o arquivo leva 16 s na suíte cheia e 3 s isolado; isolado 22/22 em 11 execuções (inclusive com carga e cobertura); atrasar a ação simulada além de 1 s reproduz a mesma mensagem de forma determinística. Causa provável: esperas presas ao limite padrão de 1 s do Testing Library sob a suíte cheia; reprodução do mecanismo e recomendação ao dono da tela em `docs/convenios/teste-intermitente-assinatura.md`. Não alterado, não silenciado.
- **CI:** `2a707880` e `88858789` reprovaram no **Lint** por erro meu (`import()` em anotação de tipo num teste, editado depois do lint local); corrigido em `65c35a7e` com `eslint .` completo verde. O `65c35a7e` passou de todas as etapas até a de testes com cobertura e caiu no **Build**, de novo por erro meu: o build isolado (`scripts/security/local-build.ts`) só copia `src`, e o layout oficial estava em `data/`; movido para `tiss/print/models/` em `ba7e0c43`.
- **Homologação:** cenários H13–H15 (impresso da Consulta e da SP/SADT, piloto com assinatura paga) e a lista do que já se testa sem operadora em `docs/convenios/homologacao-operadora.md`.
- **Não feito neste ciclo:** P9.2 (XSD no app), 0152 (glosas, recursos, pagamentos), P12.7 (bucket, rota, descarte), P1.9 completa, conector, SP/SADT automática, repasse, coparticipação Asaas, tela das guias.
- **CI completa aprovada: `ba7e0c43`** (run 43160728993, 12/11 05:20–05:31 UTC): typecheck, lint, madge, arch-db-check, migrations, observability, registry, testes com cobertura, inventário, isolamento entre clínicas, build, segredos no bundle, HTTP e E2E. Último commit de código com CI completa: `ba7e0c43`. O `6b101e89` (só docs) ficou na fila desde 11/11 e foi superado pelos commits seguintes.

### 12/11/2026 — P9.2 (XSD no app), 0152 (glosas, recursos, pagamentos), P12.7 (armazenamento e download), seções 7 e 8

- **P9.2:** `xmllint-wasm` 5.3.0 no `package.json` com lockfile mínimo (13 linhas; o `pnpm add` também deduplicava pacotes sem relação, descartado); motor `tiss/xml/xsd-engine.ts` e barreira `envelope-check.ts`; exportação com os 13 passos e auditoria da exportação; `xsd-engine.test.ts` 17/17; harness de lotes 16/16 (passos 2, 5, 7 e 9 com falhas injetadas); rota `/api/health/tiss-xsd` (Bearer de monitoramento ou super_admin) chamada pelo `security:http` contra o build isolado (401 sem credencial; 200 com válido aceito, inválido e hostil recusados; rastreamento da função com worker, `.wasm` e XSD). Build isolado local: as fontes do Google exigiram `--use-system-ca` (TLS interceptado na máquina) e o heap de 4 GB do CI.
- **0152:** glosas (6 estados), recursos, pagamentos, conta da guia, histórico; troca da `hi_guide_transition` (desfecho volta a "em análise" quando a glosa é revertida sem pagamento), da `qoro_premium_denial_for` (período e carência) e da `hi_premium_guard` (XML do recurso é preservação), geradas a partir das originais. `glosses-migration.test.ts` estático; harness 16/16 (os 16 cenários da seção 4.5, com concorrência, falha transacional, reprocessamento e acesso entre clínicas).
- **P12.7:** `tiss-file-access.ts`, rotas de download e de PDF, conferência e descarte de órfão, SQL do bucket (não aplicado), `armazenamento-tiss.md`; harness de lotes cenário 1b; `tiss-file-access.test.ts`.
- **Seção 7 (past_due):** carência limitada no banco (`period_expired`), preservação mantida; matriz e decisões D24-a/b/c em `bloqueio-comercial-trial.md`; harness do bloqueio comercial 10/10.
- **Seção 8 (#53 em `9ddc432a`):** cadeia unida 9/9, com a decisão do banco comparada ao código REAL do #53 (`evaluateModuleAccess` e a consulta dele) em 8 estados: concordam. Nota ao agente do #53 atualizada (seção 6 do documento).
- **Correção:** as tarefas da D24 do ciclo anterior usavam P12.12 e P12.13, IDs que já existiam; renumeradas para P12.14 e P12.15.
- **Qualidade:** suíte completa com cobertura **625 arquivos, 6.932 aprovados, 3 pulados, 0 falhas** (os 3 pulados são do corpus: um cenário que o gerador deve recusar não tem arquivo, então as 3 checagens de arquivo não se aplicam; a recusa é testada à parte). O teste intermitente da assinatura passou nesta rodada (3,9 s), mas **não foi corrigido** (área do #53). Harnesses: bloqueio 10/10, cadeia unida 9/9, lotes 16/16, glosas e pagamentos 16/16, P7.4 19/19, clínica 29, cobertura 13, emissão 7, serviço da guia 9, guias 24. Gates locais: typecheck, `eslint .` (0 erros), madge, arch-db, migrations, observabilidade, registry strict, inventário.
- **Não feito neste ciclo:** interface (P7.7/P9.9), XML do recurso gerado do registro (P9.7), importação de demonstrativo (P9.5), SP/SADT real (P8.7/P6.2), repasse (P10.4), cobrança da coparticipação (P10.5), ponte com o livro financeiro (P1.10/P10.2/P10.3), testes de carga além dos de concorrência dos harnesses, prova na Preview da Vercel e contra o bucket real.

### 12/11/2026 (tarde) — bucket no DEV, XSD na Preview, ponte com o financeiro (0153), D24-a/b/c (0154), interface e XML do recurso

- **Bucket (decisão 1):** pré-voo só de leitura (DEV conferido, chave ≠ produção, bucket inexistente, `storage.objects` com RLS e **nenhuma** política), criação SÓ do `tiss-files` pela API de Storage (privado, 30 MiB, só `application/octet-stream`, sem SQL/DDL, sem política), pós-voo (demais buckets intactos). Aceite contra o bucket real 13/13 (`health-insurance-storage-dev-bucket.ts`): upload e download autorizados, outra clínica e chave publicável negadas, cifrado, SHA-256, adulterado, ausente, falha real de credencial, reprocessamento, concorrência, tipo de mídia, órfão, sem vazamento; objetos sintéticos removidos. **Defeito real achado e corrigido:** "Bucket not found" (chave recusada) era tratado como arquivo ausente; agora só "Object not found" é ausente.
- **XSD na Preview (decisão 2):** sonda `?probe=limits` na rota de prontidão; na Preview `61494392` (iad1, Node 22): 302 sem bypass, 401 sem credencial, 200 com monitoramento; válido, inválido, hostil e namespace; lote de 2,96 MiB em 631 ms; timeout 26 ms; XML de 14 MiB recusado por memória; fila 2 busy/2 válidas; sem vazamento; o `outbox: degraded` do health geral é igual no commit base (estado do DEV).
- **0153 (decisão 3):** ponte projetada por gatilhos na mesma transação, diário idempotente, guardas, visões de divergência e por operadora; 18/18; ensaio de aplicação em 1 M linhas (3,8 s; maior espera de escrita 412 ms); plano com SQL, locks, critérios de interrupção, pós-voo e reversão (`docs/convenios/aplicacao-0153.md`); leitura só de catálogo e agregados no DEV (28 lançamentos, 14 pagamentos). **Achado R38** (gatilho do livro sem índice adequado).
- **0154 (D24-b/c):** duas regras de período do #53; `period_unverified`; visão administrativa; bloqueio comercial 11/11; cadeia unida 10/10 (#53 `8c591c8f`, sem mudança de migration desde `9ddc432a`).
- **D24-a:** recurso inteiro com a assinatura cancelada (glosas 16/16).
- **Interface (P7.7/P9.9):** `/convenios` (painel, guias, lotes, conciliação) sobre os serviços reais; 19 ações com sessão, permissão, Zod e auditoria; leituras contra o schema real 6/6 (dois defeitos reais corrigidos: array no filtro e o caminho do HTTP-001); testes de render e de ações.
- **P9.7:** XML do recurso do registro, 6/6; XML sintético em `evidence/tiss-ciclo-infra-0153-2026-11-12/recurso-glosa-sintetico.xml`.
- **CI:** `61494392` e `ca98ed76` reprovaram no `security:http` por erro meu (o helper guarda 700 caracteres do corpo; a sonda é maior), corrigido em `35f841f2`; o `35f841f2` reprovou no HTTP-001 (páginas de detalhe sob o `loading.tsx` do financeiro), corrigido movendo a interface para `/convenios`.
- **Não feito neste ciclo:** P9.5 (demonstrativos), P8.7/P6.2 (SP/SADT da solicitação), P10.4 (repasse), P10.5 (coparticipação), testes de carga de 100/500/1.000 clínicas (só o ensaio de aplicação e as medições do bucket e da Preview), homologação com operadora.

### 12/11/2026 (noite) — importação de demonstrativos (P9.5) e carga em Postgres descartável

- **P9.5:** `tiss/xml/reader.ts` (leitor estrito: só as 5 entidades predefinidas, sem DTD/PI, limites de profundidade e nós), `tiss/messages/demonstrativo.ts` (análise de conta e pagamento), `internal/statement-import-service.ts` (conferência antes de qualquer efeito; cada efeito num ponto de salvamento; divergência preservada; chaves pelo número do demonstrativo da operadora), ação e formulário em `/convenios/conciliacao`. Fixtures sintéticas validadas no XSD oficial (o campo `nomeBeneficiario`, retirado na 4.00.00, foi detectado pelo XSD e não é usado). Harness 9/9; leitor 5/5.
- **Carga (seção 13; Postgres 17 local descartável, dados sintéticos, NÃO é capacidade de produção):** ciclo completo por clínica (guia emitida → lote → XML + XSD → arquivo → envio → protocolo → análise → pagamento exato → livro → leituras), 8 clínicas simultâneas, 5% de falha injetada no armazenamento:

| Clínicas × guias | Total | Guia emitida p50/p95/p99 (ms) | Exportação + XSD p50/p95/p99 (ms) | Pagamento + livro p50/p95/p99 (ms) | Painel p50/p95/p99 (ms) | Conexões máx. | Locks esperando máx. | Memória máx. | Falhas injetadas → repetições | Divergência |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 100 × 2 | 69.9 s | 565.5/1070.1/1436.8 | 3347.3/4315.7/4622.2 | 77.3/132.1/205.7 | 54.2/77.4/119.9 | 16 | 0 | 226 MB | 3 → 3 | 0 |
| 500 × 1 | 428 s | 1282.8/3105.7/13007.2 | 3283.9/6556.8/7528.2 | 74.6/309.8/459.9 | 77.5/131.3/197.7 | 16 | 5 | 176 MB | 31 → 31 | 0 |
| 1000 × 1 | 432.8 s | 274.2/847.8/1353.1 | 2324.5/3335.2/4031 | 49.6/77.8/104.8 | 38.5/65.3/77.6 | 16 | 0 | 235 MB | 44 → 44 | 0 |

  Observação honesta: a rodada de 500 coincidiu com testes, inventário e madge rodando na mesma máquina (por isso latências e locks esperando maiores que na de 1.000, que rodou com a máquina livre); nenhuma falha de integridade em nenhuma delas.

  Leitura: a integridade fecha em todos os cenários (guias pagas = recebíveis quitados, divergência 0, nenhum arquivo duplicado); com a máquina livre, nenhum lock ficou esperando. O gargalo medido é a exportação: o motor XSD limita 2 validações por processo (proteção de memória) e as demais esperam na fila; em produção cada função serverless tem a sua fila, então o número não se transfere direto. A recuperação após falha de armazenamento é a repetição da exportação (nada fica pela metade).

### 12/11/2026 (noite 2) — R38, SP/SADT, repasse, coparticipação, fila XSD, testes de PDF e plano de aplicação

- **Estado conferido:** `main` `5620a098` (0135); #53 `1be8dd01` (0142, só docs/provas desde `8c591c8f`); #55 draft; CI de `8a947e10` verde; DEV: 144 linhas, última 0143.
- **R38 (`b73d4d0f`, 0155):** soma de pagamentos do gatilho pela clínica. 1 M de pagamentos: 8.137 → 4 páginas, 24,9 → 0,66 ms (runtime), 110 → 0,58 ms (service_role), 148 → 785 pagamentos/s; diferencial de 366 operações com transcrição e estado idênticos; DEV (só leitura): 0 linhas divergentes, função = 0073.
- **SP/SADT (`233d225e`, 0156):** solicitação persistida e execução automática até o XML validado no XSD; 10/10.
- **Repasse (`63e55f9d`, 0157):** regras reais, política D16, posição ao vivo da conta da guia, movimentos só de inclusão com tetos; 12/12.
- **Coparticipação (`47288a1c`, 0158):** caminho Asaas próprio com teto do confirmado; 8/8 com gateway mockado.
- **P6/P7/P8 (`24851afe`):** fila XSD medida (1/2/4/8); testes de PDF determinísticos sob carga (3×22/22); ensaio da cauda 0144→0158 + candidata do #53 com 1 M de lançamentos e 500 mil atendimentos: 8,5 s, maior espera de escrita 397 ms.
- **Plano de aplicação:** `docs/convenios/aplicacao-0153.md` reescrito para a cauda inteira (18 verificações, sequência, backup, locks medidos, janela, interrupção, aplicação parcial, pós-voo, recuperação, responsáveis). **Não aplicado.**
- **Menu (R39):** integração preparada em `docs/convenios/menu-convenios.md`; aplicação depois da branch de UI.

### 12/11/2026 (noite 3) — autorização executiva: DEV na 0158, P6.2, navegador no Preview, R41

- **DEV:** cauda 0144 → 0158 APLICADA (pré-voo 11/11, backup da janela verificado por restauração, ensaio do migrador real 8/8, 108,9 s numa transação, 0 esperas de lock, pós-voo 16/16). Ledger 159, última 0158. 0159 reservada ao #53 (comentário no PR #53); nenhuma migration nova do convênio antes dela.
- **P6.2:** documento oficial do pedido (XML no XSD + PDF) congelado e cifrado; rota autenticada; harness 11/11.
- **Navegador (Preview no DEV, fixture sintética `e2e-hi-*`):** prova assinada do runtime DEV; anônimo; médica sem acesso; recepção só vê; trial = recurso contratável; suspensa = consulta; todas as telas em desktop e celular; guia conferida → emitida → PDF; dois cliques = uma transição; lote → XML validado no XSD na Vercel → download; solicitação → conferência → documento oficial → PDF → autorização parcial → sessão.
- **Defeitos achados pelo navegador e corrigidos:** motor XSD fora do rastreamento de `/convenios/**` (R47); constante de módulo cliente em Server Component (R46, 500 no detalhe da solicitação); faltava o aviso comercial D24 nas telas (agora pela mesma decisão do banco).
- **R41:** pool de workers XSD persistentes (wasm 1×, instância nova por validação), 3–14× mais vazão, 23/23 testes do motor, lotes 16/16.
- **Pendências reais:** telas de configuração (R44), exportação assíncrona (R45), E2E de glosa/recurso/pagamento/repasse/coparticipação, Asaas Sandbox, carga ponta a ponta com repasse, menu (branch de UI), homologação com operadora (B5).

### 13/11/2026 — autorização ampla 2: configuração pela interface (R44), E2E financeiro, R45, Sandbox, carga

- **DEV:** 160 linhas; 0159_saas_period_snapshot do #53 aplicada (sha256 eb00a4e3…, `when` 1795036973858), 0144–0158 com hashes iguais aos do #55. Migration TISS nova precisa de `when` maior. Nenhuma DDL nova neste ciclo.
- **R44 resolvido:** telas de configuração, carteirinhas, atendimentos e forma de atendimento na agenda; harness 13/13; E2E com a clínica sintética zerada (`setup-config` só cria clínica, contas, assinatura e habilitação operacional).
- **Financeiro no navegador:** jornada completa validada, 19 de 19 numa única execução de 12,7 min (configuração do zero → agendamento → consulta → guia → lote → glosa → recurso → pagamento → estorno → repasse → coparticipação; mais RBAC, outra clínica, trial e celular).
- **Coparticipação:** conferir (recepção) e confirmar/dispensar (gestão) pela interface; só o confirmado vira recebível (R$ 45,00 sobre R$ 150,00). Sandbox: conta conectada pela interface; checkout real de R$ 45,00 criado no Sandbox (a página do checkout cita 45,00 e não 150,00), coparticipação `charged`, segundo pedido não cria outra cobrança, webhook desta branch habilitado e não interrompido (`sandbox-coparticipacao-conferencia.json`); pagamento exige reCAPTCHA humano.
- **R45 resolvido:** leitura delegada auditada + handler destacado + tela do job; harness 10/10; Preview.
- **Carga (Postgres descartável):** 100, 500 e 1.000 clínicas com o ciclo financeiro inteiro (FINANCIAL=1: 2 guias por clínica, concorrência 8, 5% de falha de armazenamento injetada) — livro = conta (desvio 0) nas três; 1.000 clínicas em 434,6 s (4,6 guias/s), p95: guia emitida 1.090 ms, exportação no XSD 967 ms, repasse 1.075 ms, painel 258 ms; 49 falhas injetadas e as 1.000 exportações concluídas; 16 conexões, 0 locks em espera, 194 MB de RSS. Máquina local com Postgres descartável: medida de capacidade relativa, NÃO é SLA.
- **Defeitos achados e corrigidos:** remarcação virava particular (R50); Preview/DEV sem cron do outbox (R49); transbordo no celular (R48); protocolo do lote alfanumérico travava o recurso (R52); aviso enganoso na cobrança da coparticipação (R53). **Aberto:** React #418 intermitente fora do convênio (R51).
- **Commit final do ciclo:** `6932418c`.

### 13/11/2026 (noite) — 2ª orientação: P10.5 no Sandbox, R51, P2.2, P2.5

- **Estado conferido antes:** `68e23b3e` com CI verde; DEV com 160 linhas (última 0159 do #53); #53 em `3b16386f` (não tocado). Nenhuma migration nova neste ciclo.
- **P10.5 homologada no alcance do Sandbox:** preparo em 12 pontos; lacuna achada e corrigida antes do pagamento (`164a2af0`: baixa e coparticipação andam logo depois do webhook; cron/reconcile como garantia); Pix ficou pendente (Sandbox) → cancelado e link renovado pelo sistema (geração 2 da mesma cobrança); cartão pago pelo fundador → uma baixa, coparticipação paga e auditada; reentrega provada ao vivo.
- **R51:** causa determinística corrigida; variante rara instrumentada (ver risco).
- **P2.2:** concluída e validada no Preview; **P2.5:** regras contratuais feitas, partes externas pendentes.
- **Jornada:** 19 de 19 numa única execução (10,5 min, clínica zerada e2e-hi-config-mwfimbl0), credenciamento registrado pela tela, carteirinha no plano, sem tolerância a erro de página (nenhum React #418); o 1º rerun achou e corrigiu a cobertura sem plano (9975f4fb).
- **Commit final do ciclo:** `9975f4fb`.

### 14/11/2026 — estorno externo (R54), modalidade na agenda (P4.3), importação (P2.7), R55, P6

- **Estado conferido antes:** `30126eff` com CI verde; #53 em `97e2c306` (sem migration nova); DEV com 160 linhas (última a 0159 do #53).
- **R54:** resolvido no código (`1b09267e`); migration 0160 aplicada no DEV com pré-voo 5/5, backup restaurado num descartável (ensaio 4/4), aviso no #53 e pós-voo 7/7 (evidence/tiss-ciclo-2026-11-14-estorno-modalidade-importacao).
- **P4.3** (`e6e91139`) e **P2.7** (`c5841aa1`): concluídas e validadas no Preview pela tela.
- **P2.5** (`7782f55c`): credenciais por operadora e contrato do conector, sem endpoint inventado.
- **R55:** corrigido no teste; **P6:** auditoria dos três caminhos com `dbAdmin` (docs/convenios/auditoria-leituras-privilegiadas.md) e casos novos (pessoa desativada/excluída, trial).
- **P9:** sem mudança de timeout: o arquivo de PDF leva ~3 s isolado e até 23,9 s na suíte completa (limite 90 s); o estouro anterior coincidiu com harness/E2E rodando junto na mesma máquina.
- **CI:** os runs de `e6e91139` em diante **não iniciaram** por faturamento do GitHub Actions; gates locais (typecheck, lint, madge, banco, migrations, observabilidade, registro, inventário, vitest 650/650) verdes, o que não substitui o CI.
- **Harnesses de banco:** 24/24 (13 nas portas originais; 11 com a porta +1000 em cópia temporária porque o Windows passou a reservar a faixa 55417–55516 — ambiente, não código). O de lotes ganhou a prova das duas camadas do teto de 100 guias (serviço MAX_GUIDES desde o P2.5; função do banco chamada direto).
- **Jornada:** 21/21 em 11,8 min no Preview c5841aa1, clínica sintética zerada, desktop e celular, sem tolerância a erro de página; inclui a troca de modalidade pela agenda (P4.3) e a importação por planilha (P2.7).
- **Commit final do ciclo:** `a77e0aea (+ commit do plano)`.


### 14/11/2026 (noite) — retomada do GitHub Actions, composição de migrations, Sentry, ficha do paciente

- **Estado conferido antes:**
  - #55 em `0d2aa4f3`, draft;
  - #53 em `f94248ef`, draft, mergeável; journal até a 0142; a 0159 continua candidata com o mesmo sha256 `eb00a4e3…`;
  - `main` em `5620a098`;
  - DEV com 161 linhas.
- **P0.1/P0.2 — GitHub Actions:**
  - o fundador contratou o GitHub Pro. O token local não lê a cobrança (falta o escopo `user`), então a prova foi
    pela execução: o `0d2aa4f3` reexecutado **iniciou** e terminou verde (CI 43591045113, 15 min 28 s, 25 passos;
    ADR advisory verde);
  - Actions habilitado no repositório (`allowed_actions: all`), repositório privado;
  - nenhum limite ou configuração financeira foi alterado;
  - SHA desta entrega: CI 43648393690 verde (17 min) no `2dbe2359`. O SHA final do ciclo está no fim desta entrada.
- **P0.4 — composição 0159/0160:**
  - guarda automático `src/lib/db/migration-composition.ts` + manifesto da fronteira (0136–0143, 0158–0160) nos
    migradores de produção e de DEV (`e6a8f3b6`);
  - prova com o migrador real em descartável 11/11; vitest 16;
  - DEV só leitura: 11 fixadas com o hash fixado, sentinelas presentes, nenhum bloqueio com as exceções explícitas,
    6 avisos de deriva histórica (R57);
  - matriz #53 × #55 e pré-voo do lançamento em coordenacao-migrations §13; aviso no #53;
  - o ledger de produção **não** foi lido: a consulta só leitura foi negada pelo controle de permissões da sessão.
- **Backup gerenciado (§14):** o token pessoal `sbp_` local é recusado até em `/v1/projects` (401 "Invalid access
  token"): revogado ou expirado. Não confirmado. Meio alternativo: painel do Supabase › Database › Backups, ou token
  novo.
- **P0.5 — Sentry:**
  - trechos de observabilidade do #53 (`68de428c`/`a5984e23`) em `85cfc1c3`, teste 8/8;
  - o bundle do navegador do Preview sai com `environment: "preview"` (`evidence/…/sentry-ambiente-preview.txt`);
  - release e commit vêm do plugin de build na Vercel; `request_id` já é marcado em `capture.ts`.
- **P1.3 — P3.2 aba Convênios na ficha** (`19a0c1de`):
  - componente de servidor do TISS, só leitura, com estados pela decisão do banco;
  - harness de configuração 14/14, unitários 8 + página 6;
  - passo novo na jornada (desktop, celular, médica sem a aba).
- **P1.2 — menu:** sem mudança no `modules.ts`. A branch de UI `ui/otimizacao-ui-final-20261114` não tinha commits
  em 14/11. Inventário de telas, estados, permissões, `data-testid` e divisão de arquivos em
  docs/convenios/handoff-ui.md; entrada pronta em docs/convenios/menu-convenios.md.
- **P1.5 — R54:** procedimento de homologação no Sandbox em docs/convenios/homologacao-r54-sandbox.md, com as 10
  respostas, fontes da documentação do Asaas e mínimo de R$ 5,00. **Não executado**: exige pagamento no checkout
  (reCAPTCHA humano) e autorização do estorno. A cobrança de R$ 45 não foi tocada.
- **P2.1 — operadora:**
  - ações de credencial com permissão antes do banco;
  - auditoria sem segredo; segredo nunca em log, resultado ou erro;
  - gate estático: ninguém decifra a credencial (unitários 7);
  - checklist C1–C10 da conexão em homologacao-operadora §2.1.
- **P12.1 — isolamento de todas as tabelas (concluída):** gate estático no CI e catálogo real 5/5 (41 tabelas, 42
  políticas, inserção cruzada recusada em 41/41 sem linha nascer; 8 recusas vêm dos gatilhos de guarda antes da RLS,
  com a política conferida no catálogo).
- **P2.2 — leituras privilegiadas:** gate permanente no vitest (`privileged-reads-gate.test.ts`); nenhuma leitura
  privilegiada nova no ciclo.
- **R51:**
  - código de cliente da conciliação revisado: nada que divirja entre servidor e navegador;
  - a variante de elemento é compatível com o streaming do shell compartilhado (o agente do #53 viu `$RS`/parentNode
    no dashboard). Responsabilidade principal da UI (handoff §7);
  - continua **aberto**: frequência observada 1 em cerca de 120 navegações; sem nova captura neste ciclo.
- **Gates locais** (estado do `2dbe2359`): todos verdes; vitest 656/656 arquivos, 7.113 testes.
  - Uma rodada sob carga da máquina (a branch de UI rodava `next dev` e uma varredura com Chromium ao mesmo tempo)
    teve 5 arquivos de UI fora do TISS reprovando por tempo, em 1.665 s;
  - os 5 passaram isolados, e a rodada seguinte foi 656/656.
- **Jornada E2E no Preview `2dbe2359`:** rodada 1: 20 passos verdes até a coparticipação (inclusive P4.3, P2.7, glosa, recurso, pagamento parcial, repasse), que caiu no /login porque a sessão em cache tinha envelhecido. O Supabase gira o refresh token; o harness agora grava a sessão renovada ao fechar o contexto, sem mudar asserção. Rodadas 2 e 3: Chromium travado no passo 3 sem memória livre (0,2 GB). **P3.2 não validada no Preview neste ciclo**
- **Harnesses de banco:** não rodados de novo em lote neste ciclo (a máquina estava sem memória); rodados os afetados: configuração 14/14 (com a aba), composição 11/11; demais sem mudança de código no alcance deles desde o 24/24 do ciclo anterior
- **SHA final do ciclo:** (este commit; ver git log).

### 14/11/2026 (fim da noite) a 15/11 (madrugada) — Preview da ficha, backup, pré-voo de produção e concorrência

- **Base:** `1291e8fc` confirmado (local = remoto), CI 43655474850 verde. Final: `4078a474`; CI 43672065842 verde no `4078a474`, com o passo novo da P12.1 em Postgres temporário (5/5); também verdes `2d3c79e6` (43667255805) e `e552a692` (43669520460).
- **Backup do Supabase:** ativado, informado pelo responsável. Sem token novo (orientação); painel inacessível desta
  sessão; leitura do cofre de credenciais negada pelo controle de permissões (não insistido). Matriz de garantias e
  plano de ensaio da restauração gerenciada (projeto novo, só com autorização) em coordenacao-migrations.md §14.
- **P3.2:** jornada r4 no Preview `1291e8fc` com 0,8–1,0 GB livres: 21 etapas verdes (configuração, credenciamento,
  carteirinha, agenda, troca de modalidade, importação, reajuste, permissões, outra clínica, trial, celular, repasse,
  encaixe, guia, aprovação, lote/XML/XSD, glosa/recurso, pagamento parcial/estorno, repasse, coparticipação); a 22ª
  reprovou o rótulo da guia na aba ("Guia 1" × "Consulta 1" da lista) — corrigido. Etapa nova da ficha (teclado,
  outra clínica, vazio, duas carteirinhas com vencida, trial, suspensa). Resultado final: etapas da ficha 2/2 no Preview `e552a692` (teclado, outra clínica 404, vazio, duas carteirinhas com uma vencida, rótulo "Guia de consulta nº", trial, suspensa; desktop, celular, médica sem a aba), depois da jornada r4 com 21 etapas verdes no `1291e8fc`; jornada completa no SHA final pendente (o encaixe é recusado depois das 23h30 pela agenda).
- **Migrations:** o #53 (`10e5d43b`) congela a cauda 0143–0158 do `4d0ed1d5`, idêntica ao HEAD (16 de 16); a 0159
  candidata segue `eb00a4e3`. Cauda inteira fixada no manifesto (18 testes). Pré-voo de produção: o comando antigo
  recusava antes de conectar (journal do #55 sozinho); agora lê o pacote composto, em BEGIN READ ONLY; descartável
  14/14 (16 consultas só SELECT/SET LOCAL, papel sem escrita, 25006 na escrita). Pedido de autorização em §16.
- **Divergências históricas:** 3 CRLF e 3 textuais (catálogo do DEV idêntico ao arquivo), anteriores ao TISS; nada
  corrigido (§15).
- **R54:** pedido curto de autorização; `payWithCreditCard` não serve (o Qoro cria Checkout), o pagamento de teste
  continua humano; mínimo de R$ 5,00 a reconfirmar no pré-voo.
- **UI:** branch de UI com 18 arquivos em comum; sem mudança em Sentry/instrumentação; divisão aceita ("UI entra
  primeiro, #55 rebaseia"); janela de testes pesados aceita pelo agente de UI (23:33–00:10); terminologia decidida pela
  UI e aplicada ("Guia de consulta nº 1", helper `convenios/_lib/guide-label.ts`); `metadata.title` nas 13 telas para o
  gate de títulos da UI; checagem pedida pela UI no Preview `12ab24f6`: `aria-labelledby` íntegro em 10/10 cargas de
  `/equipe`.
- **P14.2:** harness 5/5; lote de harnesses 27/27.
- **P4.6:** regra automática implementada; falta a edição antes da aprovação (D11), que exige migration.
- **Suíte:** vitest completo no `4078a474` **658/658 arquivos, 7.121 testes** (3 ignorados preexistentes), com
  `TISS_XMLLINT_WASM_DIR` (o node_modules do worktree é junção sem o xmllint-wasm; no CI ele vem do package.json).
  Harnesses de Convênios **27/27** em descartável (porta 55541: o Windows reservou 55417–55516).
- **Jornada completa no SHA final:** pendente. O encaixe (etapa 14) é recusado depois de ~23h30 porque a agenda da
  médica sintética não tem mais capacidade (regra correta); as etapas 15–21 (guia, aprovação com a trava nova, lote,
  glosa, pagamento, repasse, coparticipação) rodam no próximo horário de expediente. Cobertas hoje pelos harnesses.

### 15/11/2026 (madrugada, até ~04h40) — P4.6 com a 0161 candidata; mensagem da aprovação concorrente

- **Base:** `6dbc9a57` (só doc; CI 43685155692 verde). Trabalho novo em **commits locais**: a 0161 não está no DEV, e o
  Preview usa o DEV.
- **Recursos:** o agente de UI parou o next dev às 03h45 e liberou a máquina; aqui só Postgres descartável e vitest,
  sem navegador.
- **P4.6 (D11):** 0161 `hi_guide_consulta_overrides` (coluna, CHECK, gatilho `hi_guides_ab_consulta_overrides`,
  grant da coluna), módulo puro `tiss/assembly/consulta-overrides.ts`, serviço `internal/consulta-overrides-service.ts`,
  emissão com `overrides`, ação `updateConsultaFieldsAction` e painel "Dados da consulta" (`_lib/consulta-fields-ui.tsx`).
  Harness novo 9/9.
- **Correção da P14.2:** `messageOf` não tratava o `GuideIssuanceError`; a aprovação concorrente aparecia na tela como
  mensagem genérica. Corrigido (`notReviewedError` em `issuance-common.ts`, rótulos de etapa em
  `guide-status-labels.ts`) e testado.
- **Composição:** `migration-composition-db.ts` contava "161" fixo; agora deriva do journal as migrations do #55 depois
  da fronteira, sem afrouxar (pendentes exatas 0159 → 0160 → 0161; migrador real aplica as três, 162 linhas; pacote
  composto idêntico). 14/14. Pré-voo de produção passa a esperar `pending=26` (§16/§17).
- **Testes:** harnesses de Convênios 27/28 na primeira rodada; o que falhou (composição, contagem fixa) passou 14/14 depois do ajuste; tsc e eslint limpos; vitest
  completo **659/659 arquivos, 7.131 testes** (3 ignorados preexistentes), com `TISS_XMLLINT_WASM_DIR`.

### 15/11/2026 (manhã, até ~09h55) — 0161 no DEV, P4.6 concluída, P14.2 validada na tela

- **Autorização:** o fundador autorizou, de forma condicionada, **só a 0161 e só no DEV**. Production continua NO-GO, e
  o PR #55 continua draft.
- **Ordem cumprida:**
  1. inspeção: identidade do DEV, composição e SQL;
  2. backup;
  3. ensaio por restauração e compatibilidade para trás;
  4. aplicação;
  5. pós-voo;
  6. só então o push.
- **Detalhes da migration:** coordenacao-migrations.md §18.
  - **Pré-voo:** 8/8, duas vezes, com md5 iguais.
  - **Backup:** `pg_dump` às 07h59.
  - **Ensaio:** `hi-0161-restore-rehearsal.ts` 8/8 com o migrador real. Com lock ocupado, o migrador desiste sem
    deixar resto. Nas 9 guias já emitidas do DEV, o gatilho recusa. A reversão reaplica.
  - **Código publicado (`6dbc9a57`):** 26/26 harnesses com a 0161.
  - **Aplicação:** 3,3 s, 0 esperas de lock.
  - **Pós-voo:** 13/13.
  - **Pino:** a 0161 entrou no manifesto.
- **Recursos:** o agente de UI usou a máquina das 08h00 às 08h07 (sonda do Caixa). Nesse intervalo aqui só rodou
  `pg_dump` e leitura de código.
- **Melhorias nesta rodada:**
  - mensagem da aprovação concorrente na redação pedida;
  - texto da guia congelada com o nome real do botão ("Devolver para correção");
  - histórico diz o que mudou ("Dados da consulta ajustados (etapa: …)") em vez de "Para conferir → Para conferir";
  - prova 10 do harness: trial e clínica suspensa.
- **Preview:**
  - jornada **25/25** no `2273f96d` (16,7 min) com as etapas novas da P4.6 e da P14.2;
  - etapa do histórico 1/1 no `c5fce3fa`;
  - capturas na evidência.
- **CI:** verde no `2273f96d` (43711988363) e no `c5fce3fa` (43714907677).
- **Testes locais:**
  - vitest completo **660/660 arquivos, 7.134 testes**;
  - tsc, eslint, madge, arch:db-check, segurança de migrations e inventário limpos.
- **Commits:** `b560b67e`, `9eb86825`, `2273f96d`, `c5fce3fa`.
- **Progresso:** 69/117 (59,0%), com a P4.6 contada.

### 15/11/2026 (tarde) — regressões complementares, D24 nas ações de guia, P6.1 e P6.4, integração com a UI

- **Base:** HEAD `5ed630af`, CI verde (43716333356), DEV 162 linhas com a 0161; P4.6 concluída (decisão do fundador).
- **Coordenação de máquina com a UI:** janela da UI 13h–14h35 (Preview `23d0c648` e `a15891e9`, payout-review);
  aqui, nesse intervalo, só código, testes unitários, typecheck e Postgres descartável. O limite de login por IP
  (10/15 min) estourou do lado da UI às ~14h33: nenhum login aqui antes de ~14h50.
- **Achado de segurança (corrigido):** `reviewGuideAction` e `returnGuideAction` não faziam a checagem comercial (D24);
  o gatilho de `hi_guides` só barra a criação. Com a clínica suspensa, dava para conferir e devolver guia existente.
  Agora o servidor recusa e a tela não oferece ajustar/conferir/aprovar/devolver quando há aviso comercial. Cancelar
  continua permitido (não gera cobrança): **decisão a confirmar pelo fundador**.
- **Acessibilidade do painel "Dados da consulta":** foco ao abrir e ao fechar, recusa escrita com `role="alert"`, dica
  ligada ao campo, `aria-busy`; mensagens em português para código adulterado (antes saía o texto padrão do Zod, em
  inglês) e para acesso desativado (antes "Sua sessão terminou").
- **P6.1:** domínio completado sem migration (vencimento, comprovante privado com leitura auditada, pedido manual e
  resposta da Guia de Consulta, regras C.8). Harness `health-insurance-authorization-db.ts` 12/12; 7 unitários.
- **P6.4:** porta `OperatorConnector`, `ManualAdapter` e seleção do adaptador (8 unitários).
- **UI:** handoff-ui.md §9. Caixa UX-015 é só texto (mesma ação e permissão); no rebase ficam o "hoje" e o `run` da UI;
  19 arquivos em comum; achado de título no `PanelCard` (`<h4>` sob o `<h1>`) para o design system.
- **Backup:** evidência comum com a B1-A do AbacatePay (PITR desligado, cópias diárias visíveis; plano, retenção e
  restauração não verificados). Recuperação do TISS não homologada (coordenacao-migrations.md §19).
- **Contagem "26 etapas" do relatório anterior:** eram 25 testes de navegador (24 da jornada no `2273f96d` + 1 do
  histórico no `c5fce3fa`) e a prova DEV, sem erro de página. Corrigido no R51.
- **Preview:** **12/12** no `a87fbded` numa única execução (4,4 min, 4 logins): prova DEV; axe no painel (0 violações fechado, aberto e no celular), teclado e foco; trial e clínica suspensa no meio da sessão (recusa legível; recarregada, sem ajustar/conferir/aprovar); sessão expirada → "Sua sessão terminou" e /login; código adulterado → mensagem em português; duplo clique e segunda aba (no banco: 1 ajuste, 1 conferência, 1 emissão, revisão 1; a aba desatualizada lê "Esta guia já foi aprovada e emitida (etapa: Aprovada)…" e, atualizada, mostra Aprovada); pendência real (carteirinha vencida) sem conferir; recepção e gestora de outra clínica chamando a server action diretamente → recusadas sem detalhe interno; acesso desativado → mensagem própria e /login; controle positivo (a guia que recebeu todas as recusas seguia com versão 1 e sem ajuste; depois salvou). As rodadas anteriores acharam **2 defeitos** (sessão expirada caía em "Algo deu errado", por duas causas) e **1 ocorrência do R51**
- **CI:** verde em `6de3c14e` (43745643994) e `a87fbded` (43746993053); **vermelha** em `0206d7d1` (43741488707: inventário desatualizado depois da mudança das mensagens do Zod; corrigido em `23886106`). O HEAD final (só documentação e evidência) tem a CI acompanhada no PR
- **Achados das rodadas no Preview (corrigidos e provados):**
  - sessão expirada ao salvar caía em "Algo deu errado" por duas causas: (1) o `requireUser()` da página lançava antes
    do `redirect('/login')` do layout (agora `getCurrentUser()` + redirect em `conveniosAccess`); (2) sem cookie, o
    `middleware.ts` redireciona o POST da server action com 307 e o cliente do Next lança (agora o runner de Convênios
    confere a sessão e leva ao login, ou diz que não deu para confirmar). O middleware é plataforma e não foi alterado:
    proposta registrada para o fundador, com revisão de segurança;
  - axe: só o contraste do selo âmbar do design system (4,44:1), já resolvido pelo token novo da UI.
- **R51:** 1 ocorrência do #418 (variante HTML) na guia, no teste de trial; repetição limpa. Continua aberto.
- **P12.2 (parte possível sem a P1.12):** guarda estática `actions-gate.test.ts` (40 actions passam pelo portão; uma
  exceção listada, a indicação clínica da SP/SADT, que é da médica).
- **Testes locais:** vitest completo 663/663 arquivos (7.156 testes) na árvore `49298a05`; depois, subconjunto de
  Convênios 84/84 (1.002 testes) e os unitários de cada correção; tsc, eslint, madge, arch:db-check, migrations e
  inventário limpos.
- **Commits:** `63d26944`, `57e61c91`, `e8106968`, `49298a05`, `0206d7d1`, `22105cc5`, `23886106`, `6de3c14e`,
  `a87fbded` e o de documentação.
- **Progresso:** **71 de 117 (60,7%)**, faltam 46 (P6.1 e P6.4 entraram)

### 15/11/2026 (noite) — matriz I.2, candidata 0162, cancelamento, middleware e D24 (sem carga pesada)

- **Base:** HEAD `50319d2f`, CI verde (43750195358), PR #55 draft, DEV 162 (última 0161). Production NO-GO.
- **Máquina:** reservada ao AbacatePay (TISS e UI pausados pelo titular). A janela do AbacatePay estava parada por
  capacidade (precisa de 4 GiB livres; havia 0,4–1,2 GiB). Neste ciclo, nada de Chromium, Playwright, servidor Next,
  build, suíte completa ou Postgres. O que rodou:
  - uma sonda só leitura no DEV (contagens, sem dado pessoal);
  - 3 arquivos de unitários em série (23/23);
  - um `tsc` restrito ao harness novo e ao `premium-access`.
- **P1.12 (preparação, não concluída):**
  - matriz completa por operação em `docs/convenios/matriz-permissoes-i2.md`: estado de hoje, códigos e pacotes,
    escopo, valores, auditoria, D24, risco, defesa em profundidade, compatibilidade, testes e 8 decisões.
    - Achado de hoje: a recepção **já vê valores** em Convênios (tem `view:financial` pelo papel).
    - Achado de hoje: o financeiro **gerencia o cadastro e as credenciais da operadora** (`manage:financial`).
  - candidata 0162 fora do journal (`docs/convenios/migrations/`), só de inserções;
  - harness `health-insurance-permission-matrix-db.ts` (12 provas) escrito, **não executado**;
  - pedido com os 15 pré-requisitos no §20 da coordenação.
- **P12.2:** continua parcial.
  - Exceção da indicação clínica: controles próprios completos; faltava o D24.
  - A aprovação não grava linha própria em `audit_events` (lacuna anotada).
- **Achados D24 (corrigidos):**
  - `setClinicalIndicationInTx` não recusava com a assinatura parada. Agora recusa, como o ajuste da Consulta. Prova
    nova no `health-insurance-sadt-db.ts`, execução pendente.
  - A negativa comercial não deixava rastro. Agora emite a métrica `premium.denied`: estrutural, uma vez por
    negativa; `denial-signal.test.ts` com 6 testes.
- **Cancelamento com a clínica suspensa:** parecer em handoff-ui.md §10.2 (14 perguntas, verificado no banco).
  Recomendação: manter. Pontos (a) repasse e (b) D-6 para o fundador. Nada alterado.
- **Middleware (S-02):** diagnóstico único com a UI em handoff-ui.md §10.3 (causa no Next 15.5.28, alternativas A/B/C,
  riscos, testes, PR separado da plataforma). Não alterado.
- **Habilitação do módulo:** conferir, aprovar e lotes não olham o interruptor (só a geração de guia). Para decisão;
  nada alterado.
- **Acessibilidade e R51:** sem mudança. Leitor de tela não testado; contraste corrigido pela UI (A-01), sem segunda
  correção aqui. R51 aberto.
- **Não feito (fora da autorização ou da máquina):** aplicar a 0162; P6.3, P6.6, P7.5, P8.6, P13.6, P12.6; Preview; R54;
  pré-voo de produção; rebase com a UI.
- **Progresso:** **71 de 117 (60,7%)**, faltam 46 (nenhuma tarefa nova cumpriu critério)

### 15/11/2026 (noite, 2ª rodada) — provas de banco no Actions, interruptor do módulo, auditoria da aprovação

- **Base:** HEAD `878a01eb`, CI 43767366322 verde, DEV 162 (0161), 71/117. Production NO-GO; PR #55 draft.
- **Infraestrutura (decisão definitiva do fundador):** o notebook não roda Docker, Postgres, build nem suíte completa.
  Job novo `.github/workflows/convenios-synthetic-db.yml` com estas garantias:
  - Postgres descartável dentro do runner, dados sintéticos;
  - sem `secrets`/`vars`, `contents: read`, token retirado do git antes da instalação;
  - sem artefato, sem banco compartilhado, sem chamada externa;
  - `push` com filtro de caminhos, então push só de documentação não gasta minutos.
- **Execuções:**
  - 43773951874 (`3c9814ce`): CI vermelha por variável duplicada no harness de SP/SADT; o job sintético parou no
    teto de assentos dos planos 2026;
  - 43774430786 (`fb9b0d75`): **0162 12/12, repasse 13/13**; SP/SADT não iniciou (o `--import` em `NODE_OPTIONS`
    quebrava o pnpm). CI 43774438230 verde;
  - **43775580281 (`7dee0df8`): 0162 12/12, SP/SADT 12/12, repasse 13/13, interruptor 4/4. CI 43775585944 verde
    (667 arquivos, 7.185 testes, 3 SKIPs preexistentes).**
- **D24 em SP/SADT, validado em banco (prova 11):**
  - ativa grava;
  - trial e suspensão no meio da sessão recusam sem tocar na solicitação;
  - outra clínica e id inexistente: "inexistente nesta clínica";
  - clínica adulterada: a consulta comercial recusa (42501);
  - concorrência: uma grava, a outra recebe "recarregue";
  - regularizada, grava.
  - Na action: sessão expirada, acesso desativado, permissão por tipo de solicitante, outra clínica e recusa comercial
    (5 unitários).
- **`premium.denied`:**
  - a falha da emissão não muda a decisão nem a mensagem;
  - motivo desconhecido vira o genérico (cardinalidade fechada: 3 recursos × motivos fixos × 2 origens);
  - 8 unitários.
  - Telemetria, não auditoria: a trilha auditável da tentativa negada exigiria escrita fora da transação, o que pede
    revisão de segurança (proposta, nada feito).
- **Interruptor do módulo:** `assertConveniosOperableTx` (D24 primeiro, depois o módulo) nas operações da classe A.
  - Classes B e C sem mudança.
  - Em segundo plano o fim é terminal: a exportação vira `module_disabled`; a troca de modalidade deixa a cobertura
    pendente.
  - Parecer: `docs/convenios/modulo-desligado.md`. A política global de habilitação não mudou.
- **Cancelamento com repasse (prova 13 do repasse, comportamento atual medido sem mudar contrato):**
  - sem repasse → elegível R$ 0,00;
  - autorizado → a obrigação continua devida e o excesso aparece negativo, sem compensação nem nova autorização;
  - pago → o pagamento fica registrado, nada é estornado;
  - nenhum recebível, livro ou caixa é tocado.
  - Proposta pendente: confirmação explícita e pendência de revisão humana.
- **Auditoria da aprovação:** `health_insurance.guide.approved` na mesma transação da emissão (sem registro, sem
  aprovação), só com identificadores e o hash do snapshot. A corrida já é serializada; 2 unitários.
- **S-02:** pacote de testes para a plataforma em `docs/convenios/handoff-s02-middleware-testes.md`. O middleware não
  mudou.
- **Matriz:** D-3 revisto (médica com acesso por posse em vez de perder carteirinha e cobertura); D-5 com regra de
  transição (via de assinatura sem valores antes de tirar o PDF da recepção); D-6 respondido pelo fundador.
- **UI (diff só leitura `2a6c54f8`):** a branch da UI mexe na **página** de Equipe, não no diálogo de permissões.
  Correção do que estava escrito.
- **Plano:** P8.6 concluída (XML SP/SADT do fluxo real validado no XSD oficial, prova 1b no Actions).
  - P6.3: e2e só no Preview.
  - P6.6: depende da P12.6.
  - P7.5: falta a substituição.
  - P12.6: parcial.
  - P13.6: bloqueio externo.
  - P1.12 e P12.2: parciais.
- **Progresso:** **72 de 117 (61,5%)**, faltam 45.

### 16/11/2026 — pós-validação da 0162: decisões, segurança financeira e tarefas independentes

- **Base:** `c62ee5b0`. Commits: `48dccbf5` (provas sintéticas; CI vermelha por inventário desatualizado, job
  sintético com a prova 7 da candidata falhando por defeito do harness) e `b1595fae` (código e documentos).
- **CI do `b1595fae` (43789296999), verde:**
  - 670 arquivos, 7.222 testes aprovados;
  - 3 SKIPs históricos do corpus;
  - E2E público: 8 aprovados e 2 SKIPs históricos (Turnstile, iguais aos da 43775585944);
  - ADR advisory 43789297011 verde.
- **Job sintético (43789292567), verde:**
  - gatilhos do módulo 9/9;
  - repasse 14/14;
  - 0162 12/12, SP/SADT 12/12 e interruptor 4/4.
- **Notebook:** só testes unitários dirigidos em série, typecheck restrito por tsconfig, ESLint, inventário e
  `check:observability`. Nenhum Docker, Postgres, build ou navegador.
- **Matriz I.2 (P1.12):** proposta final D-1 a D-8 (matriz §10), com:
  - para cada item: escolha, impacto por papel, risco, dependência, testes e a decisão pedida;
  - D-4 revisto: valores ocultos por padrão no escopo próprio;
  - D-5: transição em 3 fases.
  Nenhuma escolha recomendada muda a 0162. O pedido curto da aplicação no DEV está no §22 da coordenação.
  **0162 DEV APPLICATION — NOT AUTHORIZED.**
- **Cancelamento com repasse:** contrato da revisão humana em 14 pontos (`cancelamento-repasse-contrato.md`). Prova
  14 do repasse:
  - a mesma chave não duplica o pagamento;
  - acima do autorizado, cancelar repasse com pagamento e ajuste que negativa o autorizado: recusados, sem movimento;
  - **lacuna medida:** com chave nova, o saldo autorizado de guia cancelada ainda é pago (R$ 40,00 → R$ 30,00
    devidos);
  - nenhum livro, recebível ou caixa tocado.
  Nada implementado: exige migration e decisão.
- **Respostas de operadora:** Consulta × SP/SADT nos 9 critérios (modulo-desligado §6). Regra proposta: as duas como
  preservação, com 4 travas. Classe C sem mudança no código.
- **Gatilhos do módulo:** candidata **sem número** (`docs/convenios/migrations/hi_module_switch_guard.candidate.sql`),
  só a classe A. Prova sintética 9/9:
  - recusa por caminho direto, sem mudar nada;
  - recuperação e preservação passam;
  - comercial primeiro;
  - restauração e backfill;
  - reversão.
  Não aplicada; fora da 0162.
- **Auditoria da aprovação:** a gravação acontece na transição efetiva `reviewed → approved`, que no domínio é a emissão
  (caminho único). Não grava numa segunda chamada.
- **P6.3 (fatia 1):**
  - telas de fila e detalhe;
  - action da resposta da Consulta;
  - 19 testes;
  - e2e e fixture preparados e **não executados** (sem navegador remoto autorizado).
  Faltam o comprovante e o e2e.
- **P6.6:** cálculo puro dos alertas, com 17 testes; corrigido um defeito de data malformada. A entrega depende do cron.
- **P12.6:** 8 buscas salvas de Convênios conferidas pelo gate. O cron depende de decisão: `vercel.json` ou dentro do
  `financial-reconcile`.
- **P7.5:** estudo sobre o XSD (`cancelaGuia`) e a Tabela 46. Lacuna do recibo de cancelamento registrada; nada
  inventado.
- **Fixture E2E:** comando desconhecido não cai mais no `cleanup`.
- **UI:** #56 em `a1d64d11`, com 9 conflitos reais (8 + o inventário gerado). A regra da glosa no saldo parcial é
  reconferida.
- **Progresso:** **72 de 117 (61,5%)**, faltam 45. Nenhuma tarefa nova fechou o critério.
