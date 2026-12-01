# Rodada de 01/12/2026 (tarde): PR #82, Política, Sentry, Resend, TOTP e piloto

Ordem: "GO MESTRE — PR #82, Sentry, Resend e preparação do piloto real". **Não autorizados:** deploy em Production,
DDL, ativação de clínica, S5, envio a operadora, gasto novo. Nada disso foi feito.

## 1. Estado conferido (14:40Z)

| Item | Valor |
| --- | --- |
| `main` | `7fb10e7d` no início; `3badb85f` depois do merge do #82 (15:07:43Z) |
| Production | `d3801139` (`dpl_AVowYodkBaohuDJBR5qFD51nWEZ4`) desde 13:49:10Z; inalterada até o fim da rodada |
| Ledger | 175 linhas, última 0174 |
| PR #76 (0175) | aberto, head `6a1c6e3d`, sem mudança desde 10:44Z; 0175 **não aplicada** |

Confirmação do fundador registrada: **a tela "Disponibilidade comercial" está presente em `/admin/config` na
Production** (confirmação visual de existência). Não é teste de ativação nem de desativação, que não foram autorizados.

## 2. PR #82 (aviso de coleta do CPF): MERGED

| Gate | Resultado |
| --- | --- |
| Head / merge | `dd5f83c8` → merge `3badb85f`, árvore idêntica ao head testado |
| CI do head exato | run 46672815132 verde: 9.604 testes; provas de banco da S6-A 9/9 (cifra por clínica, HMAC por clínica, recusas sem o CPF na mensagem, RLS sem acesso dos papéis da aplicação, concorrência, isolamento, suporte, reversão) |
| Aviso | antes da coleta, nas duas variantes (quem administra pelo outro; suporte pelo próprio): finalidade, quem, o que depende, proteção, quem vê, alternativa do conselho, direitos, Política |
| Acessibilidade | região com título; título no nível da página (h2 em `/admin/documento`, h3 no card); `dl`; link com aviso de nova aba |
| Sem consentimento artificial | sem caixa nem linguagem de aceite; base legal não declarada (B6) |
| Financeiro | nenhum arquivo |
| Proteção da `main` | ruleset só contra apagar e force push; sem revisão obrigatória |
| Vercel | build em estágio; domínio inalterado |

**Correção factual encontrada na revisão:** textos diziam que o CPF do paciente "continua opcional". No Qoro ele é
**obrigatório** no cadastro do paciente (`CreatePatientSchema`; `cpf_encrypted` e `cpf_hash` NOT NULL). Corrigido no
aviso, na tela de configuração, no serviço e nos documentos (textos já aprovados mantidos, com nota). Tornar o CPF
de paciente opcional seria decisão de produto com DDL, fora desta frente.

## 3. Política de Privacidade: correção preparada (landing_page #8, sem merge)

| Trecho publicado | Problema | Proposta |
| --- | --- | --- |
| Seção 3, pacientes: "CPF (armazenado com hash)" | o CPF é cifrado; o HMAC só serve para busca e unicidade | "obrigatório no cadastro; guardado cifrado" |
| Seção 3, equipe: "Nome completo, CPF, e-mail e telefone" | não há CPF de toda a equipe | CPF só do titular da cobrança e, no Padrão TISS, de usuários sem conselho |
| Seção 7: "CPF guardado cifrado, com código de busca (HMAC)" | correto, mas não diz que HMAC não anonimiza | diferencia cifra (o app decifra quando autorizado) de HMAC (só compara, não é o CPF nem o anonimiza); código por clínica e máscara no CPF de usuários TISS |

As outras páginas da landing (Segurança, Funcionalidades) já dizem "cifrado + código de busca", sem divergência.
**Gate:** a coleta real de CPF de usuários (P15.8) só depois do aviso (#82) **e** da Política corrigida publicados.
A Política promete aviso de 15 dias para alteração relevante: decisão do fundador e da revisão jurídica (B6).

## 4. Sentry com `SENTRY_PERSONAL_TOKEN`: PASS

| Verificação | Resultado |
| --- | --- |
| Variável | presente no `.env.local`; formato de token pessoal; o valor não aparece em nenhuma saída |
| Autenticação | `GET /api/0/` = 200 |
| Escopos | `org:read`, `project:read`, `event:read` (necessários) + `alerts:read`, `member:read`, `team:read`, `user_preference:read` (só leitura, além do mínimo) |
| Organização / projeto | `qoro-1v` / `qoro` (o mesmo do DSN) |
| Ambientes | `production`, `preview`, `development`, `vercel-production`, `vercel-preview`, `p12-6-teste` |
| Erros em Production desde a promoção do #80 (13:49:10–14:41:55Z) | **0** |
| Erros em Production desde o release TISS (09:51:23–14:41:55Z) | **0** |
| Últimos 7 dias (24/11 14:41Z – 01/12 14:41Z) | Production 7, Preview 3 |
| Issues de Production em 14 dias | 4, todos **resolvidos**, último visto em 26/11: `QORO-3G` e `QORO-3D` (gateway de cobrança SaaS com limite ou indisponível, no cron do outbox), `QORO-3M` (evento AbacatePay exigindo revisão), `QORO-3J` (recuperação de pagamento inicial AbacatePay). Frente comercial; nenhum na janela observada |
| Preview | `QORO-F` (resposta inesperada no `/login` de um deployment `vercel.app`, 30/11 03:26–04:46Z, 3 eventos, tratado), não resolvido; `QORO-2Q` resolvido |
| Teste | `p12-6-teste`: o evento sintético do teste de alerta da P12.6 (29/11) |
| Alertas | 3 ligados, todos por e-mail: "Novo erro em produção" (issue nova, **sem filtro de ambiente**: Preview e DEV também disparam), "Convênios — falha da manutenção TISS" (com tag) e avisos de PR; os dois primeiros dispararam em 29/11 15:04Z (teste da P12.6) |

**Incidentes confirmados na janela:** nenhum. **Correção exigida:** nenhuma. Recomendação: filtrar "Novo erro em
produção" pelo ambiente `production` para tirar ruído de Preview e DEV (mudança no painel, decisão do fundador).

## 5. Resend DEV

**OLD RESEND DEV KEY: REVOKED — FOUNDER CONFIRMATION** (não há prova técnica por API de qual chave foi revogada).

Fato medido nesta rodada, sem envio: a chave em `RESEND_API_KEY_DEV` (única definição, 36 caracteres), que às
13:16Z autenticava e às 13:18Z enviou o teste sintético, **responde "API key is invalid" às 14:43Z** (`/api-keys` e
`/domains`). O `.env.local` foi alterado às 14:39:58Z (entrada do token do Sentry). A variável do Preview não muda
desde 12:52:34Z. Ou o valor local mudou, ou a chave revogada foi a nova ("qoro dev"). Nesse caso, DEV e Preview estão
sem e-mail e a antiga pode seguir ativa. A Production (`RESEND_API_KEY` de 22/08) não foi tocada nem lida; os logs do
domínio desde 13:49Z não têm erro nem menção a e-mail.

**RESEND DEV KEY: NOT WORKING (desde algum momento entre 13:18Z e 14:43Z).** Conferência no painel do Resend: qual
chave sumiu e qual está no `.env.local` e no Preview. Recomendação de escopo, quando houver chave DEV ativa: "Sending
access" restrita ao domínio, depois de conferir os consumidores (app local, Preview e `scripts/resend-inbox-check.ts`,
que lê a cópia enviada e a recebida e precisa de leitura de e-mails: com chave só de envio, esse script deixa de
funcionar).

## 6. TOTP nas outras ações privilegiadas: ISSUE CONFIRMED, corrigido no PR #84 (sem merge)

Ver `docs/security/totp-reuso-acoes-console-20261201.md`. Reproduzido no Supabase real de DEV (o mesmo código aceito
em dois challenges) e no código da `main` (2 impersonates e 2 autorizações do AbacatePay com um código). Correção com
a trava do #80, testes de regressão, sem DDL. MFA do login: risco residual, não alterado.

## 7. Coordenação com o comercial

Comentário no #76 (15:05Z): estado real, 0175 não aplicada, a B2 não vale para ela, #82 e #84 não tocam arquivos do
#76. Nada desta frente depende da 0175.
