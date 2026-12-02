# Piloto de Convênios com o cliente real: preparação (NÃO executado)

**Estado (01/12/2026):** **PILOT CLINIC: WAITING FOR CLIENT ACCEPTANCE.** O fundador vai conversar diretamente com o
único cliente real que pode participar e convidá-lo para conhecer a interface e os testes controlados de Convênios.
O agente **não** contata o cliente, **não** escolhe a clínica e **não** ativa nada.

Este repositório é **público**: nome, id, slug, usuários, pacientes e prints da clínica real **nunca** entram aqui. A
identificação fica na evidência privada do fundador; aqui só a data e a referência.

## 1. O que o fundador informou

- Das clínicas que hoje passam no portão comercial de Convênios, **uma** é cliente real; as **outras duas** são
  ambientes de teste sob controle do fundador. **Ambiente de teste não é clínica piloto real** (critério da P15.8).
- O convite será feito pelo fundador. Sem resposta do cliente, nada avança.

## 2. Checklist de participação (preencher no dia, fora do repositório)

| # | Item | Como conferir | Regra |
| --- | --- | --- | --- |
| 1 | Aceite do cliente | registro do fundador (data, forma, quem aceitou) | participação voluntária; sem aceite, não há piloto |
| 2 | Escopo combinado | uma clínica; Convênios em modo de ensaio; envio **manual**; sem faturamento real | por escrito ao cliente |
| 3 | Contratação compatível | `qoro_premium_denial_for(<clínica>, 'health_insurance')` = nulo (monitor com `--clinic`, campo `pilot.premiumDenial`) | **nunca** alterar plano, assinatura ou cobrança para passar; nada de assinatura fictícia. Se não passar: não ativa, ou o fundador aprova por escrito um enquadramento de piloto que não seja liberação comercial indevida (decisão dele, não do agente) |
| 4 | Usuários e papéis | quem vai operar Convênios, pelo papel da matriz I.2 (owner, gestor, recepção, financeiro, profissional) | só quem o cliente indicar |
| 5 | Aviso de CPF publicado | PR #82 (mesclado em `3badb85f`) **na Production** e a Política corrigida (landing_page #8) publicada | sem os dois: nenhum CPF de usuário real é registrado e o perfil de segurança TISS fica desligado |
| 6 | S6-A | profissional pelo conselho, número e UF; sem conselho, CPF pelo formulário com o aviso; unicidade por clínica | a tela mostra quem falta |
| 7 | S9 | E1 e E4 aprovadas; E5 condicional; limites de expansão | a ativação não libera as condições |
| 8 | Operadora | cadastrada **sem credencial de webservice**; envio manual pela clínica no portal da operadora | `PRODUCTION_HOMOLOGATIONS` vazio; monitor sem `connector_send` nem `webservice_credential` |
| 9 | Dados | primeira rodada só com **paciente e guia de ensaio** marcados pela clínica como teste; nenhum prontuário real como exemplo | sem envio; nenhum print com dado clínico |
| 10 | Bloqueio de faturamento real | guia de ensaio não é enviada nem cobrada | faturamento real exige GO próprio |
| 11 | Auditoria | `super_admin_actions` com motivo e estado anterior/posterior; trilha da clínica | conferida em T0 + 15 min |
| 12 | Monitoramento | `monitoramento-p15-9.md`: monitor do banco, logs da Vercel, Sentry (token pessoal, só leitura) | D1–D7 a partir de T0 |
| 13 | Reversão | desligar a clínica e, se for a única, a disponibilidade; nada é apagado | `ativacao-piloto-p15-8.md` §6 |

## 2.1 Elegibilidade comercial, sem atalho (02/12/2026)

A clínica piloto só é ligada se passar no portão comercial **por conta própria**: conta `active`, plano com
Convênios e `qoro_premium_denial_for(<clínica>, 'health_insurance')` nulo. Se não passar:

1. o fundador combina com o cliente a regularização pelo caminho normal de cobrança da plataforma;
2. a conta volta a `active` pelo fluxo normal (pagamento confirmado pelo provedor); nada é alterado à mão;
3. o agente relê o portão, só leitura, antes do GO de ativação;
4. se a recusa passar a ser de plano, a troca é decisão do fundador com o cliente.

Nunca: alterar assinatura, simular pagamento, forçar o direito ao módulo ou usar clínica de teste como piloto real.
A situação de cada clínica fica fora deste repositório público.

## 3. Quando houver GO (os 15 passos do fundador)

| # | Passo | Onde |
| --- | --- | --- |
| 1 | Confirmar a clínica correta (a indicada pelo fundador, não inferida) | §2 item 1; evidência privada |
| 2 | Confirmar a participação autorizada | §2 item 1 |
| 3 | Confirmar contrato e plano | §2 item 3 (só leitura) |
| 4 | Confirmar o aviso de privacidade publicado | §2 item 5 |
| 5 | Confirmar as condições de segurança (S6-A, S9, monitor verde) | §2 itens 6–7; `ativacao-piloto-p15-8.md` §2 |
| 6 | Confirmar o bloqueio do intercâmbio externo | §2 item 8 |
| 7 | TOTP: código novo a cada mudança (o mesmo código é recusado) | `ativacao-piloto-p15-8.md` §0 |
| 8 | Justificativa com a referência da autorização | §3 do procedimento |
| 9 | Ligar só a clínica indicada (a disponibilidade global está ligada desde 02/12 04:20:39Z) | console › clínica › Convênios |
| 10 | Confirmar a auditoria | §2 item 11 |
| 11 | Confirmar o acesso na piloto (por papel) | procedimento §4 |
| 12 | Confirmar o isolamento (nenhuma outra clínica ligada) | monitor `clinicsEnabledOtherThanPilot = 0` |
| 13 | Confirmar a ausência de transmissão real | monitor sem `connector_send`; envio só manual |
| 14 | Registrar o início do piloto (T0) | `ativacao-piloto-p15-8.md` §8 e evidência privada |
| 15 | Registrar o procedimento de reversão | `ativacao-piloto-p15-8.md` §6 |

**P15.8: PARTIAL — PILOT NOT ACTIVATED.** **P15.9: NOT STARTED** (os 7 dias começam no T0, o `enabled_at` da clínica
piloto, não no convite nem na disponibilidade global; com o cron do PR #90 publicado, cada dia fica registrado em
`system_metrics_daily`). Faturamento pelo portal: `guia-operacional-piloto-portal.md`.

## 4. Demonstração da interface antes do aceite

Roteiro em `demonstracao-interface.md`. As telas de Convênios só são mostradas no ambiente sintético (Preview com o
banco DEV); na Production nenhuma clínica tem Convênios e isso não muda para a demonstração.
