# Rodada de 01/12/2026 (noite): Política, aviso às clínicas, B6, Resend, Sentry e piloto

Ordem: "GO MESTRE — DECISÕES FINAIS DE PRIVACIDADE, B6 E ESTABILIZAÇÃO". **Não autorizados e não feitos:** migration
nova na Production, ativação de Convênios, envio a operadora, descarte de dados reais, chave Resend nova, uso da chave
Resend da Production no DEV, deploy do app por documentação, gasto novo. Evidência: `evidence/local-2026-12-01/politica-b6/`.

## 1. Estado conferido (17:56–18:15Z)

| Item | Estado |
| --- | --- |
| `app.qoro.dev` | `dpl_3KCRak7koz9iHKMYYQZNEtLkZj4Y` (`37fa6dbf`), sem mudança nesta rodada |
| `main` do app | `f9fc689c` no início (merge do #76 pelo fundador às 16:23:11Z, com a 0175); `645e1371` depois do merge do #86. **Não promover a `main`**: ela traz o código do #76, que tem gate próprio |
| Ledger da Production | **176** (até 0175). A 0175 (`receipt_url` em `billing_gateway.event_inbox`) foi aplicada **fora desta rodada**, pela frente do AbacatePay (`docs/decoupling/asaas-to-abacatepay/ABACATEPAY-SaaS-GO-NO-GO-FINAL.md`). É aditiva (coluna anulável, CHECK e gatilho de imutabilidade que passa a comparar a coluna) e compatível com o `37fa6dbf`, que não a escreve |
| TISS | `platform_settings` vazio (interruptor desligado); 0 clínicas com Convênios; 0 guias; 0 documentos de usuário |
| Clínicas na Production | 6: 3 `active`, 1 `trial`, 1 `suspended_readonly`, 1 `cancelled`; 5 com usuário ativo; 7 usuários ativos (5 owners) |
| Comunicados no app | nenhum ativo |

## 2. Política de Privacidade (landing_page #8)

| Item | Valor |
| --- | --- |
| Head revisado | `7263c370` (commits `c32af16e` e `7263c37`); checks verdes (Vercel, Snyk, Semgrep); `CLEAN` |
| Correções da rodada | `updated.iso` 2026-10-20 → 2026-12-01 (o `<time>` e o `lastmod` do sitemap ficavam com a data antiga); AbacatePay na seção 6 e na página de segurança (a mensalidade é processada por ela, como Preços já dizia; a Qoro envia só referências da assinatura e do plano) |
| Conferência contra o código | CPF do paciente cifrado com chave derivada por clínica (`encryptForTenant`) e obrigatório no cadastro (`CreatePatientSchema`); CPF/CNPJ do titular da cobrança coletado no cadastro e enviado ao Asaas; HMAC só para busca e duplicidade |
| Merge | **18:03:59Z**, `1fc8d560` |
| Publicação | automática (`autoAssignCustomDomains=true` no projeto da landing): `qoro.dev` → `dpl_FtQvNCKraVqiASoykSgxvPHoY34M`, pronto às **18:04:10Z** |
| Conteúdo servido (18:05Z e 18:15Z) | `qoro.dev` e `www.qoro.dev` 200; data "1º de dezembro de 2026"; "armazenado com hash" ausente; CPF cifrado com HMAC que "não o torna anônimo"; CPF da equipe só nos dois casos, com conselho, número e UF para o profissional; CPF do paciente obrigatório; AbacatePay; seção 12 intacta; sitemap com 2026-12-01; cache `HIT` já com o texto novo (`max-age=0, must-revalidate`) |
| Reversão | promover `dpl_Avda9Lf4tYFZ9QUuAdYFNzrjPWgi` (`7500c18e`) no projeto da landing |

**PRIVACY POLICY PUBLICATION: PASS.** A base legal do tratamento novo (CPF de usuário TISS) não foi acrescentada à
tabela da seção 4: é questão da revisão jurídica (B6), e a ordem veda conclusão jurídica sem fundamento.

## 3. Aviso às clínicas (seção 12 da Política)

A seção 12 promete aviso de alterações relevantes **por e-mail e por notificação na Plataforma**, com 15 dias de
antecedência. Classificação adotada pelo fundador:

- **Correções factuais, publicadas na hora:** cifra × HMAC, escopo do CPF da equipe, CPF do paciente obrigatório,
  AbacatePay. Descrevem o que o sistema já fazia.
- **Tratamento novo, com 15 dias:** CPF de usuários TISS sem registro em conselho. Só começa 15 dias depois do aviso
  entregue, e em cada clínica só com Convênios contratado e liberado.

**Canais e por que esta rodada não os executou sozinha:**

| Canal | Mecanismo | Estado |
| --- | --- | --- |
| Notificação na Plataforma | `/admin/config` › comunicado global (`publishAnnouncementAction`: pop-up exibido uma vez a cada usuário de todas as clínicas; título até 120, mensagem até 280 caracteres; auditado em `super_admin_actions`) | **a publicar pelo fundador**: exige a sessão de super admin com TOTP. Gerar o código a partir do segredo do banco seria contornar o TOTP |
| E-mail | não há envio administrativo em massa no app; a chave Resend da Production é `sensitive` na Vercel e não deve sair dela; o Gmail não está conectado nesta sessão | **a enviar pelo fundador** aos responsáveis das 6 clínicas (5 com usuário ativo e a cancelada, cujos dados seguem guardados). A lista fica fora do repositório |

**Texto do comunicado no app (nível `info`; expiração sugerida: 17/12/2026).** Ajustado em 02/12, depois que a
disponibilidade de Convênios foi ligada (`verificacao-ativacao-20261202.md`): "ainda não está disponível" deixou de ser
exato.

> **Atualizamos a Política de Privacidade**
>
> Corrigimos a descrição da proteção do CPF (guardado cifrado) e informamos quais usuários poderão precisar informar
> CPF no módulo de Convênios, em fase piloto e liberado clínica a clínica. Nada muda no seu uso hoje. Política completa
> em qoro.dev/politica-de-privacidade

**Texto do e-mail.** Assunto: "Atualização da Política de Privacidade do Qoro".

> Olá, [nome],
>
> Atualizamos hoje, 1º de dezembro de 2026, a Política de Privacidade do Qoro (qoro.dev/politica-de-privacidade).
> Como a própria Política prevê, avisamos por e-mail e no aplicativo sempre que há uma mudança relevante.
>
> O que mudou:
>
> 1. Proteção do CPF. O texto anterior dizia que o CPF era "armazenado com hash". O correto: o CPF é guardado cifrado
>    (AES-256-GCM, com chave própria de cada clínica) e só é decifrado quando uma tela ou um documento autorizado
>    precisa dele. Para localizar um CPF e evitar cadastro duplicado sem decifrar a base, usamos um código de
>    verificação (HMAC) com chave secreta: ele serve só para comparar e não torna o CPF anônimo. A proteção já
>    funcionava assim; corrigimos a descrição.
> 2. CPF da equipe. Pedimos o CPF de quem é da equipe em dois casos apenas: de quem é titular da cobrança da
>    assinatura e, nas clínicas que vierem a faturar convênios pelo Padrão TISS, de usuários sem registro em conselho
>    profissional, como pede a ANS. O profissional de saúde é identificado pelo conselho, pelo número e pela UF, sem CPF.
> 3. CPF do paciente. Deixamos claro que ele é obrigatório no cadastro e fica guardado cifrado, como já acontece.
> 4. Fornecedores. Incluímos a AbacatePay, que processa a mensalidade da Qoro e não recebe dado de paciente.
>
> O módulo de Convênios está em fase piloto e só é ligado clínica a clínica, depois de contratado e liberado. O pedido
> de CPF de usuários do Padrão TISS é um tratamento novo: só começa 15 dias depois deste aviso e, em cada clínica, só
> com o módulo ligado.
>
> Nada muda no seu uso do Qoro hoje e nenhuma ação é necessária. Este aviso não trata de incidente de segurança.
>
> Dúvidas ou pedidos sobre os seus dados: WhatsApp oficial da Qoro, (88) 99682-2198, ou em resposta a este e-mail.
>
> [nome do fundador]
> Qoro

**Prazo.** Conta a partir da entrega comprovada **dos dois canais** (a data do último). Entregue em 01/12/2026, a
coleta nova fica elegível a partir de **16/12/2026, no mesmo horário da entrega**. Entregue depois, a data é
recalculada: entrega + 15 dias. Até lá: **TISS REAL CPF COLLECTION: NOT YET ELIGIBLE**. Sem entrega registrada,
**15-DAY NOTICE PERIOD: NOT STARTED**.

**Bloqueio da coleta até a data:** o CPF de usuário só pode ser registrado em Convênios › Configuração (só aparece em
clínica com Convênios, hoje nenhuma) e em `/admin/documento` (suporte). As duas ficam fora de uso para usuário real
até a data elegível. O perfil de segurança TISS (item 9 da P15.8) segue desligado e só liga com promoção própria.

## 4. Resend DEV

**RESEND DEV: BLOCKED — NO SAFE EXISTING KEY AVAILABLE.**

| Fato | Resultado |
| --- | --- |
| `RESEND_API_KEY_DEV` (`.env.local`) | "API key is invalid" (18:10Z e 18:15Z): é a chave "qoro dev", revogada pelo fundador |
| Chaves ativas na conta (lidas às 13:16Z) | "qoro v2" (Production), "TESTE", "teste cadastro", "qoro.dev" |
| Onde há valor de chave legível | só o `.env.local`. O Resend mostra o valor uma vez, na criação; as duas `RESEND_API_KEY` da Vercel (Preview e Production) são `sensitive` e não devolvem valor; não há variável de Development nem de branch; os outros worktrees e a landing não têm chave |
| Preview | também está com a chave revogada (atualizada às 12:52:34Z com a "qoro dev") |
| Production | `RESEND_API_KEY` intocada desde 22/08 e não lida |

Saídas possíveis, ambas do fundador: (1) se o valor da "TESTE" estiver guardado em algum cofre, colocá-lo em
`RESEND_API_KEY_DEV` (a rotação de 30/11 foi preventiva: só o prefixo fixo `re_` e um caractere apareceram numa saída
local); (2) senão, uma chave "Sending access" restrita a `qoro.dev` é a única via, porque nenhuma existente tem valor
recuperável. Com a chave no `.env.local`, esta frente atualiza o Preview e repete o teste da caixa interna.

## 5. B6: decisões do fundador

A ficha (`consulta-juridica-b6.md` §6) pedia só duas decisões do fundador; nenhum critério das tarefas exige parecer
externo. Decisões registradas em `consulta-juridica-b6.md` §7, no catálogo (`retention-catalog.ts`) e no teste.

| Tarefa | Critério original | Decisão | Estado |
| --- | --- | --- | --- |
| P12.3 | "decisão aprovada" + testes LGPD | 5 anos a partir do exercício seguinte ao último evento financeiro como **referência mínima de planejamento** dos documentos de cobrança, **nunca autorização de descarte**; prazo maior prevalece (lei, regulamentação, contrato com operadora, fisco, auditoria, litígio, investigação, contestação, suspensão de descarte); prontuário segue 20 anos; sem purga | **PASS** |
| P12.13 | sem exclusão indevida nem bloqueio silencioso; resultado explicado e auditado; faltava o OK sobre a carteirinha sem guia de anonimizado | a falta de guia **não basta**: carteirinha só sai por procedimento humano, autorizado e auditado, que comprove a falta de guia, autorização, cobertura, lote, protocolo, glosa, recurso, demonstrativo e cobrança, e de obrigação legal, fiscal ou contratual e suspensão de descarte. Até existir esse procedimento, fica cifrada. Com vínculo, nada se anonimiza de forma irreversível enquanto houver obrigação | **PASS** |

Nada foi excluído, anonimizado ou purgado na Production. **B6 EXTERNAL LEGAL REVIEW: PENDING** como recomendação
(base legal do CPF de usuário TISS, texto da Política), sem bloquear tarefa.

## 6. Sentry

**SENTRY PRODUCTION ALERT FILTER: PARTIAL.** O alerta "Novo erro em produção → e-mail" (workflow `3655850`) está
sem ambiente (`environment: null`): dispara com Preview, DEV e o ambiente de teste da P12.6. O token pessoal só tem
escopos de leitura (`alerts:read`, sem `alerts:write`), então a alteração não pode ser feita pela API sem outro token.
Os erros reais de Production só chegam no ambiente `production` (10 issues em 90 dias; 0 em `vercel-production`).

Passo do fundador: Sentry › Alerts › "Novo erro em produção → e-mail" › Edit › Environment = `production` › Save. Os
outros dois alertas ficam como estão. Validação por configuração; nenhum erro artificial na Production.

## 7. PR #86 e documentação

PR #86 (publicação do #82 e do #84): CI verde, só documentação e evidência, sem segredo nem e-mail nem id de clínica
no diff. Merge **18:10:43Z** (`645e1371`), sem promoção.

O "CPF opcional" que restava é a linha da S6 no plano mestre ("CPF segue opcional"), que fala do CPF de **usuário**;
ganhou nota. O pacote de decisões já tinha a correção de 01/12. A regra do paciente no código está certa: obrigatório
no cadastro, opcional só na edição parcial (`UpdatePatientSchema`).

## 8. Piloto

| Item | Estado |
| --- | --- |
| Clínica | o único cliente real; aceite **ainda não recebido** |
| Escopo que o fundador quer | uso em Production com atendimentos reais e envio das guias à operadora pela própria clínica, no portal da operadora (o Qoro gera guia e lote XML; não transmite) |
| O que falta antes de ligar | aceite da clínica; GO de ativação; disponibilidade e módulo ligados pelo fundador no console, com TOTP; operadora cadastrada sem credencial; regra de não mandar a mesma guia por dois caminhos |
| CPF de usuário | não é exigido com o perfil de segurança desligado; coleta real só depois da data do §3 |
| Monitoramento P15.9 | pronto (`monitoramento-p15-9.md`); começa no T0 da ativação, não antes |

**P15.8: PARTIAL. P15.9: PARTIAL. B5: BLOCKED.**
