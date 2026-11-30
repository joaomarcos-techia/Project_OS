# Regressão E2E final de Convênios no código integrado (#55 sobre a `main` `dc094dcf`) — 29–30/11/2026

**Onde rodou:**
- Preview automático do `62fc7161` (`project-a0f4f2hf3…`, mesmo código de runtime do head; os commits depois só mudam testes e documentos) e, até a correção de fuso, o do `287b251f`;
- Previews DEDICADOS para a S2, com o perfil TISS ligado só neles e sem `ACTIVATED_AT`: o do `637b1ce8` (`dpl_GRE8…`) e, depois da correção da S2, o do `4f54a930` (`project-d4m7n4q75…`).

Tudo contra o DEV, com a 0171/0172 aplicadas a partir de 02:19 UTC. Os dados são sintéticos: clínicas `e2e-hi-*`, fixtures `hi-dev-e2e-fixture.ts`. O Playwright rodou local, com um worker; o limite de logins por IP (10 em 15 min) ditou o ritmo.

| Spec | Resultado | Observação |
| --- | --- | --- |
| `convenios-config-preview` (R44, jornada inteira) | **26/26** (clínica zerada `e2e-hi-config-mx2otmmp`, marca RG30A, 17,4 min) | configurar do zero → cadastro, carteirinha → agenda convênio → cobertura com coparticipação → encaixe → consulta → guia → conferência com duas aprovações simultâneas → revisão 2 → lote → XML/XSD → envio → protocolo → glosa → contestação → recurso → pagamento parcial → estorno → demonstrativo repetido recusado → repasse 40% → coparticipação → ficha do paciente → histórico; médica, outra clínica, trial e celular |
| `convenios-sadt-preview` | **10/10** (fase 1 8/8, fase 2 2/2) | recepção, médica solicitante, outra médica, financeiro, outra clínica, sem sessão, gestora; XML no XSD, PDF, lote, protocolo |
| `convenios-i2-preview` (matriz por papel) | **13/13** (9 + D-5 4/4 na fase 3) | dona, gestora, recepção, financeiro, duas médicas, sem permissão, desativada, outra clínica; conferido pela resposta do servidor |
| `convenios-p84-consultorio-preview` | **5/5** (com sessões de hoje, 30/11) | consultório do #56 e a faixa da agenda |
| `convenios-authorizations-preview` | **4/5** | o 5º (celular + axe) caiu no login pelo limite de IP; ver abaixo |
| `convenios-reports-preview` | **5/5** (o 5º repetido numa janela livre do limitador) | asserção corrigida: a clínica `e2e-hi-sadt` acumula guias entre execuções (3 × R$ 270,00 = R$ 810,00 conferido) |
| `convenios-s2-inatividade-preview` (dedicado) | **3/3**, no `637b1ce8` e de novo no `4f54a930` | rodado em sequência, o 3º falha sempre do mesmo jeito: é o 4º login seguido da mesma conta, cerca de 1 min depois do bloqueio do 2º, e a tela de login cai na tela de erro genérica. Isolado, passa. O servidor não registrou erro, e o encerramento do bloqueio é `scope: local`. Fica como resíduo baixo e inconclusivo; a falha é fechada (a pessoa não entra) |
| `convenios-s2-rascunho-preview` (dedicado) | R1, R2 e R3 ok; **R4: o pendente chegou ao servidor** (`row_version` 2, lido no DEV), mas a aba do editor chega ao login sem `reason`; R5 (outra clínica: tela 404 e a API com o token dela devolve 0 linhas) e R6 (sessão revogada: refresh token recusado, cookies antigos não reabrem o shell) ok, repetidos com o R1 numa janela livre | **o R2 achou um defeito da S2**: o guarda contava a rolagem do layout e o ponteiro parado como atividade, e o aviso não saía (corrigido no `bfc442fa`, teste novo falha no guarda antigo). Com a correção, a aba sem digitação bloqueia primeiro, e a do editor vai ao login pela sessão encerrada, sem a mensagem do motivo (resíduo de UX, registrado) |
| `convenios-p113-interruptor-preview` (admin com TOTP) | **4/4** | seletor ajustado: a tela de MFA integrada chama o botão de "Confirmar"; com a 0172 no DEV, as duas trilhas registram (o console grava pelo dono) |

**Defeitos de produto achados e corrigidos:** (1) S2, acima. (2) a faixa "Convênios de hoje" e `/convenios/atendimentos` cortavam o "hoje" à meia-noite UTC; das 21h às 24h em Brasília os atendimentos do dia sumiam (`62fc7161`, fuso da clínica). Reproduzido às 22:5x locais; depois da correção, o consultório 5/5.

**Correções de teste (não de produto):**
- a jornada R44 no fim do mês (`slotFor` sem candidato diferente de `slotFor(0)`);
- o relatório numa clínica reaproveitada;
- duas falhas de parametrização minha: a fase D-5 e a marca `E2E_RUN` do processo principal × a do worker.

Também ficaram três falhas que dependem do relógio e não do código: encaixe às 23h40, sem capacidade restante no dia; encaixe depois da meia-noite, quando o atendimento do dia seguinte virou "hoje"; e sessões de "hoje" da fixture depois da virada. Por isso a jornada foi refeita inteira dentro de um mesmo dia.

**Não repetidos no código final:** `guide-states` (13), `batch-async` (2), `i2-overrides` (3), `copay-sandbox` (2, Asaas Sandbox), `p47` (3/3 em 29/11 no `0f147671`, já integrado), `s3-s4` (5/5 no `b96a072a`) e `r42` (2/2 no `c419737d`). S3/S4 e R42 continuam valendo porque nenhum arquivo de autenticação, login, redefinição, convite ou shell mudou desde esses SHAs.
