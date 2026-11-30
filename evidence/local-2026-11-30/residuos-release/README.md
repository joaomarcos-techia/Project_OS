# Resíduos técnicos e preparação do release TISS (30/11/2026, manhã) — PR #72

Branch `fix/convenios-residuos-release-20261130` a partir da `main` `f41a4b10`.

**Estado lido, só leitura:**
- `app.qoro.dev` no `dpl_A26WSLDX…` (`dc094dcf`);
- ledger da Production com 169 linhas (última 0168);
- DEV com 173 (0172);
- privilégios de `authenticated` em `clinics` e `profiles` = SELECT nos dois bancos (catálogo).

## 1. 22 specs `e2e/production-*` (trilha da clínica)

| Prova | Resultado |
| --- | --- |
| Inventário | as 22 da lista de 29/11. Fora delas, só os harnesses do cluster descartável (provam a recusa) e a anonimização LGPD |
| Adaptação | `delete from audit_events` virou `select` (a trilha fica como evidência e sai do zero de resíduo). A `clinic-profile-a` deixou de usar `session_replication_role = 'replica'` na Production |
| Trava `guardProtectedTrails` (`src/lib/db/protected-trail-guard.ts`) | recusa antes de ir ao banco: DML e DDL nas três trilhas, modo réplica, DELETE/TRUNCATE de `clinics` (cascata) e INSERT forjado. Vale em template, `unsafe`, transação, savepoint e conexão reservada. 28 testes |
| Varredura do repositório (vitest) | `e2e/`, `scripts/` e `src/` sem mutação de trilha fora das exceções nominais. **Contraprova:** com uma spec original restaurada, a varredura falha e aponta a linha |
| Tipos | `tsc` restrito às 22 specs, à trava e ao harness: 0 erros |
| Execução contra a Production | **não feita.** As specs só rodam lá, com contas da clínica sintética A que não estão neste ambiente, e escrita na Production não foi autorizada |

## 2. S2 — bloqueio com várias abas (resíduo do R4)

**Causa:** a primeira aba encerrava a sessão. Na aba do editor, a action de bloqueio chegava sem cookie e o middleware
respondia `x-action-redirect: /login` (login genérico, sem motivo). Num salto de relógio, o pendente dessa aba nem
chegava ao servidor.

**Correção:**
- a aba líder espera as outras salvarem (até 7 s) e só então encerra;
- as outras salvam, esperam o encerramento e vão ao login com o próprio motivo;
- desempate pelo id quando duas abas bloqueiam juntas;
- se a líder some, a seguidora encerra quando o prazo vence.

| Prova | Resultado |
| --- | --- |
| Unitários | 15/15. Os **6 novos falham no guarda antigo** |
| R4 no Preview dedicado (`project-lvgnyecur`, `3aebd15b`, perfil TISS só nele) | **1/1:** a aba do editor chega a `/login?reason=inactivity` e o rascunho está no servidor (`row_version` 2) |
| Inatividade 1–3 em sequência (4 logins seguidos da mesma conta) | ver a §3 (o 4º login esbarrava no firewall da Vercel) |

## 3. Quarto login seguido depois do bloqueio — causa encontrada: firewall da Vercel

| Rodada (código do #72, Preview dedicado) | Resultado |
| --- | --- |
| 1ª (11:45Z) | 3/3 |
| 2ª (12:26Z) | teste 3 parado em `/login`: a página era **"This request was blocked — 403 Forbidden"** da Vercel, não o Qoro |
| 3ª (12:40Z), com `x-vercel-skip-toolbar` | **3/3**, incluindo o 4º login seguido |

**Causa:**
- A regra `rate-limit-login` do firewall do projeto (ativa desde 16/11) nega, com 403, tudo que começa com
  `/login` acima de **20 requisições por minuto por IP** (janela fixa). Leitura da configuração ativa, só leitura.
- No Preview, a barra da Vercel (`vercel.live`) acrescenta POST `/login/validate`, OPTIONS e HEAD em `/login` a
  cada carga. Pelo trace, cada ciclo de login deu de 5 a 7 requisições: 14 no teste 1 e 12 no teste 2, em 50 s.
- O 4º login caiu na janela estourada. A "tela de erro genérica" da madrugada era essa página da Vercel.

**Não é defeito do login do Qoro:**
- o app não recebeu a requisição;
- o limitador do app (10 por IP e 5 por e-mail em 15 min) não mudou;
- nada foi liberado indevidamente.

**Correção no teste:** o cabeçalho `x-vercel-skip-toolbar: 1` em `e2e/vercel-bypass.ts` tira a barra das sessões
automatizadas. O limite do firewall continua o mesmo.

**Risco real na Production:**
- sem a barra, um login gera de 2 a 3 requisições a `/login*`;
- uma clínica com várias pessoas atrás do mesmo IP, entrando no mesmo minuto (por exemplo, depois do bloqueio
  por inatividade), ainda pode passar de 20 e ver o 403 genérico da Vercel, que não explica nada;
- a proposta de ajuste da regra está em `pacote-decisoes-externas-20261130.md` §6 e é **decisão do fundador**: não
  alterei o firewall da Production.

**Sonda descartada:** com relógio falso e e-mail inexistente, duas tentativas com erro mostraram a mensagem certa.

## 4. Vigência no fuso da clínica

- `clinicTodaySql` substitui a data UTC do banco em 5 consultas e o fuso fixo de São Paulo em 3.
- Varredura (vitest): nenhuma consulta de Convênios volta a usar `current_date` ou um fuso fixo.

**Harness `health-insurance-clinic-date-db.ts`, no CI:**
- 1–4: virada de dia e mês, virada de ano, horário de verão de 2019 (SP −02 × Fortaleza −03) e controle;
- 5: RLS (o fuso de outra clínica não é lido);
- 6 em diante: consultas reais em Kiritimati e Pago Pago, com contrato e credenciamento começando hoje e terminando hoje, termo TUSS e a contraprova UTC.

**O CI achou uma lacuna do cluster descartável:** `authenticated` sem SELECT em `clinics` e `profiles`. O Supabase
concede esse privilégio por padrão, e o DEV e a Production o têm. O cluster passou a conceder também.

**Resíduo baixo registrado:** 4 guardas "data no futuro" dentro de funções do banco (0152 e 0165) usam a data UTC.
Elas deixam passar até 1 dia a mais e nunca recusam a data de hoje. Mudar exige migration nova, que não foi
autorizada.

## 5. UI integrada (`convenios-ui-varredura-preview.spec.ts`, 4/4, Preview dedicado)

| Quem | Rotas | Resultado |
| --- | --- | --- |
| gestora (clínica SP/SADT com dados) | 11 listas + 5 detalhes, desktop 1280×800 e celular 390×844 (32 visitas) | todas 200, sem tela de erro, sem erro de página, sem rolagem lateral, axe A/AA **sem violação crítica** |
| recepção | 11 listas | 8 abrem; Lotes, Relatórios e Repasses mostram "Sem acesso" (matriz I.2); nenhuma com erro |
| clínica em trial | `/convenios` | bloqueio comercial, nenhum dado |
| gestora de outra clínica | os 5 detalhes da clínica SP/SADT pela URL | 404 ou sem acesso; nada da outra clínica |

**Único achado sério do axe:** `label-content-name-mismatch` no botão "Menu" do celular (`.qoro-rail-toggle`; nome
"Abrir navegação"), em todas as telas. **Corrigido no #72:** o nome passa a "Menu: abrir navegação" (com a contagem
de pendentes quando houver). O botão do console da plataforma tinha o mesmo defeito e foi corrigido também.

**Estados vazios:** a clínica da varredura tem dados. A jornada R44 de 30/11 parte de uma clínica zerada (26/26).

## 6. CI

`ba5b626c`:
- CI oficial verde: **879/879 arquivos, 9.478 testes**, ramos **60,99%** (piso 58);
- Snyk e Semgrep verdes;
- provas sintéticas: o harness novo parou na lacuna de `profiles`, corrigida no commit seguinte.

`760630a2` (sobre a `main` `3312223a`, depois do #71 comercial):
- provas sintéticas **verdes**, incluindo o harness de fuso;
- Snyk e Semgrep verdes;
- CI com **878/879 arquivos**. O único que falha é `cadastro/plano/plan-selection-form.test.tsx`, comercial, que falha igual na própria `main` (run 46415994158). Avisei no #71.

No Preview do `760630a2`, as 32 visitas da gestora não têm violação séria nem crítica no axe (botão "Menu" corrigido).

## 7. Segurança da sessão de trabalho

Duas senhas de contas **sintéticas** do DEV (`e2e-hi-gestor` e `e2e-hi-recepcao`) apareceram no terminal local ao
inspecionar a fixture. Foram trocadas na hora, pela API administrativa do DEV, e o arquivo da fixture foi atualizado
sem imprimir os valores novos. Não houve dado real nem credencial de Production.
