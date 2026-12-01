# Demonstração da interface para o cliente do piloto (roteiro)

Objetivo: colher do cliente impressões sobre **clareza, facilidade de uso, ordem das tarefas e problemas concretos**,
antes de qualquer ativação. Quem conduz é o fundador; o agente não contata o cliente.

## 1. O que é verdade hoje (não prometer além disto)

| Tema | Estado real | Fonte |
| --- | --- | --- |
| Casca nova (menu lateral agrupado, item ativo, carregamento por item, gaveta no celular, movimento reduzido) | na Production desde a integração de 29/11 (#56), com testes e fotos | `docs/ui/PLANO-FINALIZACAO-REDESIGN-QORO.md` (UI-1.x) |
| Datas no fuso da clínica (agenda, idade, auditoria, PDF, rodapé do login) | feito, com testes | idem (UI-2.x) |
| Configurações (12 subpáginas) | auditoria visual sem defeito de layout em 1440 e 390 | idem (UI-4.3) |
| Console admin | tokens novos; páginas internas não vistas logadas | idem (UI-4.2) |
| Demais telas | **auditadas por código; navegador "NOT TESTED"** na matriz; rotas comerciais prioritárias PARTIAL | `docs/quality/auditoria-ui-comercial-2026-11-30.md` |
| Erro de hidratação (#418) | não reproduzido; não declarado resolvido | plano de UI §11 |
| Convênios | publicado e **desligado** para todas as clínicas; telas só no ambiente sintético | `publicacao-pr80-20261201.md` |

Não dizer: "todas as telas foram redesenhadas", "Convênios está disponível", "integra com as operadoras", "envia guias
sozinho". Dizer: "a interface foi reorganizada e estamos validando com clientes", "Convênios está em teste controlado;
o envio às operadoras é pelo portal delas", "a homologação com operadoras ainda não foi feita".

## 2. Ambientes

| Parte | Onde | Por quê |
| --- | --- | --- |
| App geral (painel, agenda, consultório, assinatura, menus) | Production, numa das **clínicas de teste do fundador**, conferindo antes que ela não tenha dado de paciente real | é o build real que o cliente usará |
| Telas de Convênios | Preview da `main` com o **banco DEV**, na clínica sintética dos E2E de Convênios | na Production nenhuma clínica tem Convênios ligado e isso não muda para a demonstração |
| Forma | o fundador compartilha a própria tela | o cliente não recebe acesso ao Preview nem credencial de teste |

Credenciais de teste e URLs do Preview ficam fora do repositório (pacote E2E). Antes de usar as contas sintéticas do
DEV: as fixtures de Convênios trocam senhas (`setup-p75`, `setup-p84`); rodar as fixtures antes, nunca durante.

## 3. Roteiro (30–40 min)

| # | Tela | Mostrar | Perguntar |
| --- | --- | --- | --- |
| 1 | Login e painel (`/dashboard`) | entrada, resumo do dia, aviso de avaliação quando houver | "O que você procuraria primeiro aqui?" |
| 2 | Menu lateral | grupos, item ativo, recolher; no celular, a gaveta | "Algum item está num lugar estranho?" |
| 3 | Agenda (`/agenda`) | marcar, remarcar, lista de espera | "Quantos cliques você espera para marcar?" |
| 4 | Consultório (`/consultorio`) | quadro do dia, abrir atendimento | "A ordem das etapas bate com a sua rotina?" |
| 5 | Pacientes (`/pacientes`) | cadastro (CPF obrigatório, cifrado), busca | "Falta algum campo? Algum sobra?" |
| 6 | Assinatura (`/configuracoes/assinatura`) | plano, mensalidades, histórico | "Está claro o que você paga e quando?" |
| 7 | Celular (390 px) | painel, agenda e consultório | "Você usaria no celular? Onde trava?" |
| 8 | Convênios (Preview DEV) | visão geral, configuração (prestador, operadora, perfil TISS e o **aviso de CPF**), carteirinhas, autorizações, guias, lotes (exportar XML, envio manual), conciliação e glosa | "Essa sequência é a do seu faturamento? O que você faz fora do sistema hoje?" |

## 4. Registro do retorno (fora do repositório)

Para cada achado: tela, o que o cliente tentou fazer, o que esperava, o que aconteceu e a gravidade (impede, atrasa
ou incomoda). Sem nome de paciente e sem print com dado clínico. O que virar tarefa entra no repositório só como
descrição técnica, sem identificar o cliente.
