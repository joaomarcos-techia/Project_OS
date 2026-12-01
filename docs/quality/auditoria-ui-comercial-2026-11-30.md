# Auditoria de interface comercial — 30/11/2026

## Checkpoint posterior — 30/11/2026, 18h25 de Brasília

- `app.qoro.dev` permanece no deployment Production `dpl_2x5E9jGYsyiiJ3CoCUqaXX31B4pZ`, READY na leitura atual da Vercel. A promoção anterior vinculou esse deployment ao SHA `613fa7e6dd4b112895f99512cf965c25d878c313`. A main avançou ao merge `26de19006271a9ea4e4a4c081bcc61ce523d346f` do PR #74; a CI `46484266819` concluiu com sucesso. Esse SHA da main não substituiu o deployment isolado.
- O titular confirmou nesta sessão, na conta piloto `joaolettes`, que Dashboard e Configurações → Assinatura abrem após autenticação e mostram Consultório ativo, R$ 197/mês e a mensalidade paga no histórico. Verificação humana da jornada publicada: **PASS no escopo observado**. Não houve automação autenticada pelo agente nesta rodada; a auditoria visual integral das 82 páginas segue fora do escopo.
- Leitura da Production: um `subscription.completed` aplicado e um `checkout.completed` antigo em revisão (`lifecycle_readback_required`). O histórico pago na tela não é comprovante do provedor.
- Vercel, janela de três horas: 180 requisições ao cron do outbox, 179 com HTTP 200 e uma com HTTP 500 às 15h35 de Brasília. Os logs vinculam o 500 a duas falhas de transporte na leitura `/products/get` da AbacatePay pelo job `abacatepay_recovery`. Na última hora consultada, 60/60 chamadas do outbox retornaram 200. Isso demonstra recuperação do endpoint, sem provar recuperação da leitura externa ou de toda a conciliação. O token de API do Sentry ainda retorna 401. Vercel **PARTIAL**; Sentry **BLOCKED**.
- O suporte a comprovantes está em branch separada, com migration 0175. Não foi publicado. Após o PR #75 aplicar 0173–0174 no DEV, o preflight desta branch encontrou só a 0175 pendente; ela foi aplicada exclusivamente no DEV em 30/11. O pós-voo confirmou 176 entradas no journal, hash `840f1fc7aa18cbfe0ca557a29dbdcd5958f5993dcdeba4568feb920b37c02ec2`, coluna e constraint presentes, função de imutabilidade atualizada e nenhuma permissão SELECT para `authenticated`. Leitura atual de Production: 169 entradas no journal, até 0168, sem a coluna da 0175. Recibos antigos permanecem indisponíveis sem fonte verificável.
- Nessa branch, 54 testes direcionados, 13 verificações do journal e 12 verificações em PostgreSQL descartável passaram, incluindo a correlação de recibo na renovação paga e a aceitação idempotente de webhook em schema anterior à 0175. Após a composição com o PR #75, a suíte completa passou: 841 arquivos, 9.479 testes aprovados e 3 skips já existentes. A primeira CI do PR #76 revelou que a nova leitura privilegiada precisava de entrada específica no gate de origem de conexões; isso foi corrigido. A CI seguinte teve 9.530 testes aprovados e um ensaio TISS falhou porque incluía a 0175 no pacote que deveria ser somente 0169–0174. O ensaio passou 7/7 em PostgreSQL descartável após fixar explicitamente esse intervalo, sem alterar migrations ou o migrador de Production. O código preserva a escrita do inbox e a leitura do histórico quando a coluna ainda não existe: o recibo desses eventos anteriores à migration não é guardado retroativamente. TypeScript, lint, gate de origem e checagem de migrations passaram após a correção; a CI do SHA final ainda precisa ser conferida. O PR #76 permanece draft.

**Classificação prevalente:** UI comercial publicada `PASS` no cenário autenticado confirmado pelo titular; comprovantes `RELEASE POSTERIOR`; monitoramento `PARTIAL`/Sentry `BLOCKED`; aquisição pública `CLOSED`; TISS Production `NO-GO`.

## Checkpoint de publicação — 30/11/2026

- Landing: PR `joaomarcos-techia/landing_page#7` integrado; `qoro.dev` serve o deployment `dpl_Avda9Lf4tYFZ9QUuAdYFNzrjPWgi`, SHA `7500c18ec4e4a9348e795d342b40743975426e0a`. `GET /precos` e `GET /llms.txt` responderam 200 e mostram a ressalva de indisponibilidade operacional do TISS. A cópia revisada separa a mensalidade SaaS AbacatePay das cobranças de pacientes Asaas e não promete prorrata automática. Antes do merge: 34 testes e build de 81 páginas passaram.
- Aplicação: PR #71 integrado à `main` no merge `3312223afdf28271c0f6ccc4bbade14669983840`, com os 48 E2E sintéticos e gates do HEAD `1e2a19c05c9a242c0bfdc9da4ebd6731cfe7d828`. O teste de trial usava uma data fixa que expirou; PR #73 corrigiu a fixture, passou pela CI `46417145244` e foi integrado no merge `d475a3cdca3b421bbd955b55075e56f18600e411`.
- A `main` já contém código TISS ainda fora do escopo desta publicação. Por isso, o deployment comercial foi montado a partir do SHA previamente live `dc094dcfe78df26a98f393e478f1f27f4f147a5f`, com os dois commits funcionais do PR #71 e a correção de teste do #73. O diff tem 12 arquivos da interface, testes e este relatório; não contém SQL nem migration. Os 53 testes unitários direcionados passaram no candidato isolado. A Vercel concluiu o build de Production do SHA `613fa7e6dd4b112895f99512cf965c25d878c313` e a promoção manual apontou `app.qoro.dev` para `dpl_2x5E9jGYsyiiJ3CoCUqaXX31B4pZ`. A `main` staged não foi promovida.
- Smoke do deployment isolado: `/cadastro` 200 com “Cadastro indisponível no momento”, `/login` 200, `/configuracoes/assinatura` 307 para login sem sessão, `/api/health` 401 sem autorização. Após a promoção, o alias e o SHA foram conferidos novamente; as três rotas públicas mantiveram esses estados. Nas requisições do novo deployment observadas por uma hora na Vercel: 14 registros, sem 5xx. Busca de runtime `level:error` na mesma janela: zero. Essa amostra não substitui uma sessão autenticada nem o painel Sentry, cuja API continua sem acesso.
- Banco Production, somente leitura: uma assinatura AbacatePay e uma invoice AbacatePay paga de R$ 197 com `paid_at`; RLS habilitada e forçada em `subscriptions` e `invoices`, com policies filtradas por clínica. Nenhuma invoice ou pagamento foi criado nesta auditoria. Isso confirma o registro financeiro do piloto, mas não a renderização autenticada da nova tela.
- Comprovantes: a [documentação de eventos da AbacatePay](https://docs.abacatepay.com/pages/webhooks/events/subscriptions) inclui `payment.receiptUrl` em pagamentos confirmados. O Qoro persiste o identificador do pagamento e a invoice, mas não a URL do recibo; o inbox não preserva o payload completo. A tela publica o histórico de registros do Qoro e declara que comprovantes do provedor ainda não estão disponíveis. Não foi criado link fictício. Expor recibos de renovação exige captura e persistência do dado autenticado, com mudança de schema e release próprios; nenhuma DDL foi autorizada nesta rodada.
- Custo: consulta à API de billing da Vercel em 30/11 retornou `BilledCost = US$ 0` para o consumo até aquele instante; `EffectiveCost` não é o valor faturado. A apuração final da fatura ainda pode mudar. GitHub Actions usou runners padrão. Nenhum serviço novo foi contratado.

**Classificação deste checkpoint:** landing `DEPLOYED`; PR #71 `MERGED`; UI comercial Production `PARTIAL` (build, smoke e logs aprovados; falta observar a tela autenticada); histórico `PARTIAL`; links de comprovante `PENDING`; aquisição pública `CLOSED`; novos checkouts `CLOSED`; TISS Production `NO-GO`; monitoramento Production `PARTIAL` (Vercel acessível, Sentry 401). A auditoria de 82 páginas abaixo continua um inventário, não uma validação visual integral.

## Escopo e versões do checkpoint original

- Código examinado: `f41a4b1015b8f117e2c0bb969a5751b82b735e17` (`main` após o merge do PR #55), mais o corretivo desta branch.
- Deployment Production informado no início: `dc094dcfe78df26a98f393e478f1f27f4f147a5f`. A identidade atual do alias `app.qoro.dev` ainda requer leitura da Vercel; health HTTP 200 não prova SHA.
- Nenhuma operação financeira, migration ou publicação em Production nesta auditoria.
- `PASS` significa teste executado no escopo indicado. `PARTIAL` significa inspeção ou teste incompleto. `NOT TESTED` significa apenas inventário.

## Matriz prioritária

| Rota ou componente | Função | Versão | Provedor | Esperado | Observado e evidência | Estado |
| --- | --- | --- | --- | --- | --- | --- |
| `/cadastro/plano` e `PlanSelectionForm` | Selecionar plano e iniciar avaliação | `f41a4b10` + branch | AbacatePay no trial diferido; Asaas em drafts legados | Prazo de 14 dias desde Auth, sem nova avaliação após vencimento | Defeito: após o prazo, UI ainda dizia “Começar avaliação gratuita” e mostrava cotas. Servidor cria clínica suspensa em `signup-free-trial.ts`. Corrigido nesta branch; 41 testes unitários do formulário passaram. E2E pendente. | PARTIAL |
| `/cadastro/pagamento` | Conciliar retorno do checkout antigo | `f41a4b10` | Asaas legado | Preservar drafts antigos, sem trocar origem do contrato | `payment-return.tsx` e `/api/signup/checkout/status` consultam Asaas. A nova aquisição entra em trial e contrata depois em `/api/billing/checkout`. Não remover sem plano de migração dos drafts. | PARTIAL |
| `/configuracoes/assinatura` | Plano, trial, cancelamento e troca | `f41a4b10` | AbacatePay por origem persistida; Asaas legado | Nunca enviar contrato AbacatePay para ações Asaas | `page.tsx` lê `getDeferredSubscriptionOverview` antes de `getPlanChangeOverview`; `deferred-subscription.tsx` usa rotas AbacatePay. Testes existentes cobrem ausência de checkout duplicado e estados pendentes. Browser Production não inspecionado nesta rodada. | PARTIAL |
| `/configuracoes/pagamentos` | Conta recebedora para pacientes | `f41a4b10` | Asaas da clínica | Bloquear conexão no trial; preservar cobranças de pacientes | `page.tsx` confere trial antes de carregar os controles. Referências Asaas são legítimas nesta tela. | PARTIAL |
| `/dashboard` e `TrialAccessNotice` | Mostrar restrições temporárias | `f41a4b10` | Origem comercial persistida | Cotas só no trial; módulos pagos após confirmação | Componente esconde o aviso quando `snapshot.restricted` é falso. Leitura de código; estado real de conta não revalidado no navegador. | PARTIAL |
| `/login` | Autenticação | `f41a4b10` versus `dc094dcf` | Supabase Auth | Login de clínica não TISS preservado | `main` recebeu mudanças TISS de segurança de sessão e senha no PR #55; Production informada usa SHA anterior. O alerta `/login` fornecido pelo usuário era de Preview. Regressão autenticada da nova `main` pendente. | PARTIAL |
| `/` retorno `?payment=success` | Retorno público de cobrança de paciente | `f41a4b10` | Asaas | Não representar pagamento visual como confirmação financeira | Teste `e2e/public-surface.spec.ts` exige mensagem de verificação e esclarece que não é comprovante. Browser desta branch pendente. | PARTIAL |
| Histórico de mensalidades e recibos na assinatura | Transparência financeira | `f41a4b10` + branch | AbacatePay | Exibir somente dados comprovados e isolados por clínica | A branch passou a listar até 12 mensalidades da assinatura AbacatePay via `withTenant` e filtro de clínica/provedor. Não há URL de recibo AbacatePay no schema; a tela não inventa link. Teste de renderização passou; banco real e navegador pendentes. | PARTIAL |
| `/oferta-preview` | Prévia interna de preços, indisponível em Production | `f41a4b10` + branch | AbacatePay | Descrever catálogo e jornada mensal atuais | Havia texto de DEV antigo, cartão apenas e contratação de médicos extras somente após ativação. A branch alinhou 1–5 médicos no cadastro e cartão/Pix Automático; teste unitário passou. | PARTIAL |
| Health e filas Production | Monitoramento pós-release | leitura em 30/11, 10:47 UTC | Infraestrutura | Nenhum erro vencido ou fila travada | Deep health, auth-hook e outbox HTTP 200. Leitura SQL `BEGIN READ ONLY`, TLS verificado: 0 pendentes vencidos, 0 processando travados, 0 `operations.unknown` no último dia. Sentry 401 e logs Vercel não concluídos. | PARTIAL |

## Diferenças `main` × deployment informado

`git diff dc094dcf..f41a4b10` não mostrou alterações nas páginas de cadastro, assinatura, dashboard e componentes do shell selecionados. Mostrou alterações em `/login` e sua action pelo PR #55 TISS. A comparação de Git não confirma que o alias Production ainda serve `dc094dcf`.

## Busca estrutural Asaas × AbacatePay

- Asaas em `/configuracoes/pagamentos`, Caixa, agenda de pacientes e `/join/[token]`: domínio de recebimento da clínica, preservado.
- Asaas em `/cadastro/pagamento` e no ramo legado de `/cadastro/plano`: fluxo de drafts/contratos antigos, ainda alcançável apenas quando a aquisição diferida não for selecionada ou para recuperação de draft antigo; não converter por substituição textual.
- AbacatePay em `/configuracoes/assinatura` e `/api/billing/*`: contratação SaaS nova. A UI valida o host HTTPS do checkout antes de redirecionar.
- A raiz `/` deste repositório é retorno do checkout de paciente Asaas e redirecionamento a `/login`, não a landing de `qoro.dev`. A landing externa não está neste inventário de `src/app` e exige auditoria do respectivo projeto/deployment.
- A busca de código não comprova alcance em Production, nem cobre por si só e-mails transacionais ou todos os estados de permissão.

## Evidências de navegador planejadas

O spec `e2e/abacatepay-plan-ui.spec.ts` agora cobre 375, 430, 768 e 1440 px, inclusive trial vencido, preço de 2–5 médicos, ausência de POST duplicado, overflow e hidratação sintética. A execução precisa do build isolado `security:build`; o notebook tinha cerca de 730 MiB de RAM livre. Resultado do runner e screenshots ainda não registrados aqui. O harness usa doubles HTTP e não comprova Auth, banco ou pagamento real.

## Inventário completo de páginas

As 82 entradas abaixo foram enumeradas no código. `NOT TESTED` indica que esta linha ainda não passou por inspeção funcional individual no navegador; a matriz prioritária acima descreve as leituras e testes efetivamente feitos.

| Rota | Arquivo fonte | Estado de navegador |
| --- | --- | --- |
| `/admin/audit` | `src/app/(admin)/admin/audit/page.tsx` | NOT TESTED |
| `/admin/billing/operacao` | `src/app/(admin)/admin/billing/operacao/page.tsx` | NOT TESTED |
| `/admin/billing` | `src/app/(admin)/admin/billing/page.tsx` | NOT TESTED |
| `/admin/clinicas/[id]` | `src/app/(admin)/admin/clinicas/[id]/page.tsx` | NOT TESTED |
| `/admin/clinicas` | `src/app/(admin)/admin/clinicas/page.tsx` | NOT TESTED |
| `/admin/config` | `src/app/(admin)/admin/config/page.tsx` | NOT TESTED |
| `/admin/conversas-ia` | `src/app/(admin)/admin/conversas-ia/page.tsx` | NOT TESTED |
| `/admin/feedbacks/[id]` | `src/app/(admin)/admin/feedbacks/[id]/page.tsx` | NOT TESTED |
| `/admin/feedbacks` | `src/app/(admin)/admin/feedbacks/page.tsx` | NOT TESTED |
| `/admin/metricas` | `src/app/(admin)/admin/metricas/page.tsx` | NOT TESTED |
| `/admin` | `src/app/(admin)/admin/page.tsx` | NOT TESTED |
| `/admin/saude` | `src/app/(admin)/admin/saude/page.tsx` | NOT TESTED |
| `/account/security` | `src/app/(app)/(shell)/account/security/page.tsx` | NOT TESTED |
| `/agenda/ausencias` | `src/app/(app)/(shell)/agenda/ausencias/page.tsx` | NOT TESTED |
| `/agenda/importar` | `src/app/(app)/(shell)/agenda/importar/page.tsx` | NOT TESTED |
| `/agenda/lista-espera` | `src/app/(app)/(shell)/agenda/lista-espera/page.tsx` | NOT TESTED |
| `/agenda` | `src/app/(app)/(shell)/agenda/page.tsx` | NOT TESTED |
| `/caixa` | `src/app/(app)/(shell)/caixa/page.tsx` | NOT TESTED |
| `/configuracoes/agente` | `src/app/(app)/(shell)/configuracoes/agente/page.tsx` | NOT TESTED |
| `/configuracoes/assinatura` | `src/app/(app)/(shell)/configuracoes/assinatura/page.tsx` | NOT TESTED |
| `/configuracoes/auditoria` | `src/app/(app)/(shell)/configuracoes/auditoria/page.tsx` | NOT TESTED |
| `/configuracoes/horarios` | `src/app/(app)/(shell)/configuracoes/horarios/page.tsx` | NOT TESTED |
| `/configuracoes/lgpd` | `src/app/(app)/(shell)/configuracoes/lgpd/page.tsx` | NOT TESTED |
| `/configuracoes/pagamentos` | `src/app/(app)/(shell)/configuracoes/pagamentos/page.tsx` | NOT TESTED |
| `/configuracoes` | `src/app/(app)/(shell)/configuracoes/page.tsx` | NOT TESTED |
| `/configuracoes/perfil` | `src/app/(app)/(shell)/configuracoes/perfil/page.tsx` | NOT TESTED |
| `/configuracoes/procedimentos` | `src/app/(app)/(shell)/configuracoes/procedimentos/page.tsx` | NOT TESTED |
| `/configuracoes/recursos` | `src/app/(app)/(shell)/configuracoes/recursos/page.tsx` | NOT TESTED |
| `/configuracoes/sugestoes` | `src/app/(app)/(shell)/configuracoes/sugestoes/page.tsx` | NOT TESTED |
| `/configuracoes/whatsapp` | `src/app/(app)/(shell)/configuracoes/whatsapp/page.tsx` | NOT TESTED |
| `/consultorio` | `src/app/(app)/(shell)/consultorio/page.tsx` | NOT TESTED |
| `/convenios/atendimentos` | `src/app/(app)/(shell)/convenios/atendimentos/page.tsx` | NOT TESTED |
| `/convenios/autorizacoes/[authorizationId]` | `src/app/(app)/(shell)/convenios/autorizacoes/[authorizationId]/page.tsx` | NOT TESTED |
| `/convenios/autorizacoes` | `src/app/(app)/(shell)/convenios/autorizacoes/page.tsx` | NOT TESTED |
| `/convenios/carteirinhas` | `src/app/(app)/(shell)/convenios/carteirinhas/page.tsx` | NOT TESTED |
| `/convenios/conciliacao` | `src/app/(app)/(shell)/convenios/conciliacao/page.tsx` | NOT TESTED |
| `/convenios/configuracao/operadoras/[insurerId]` | `src/app/(app)/(shell)/convenios/configuracao/operadoras/[insurerId]/page.tsx` | NOT TESTED |
| `/convenios/configuracao` | `src/app/(app)/(shell)/convenios/configuracao/page.tsx` | NOT TESTED |
| `/convenios/guias/[guideId]` | `src/app/(app)/(shell)/convenios/guias/[guideId]/page.tsx` | NOT TESTED |
| `/convenios/guias` | `src/app/(app)/(shell)/convenios/guias/page.tsx` | NOT TESTED |
| `/convenios/lotes/[batchId]` | `src/app/(app)/(shell)/convenios/lotes/[batchId]/page.tsx` | NOT TESTED |
| `/convenios/lotes` | `src/app/(app)/(shell)/convenios/lotes/page.tsx` | NOT TESTED |
| `/convenios` | `src/app/(app)/(shell)/convenios/page.tsx` | NOT TESTED |
| `/convenios/relatorios` | `src/app/(app)/(shell)/convenios/relatorios/page.tsx` | NOT TESTED |
| `/convenios/repasses` | `src/app/(app)/(shell)/convenios/repasses/page.tsx` | NOT TESTED |
| `/convenios/solicitacoes/[requestId]` | `src/app/(app)/(shell)/convenios/solicitacoes/[requestId]/page.tsx` | NOT TESTED |
| `/convenios/solicitacoes` | `src/app/(app)/(shell)/convenios/solicitacoes/page.tsx` | NOT TESTED |
| `/conversas/[id]` | `src/app/(app)/(shell)/conversas/[id]/page.tsx` | NOT TESTED |
| `/conversas` | `src/app/(app)/(shell)/conversas/page.tsx` | NOT TESTED |
| `/dashboard` | `src/app/(app)/(shell)/dashboard/page.tsx` | NOT TESTED |
| `/documentacao/[topic]` | `src/app/(app)/(shell)/documentacao/[topic]/page.tsx` | NOT TESTED |
| `/documentação/[topic]` | `src/app/(app)/(shell)/documentação/[topic]/page.tsx` | NOT TESTED |
| `/documentacao` | `src/app/(app)/(shell)/documentacao/page.tsx` | NOT TESTED |
| `/documentação` | `src/app/(app)/(shell)/documentação/page.tsx` | NOT TESTED |
| `/documentos` | `src/app/(app)/(shell)/documentos/page.tsx` | NOT TESTED |
| `/equipe` | `src/app/(app)/(shell)/equipe/page.tsx` | NOT TESTED |
| `/financeiro/fornecedores` | `src/app/(app)/(shell)/financeiro/fornecedores/page.tsx` | NOT TESTED |
| `/financeiro` | `src/app/(app)/(shell)/financeiro/page.tsx` | NOT TESTED |
| `/modelos-receita` | `src/app/(app)/(shell)/modelos-receita/page.tsx` | NOT TESTED |
| `/pacientes/[id]` | `src/app/(app)/(shell)/pacientes/[id]/page.tsx` | NOT TESTED |
| `/pacientes/[id]/prontuarios/[pid]` | `src/app/(app)/(shell)/pacientes/[id]/prontuarios/[pid]/page.tsx` | NOT TESTED |
| `/pacientes` | `src/app/(app)/(shell)/pacientes/page.tsx` | NOT TESTED |
| `/relatorios` | `src/app/(app)/(shell)/relatorios/page.tsx` | NOT TESTED |
| `/relatorios/repasses` | `src/app/(app)/(shell)/relatorios/repasses/page.tsx` | NOT TESTED |
| `/auth/auth-error` | `src/app/(app)/auth/auth-error/page.tsx` | NOT TESTED |
| `/cadastro/confirmado` | `src/app/(app)/cadastro/confirmado/page.tsx` | NOT TESTED |
| `/cadastro/continuar` | `src/app/(app)/cadastro/continuar/page.tsx` | NOT TESTED |
| `/cadastro/pagamento` | `src/app/(app)/cadastro/pagamento/page.tsx` | NOT TESTED |
| `/cadastro` | `src/app/(app)/cadastro/page.tsx` | NOT TESTED |
| `/cadastro/piloto` | `src/app/(app)/cadastro/piloto/page.tsx` | NOT TESTED |
| `/cadastro/plano` | `src/app/(app)/cadastro/plano/page.tsx` | NOT TESTED |
| `/cadastro/verificacao` | `src/app/(app)/cadastro/verificacao/page.tsx` | NOT TESTED |
| `/convite` | `src/app/(app)/convite/page.tsx` | NOT TESTED |
| `/documentos/[id]/pdf` | `src/app/(app)/documentos/[id]/pdf/page.tsx` | NOT TESTED |
| `/join/[token]` | `src/app/(app)/join/[token]/page.tsx` | NOT TESTED |
| `/join` | `src/app/(app)/join/page.tsx` | NOT TESTED |
| `/login/mfa` | `src/app/(app)/login/mfa/page.tsx` | NOT TESTED |
| `/login` | `src/app/(app)/login/page.tsx` | NOT TESTED |
| `/oferta-preview` | `src/app/(app)/oferta-preview/page.tsx` | NOT TESTED |
| `/prescricoes/[id]/pdf` | `src/app/(app)/prescricoes/[id]/pdf/page.tsx` | NOT TESTED |
| `/reset-password` | `src/app/(app)/reset-password/page.tsx` | NOT TESTED |
| `/` | `src/app/page.tsx` | NOT TESTED |
