# P15.9: sete dias de monitoramento do piloto (método; não iniciado)

**Regra:** os 7 dias começam em **T0**, a ativação efetiva registrada em `ativacao-piloto-p15-8.md` §8. **Não**
começam no deploy técnico de 01/12/2026. **P15.9: PARTIAL até 7 dias verificados.**

**Sem processo em segundo plano:** nada depende de um processo local continuar rodando depois que a sessão termina.
Cada leitura é uma execução avulsa e idempotente, que grava um arquivo novo. Um dia sem leitura fica registrado como
**não observado**, e a contagem não pula. Não há agendamento autorizado para ler a Production fora da máquina do
operador; criar um seria infraestrutura nova.

**Mecanismo de agendamento (01/12/2026): nenhum configurado.** Cada leitura diária é pedida numa sessão (fundador ou
agente) e roda na máquina do operador, que tem a credencial de leitura. Um agendamento na nuvem não alcança o
`.env.local`. O único segredo da Production no GitHub Actions (`DATABASE_URL_PROD`) é o do backup, que está
desabilitado desde o incidente de 26/11; não é credencial de leitura restrita, e usá-lo num workflow agendado de um
repositório **público** não é recomendado nem está autorizado. Enquanto isso, a regra acima vale: dia sem leitura =
**não observado**.

## 1. Janela

- D1 = T0 até T0 + 24 h, …, D7 = T0 + 144 h até T0 + 168 h.
- Uma leitura completa por dia, de preferência depois das 18h de Brasília, quando a clínica já operou.
- Leitura extra em T0 + 1 h e depois de qualquer alerta.

## 2. Leitura diária (agente, só leitura)

```bash
# 1) banco, isolamento, intercâmbio, trilhas, filas e crons (saída 0/2/3)
DATABASE_URL_PROD=... npx tsx scripts/ops/tiss-pilot-monitor.ts --expected-ref shlcbxawrxuaebazuiue \
  --clinic <piloto> --since <T0> --expect-ledger <linhas> --out evidence/<pasta-do-piloto>/

# 2) erros da aplicação no deployment do domínio (contagens; nada de mensagem com dado pessoal)
vercel logs -d <deployment do domínio> --since <início do dia> --status-code 5xx --json
vercel logs -d <deployment do domínio> --since <início do dia> --level error --json

# 3) saúde profunda (CRON_SECRET só no cabeçalho, nunca impresso): db, audit_trails, outbox
curl -s -H "Authorization: Bearer $CRON_SECRET" https://app.qoro.dev/api/health?deep=1
```

O Sentry fica fora até haver token de leitura (`publicacao-pr80-20261201.md` §4: o `SENTRY_AUTH_TOKEN` do
`.env.local` guarda a URL de relatórios de segurança do projeto, não um token). Isso é registrado como lacuna, não
como zero erro. Com o token, a leitura diária acrescenta: issues e eventos de erro do ambiente `production` do
projeto `qoro` no dia (só contagens e ids curtos).

## 3. Sinais, limiares e ação

| Sinal | Fonte | Limiar | Ação |
| --- | --- | --- | --- |
| Outra clínica ligada; guia ou lote fora da piloto | monitor (`other_clinic_enabled`, `tiss_outside_pilot`) | qualquer | **reverter** (§6 da P15.8) |
| Envio pelo conector; credencial de webservice | monitor (`connector_send`, `webservice_credential`) | qualquer | **reverter**; incidente de segurança |
| Trilha degradada; tabela sem RLS; BYPASSRLS; ledger mudado sem migration autorizada | monitor (`audit_trail_degraded`, `rls_missing`, `runtime_bypassrls`, `ledger_changed`) | qualquer | **reverter**; incidente de integridade |
| Divergência no livro | monitor (`ledger_drift`) | > 0 | não ajustar à mão; reprocessar (`runbooks-operacionais.md` §4) |
| Falha ou fila parada no outbox (TISS e geral) | monitor (`tiss_outbox_*`, `outbox_*`) | > 0 | investigar no dia; 3 ciclos seguidos → `outbox-capacidade.md` |
| Cron com erro | monitor (`cron_error`) | qualquer | investigar no dia |
| Piloto sem direito comercial | monitor (`pilot_commercial_denial`) | qualquer | a operação nova para sozinha (serviço e banco); conferir a assinatura |
| 5xx e erros da aplicação | `vercel logs` | > 0 no fluxo `/convenios` | abrir o caso; repetido em 2 dias → reverter a clínica |
| Erros de permissão | `vercel logs --level warning` (recusas do portão) | crescendo dia a dia | revisar papéis na matriz I.2 com a clínica |
| Saúde | health profundo | `degraded` | incidente (`runbooks-operacionais.md` §5) |
| Desempenho | `vercel logs` (duração) e P14.4 | p95 das telas de Convênios > 3 s em 2 dias | investigar; sem reversão automática |
| Eventos externos bloqueados | monitor (`connector_send` = 0) e o código (`PRODUCTION_HOMOLOGATIONS` vazio) | — | registro diário |

## 4. Relatório diário (um por dia, em `evidence/<pasta-do-piloto>/README.md`)

| Dia | Janela (UTC) | Monitor (saída, achados) | 5xx / erros | Health | Guias / lotes no dia | Ocorrências e ações | Observado por |
| --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | | | | | | | |
| … | | | | | | | |
| D7 | | | | | | | |

## 5. Retomada (sessão nova)

1. Ler a tabela do §4 e os arquivos `tiss-pilot-monitor-*.json` da pasta: o último dia com leitura é o ponto de
   retomada.
2. Rodar o §2 para o dia corrente. Dias perdidos ficam como **não observado**; não se preenche de memória nem por
   estimativa.
3. Se D7 tiver lacuna, a P15.9 continua PARTIAL até completar 7 dias observados, contando da última reversão ou
   pausa, se houver.

## 6. Conclusão

**P15.9 vira PASS** com:
- os 7 relatórios diários preenchidos a partir da Production;
- nenhum `critical` sem reversão registrada;
- as medidas de D+7 do `liberacao-p15-8-p15-9.md` §7, conferidas pelo fundador com a clínica: rejeição de lote,
  glosas por código, tempo de faturamento e chamados.

Sem isso, o estado fica **PARTIAL**.
