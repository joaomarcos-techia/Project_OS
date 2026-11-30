# 0171 (trilhas da clínica) e 0172 (trilha da plataforma, #59) no DEV — 30/11/2026 02:19 UTC

Gates, na ordem:

1. **CI no commit:** `62fc7161` com CI, provas sintéticas (0171 11/11, #59 10/10, ordem final 6/6, ancoragem 8/8,
   selo RFC 3161 8/8) e legado verdes; a prova da trilha da plataforma ficou verde no `3f6abc34`, sem mudança depois
   nos caminhos dela.
2. **Limpezas adaptadas:** inventário e correções em `docs/convenios/coordenacao-migrations.md` (seção de 29/11, noite).
3. **Pré-voo** (`pre-0171-0172.json`, só leitura): **6/6**. Ledger em 171 (0170), nenhum objeto da 0171/0172, nenhum
   lock de outra sessão nas trilhas, nenhuma transação aberta há mais de 60 s.
4. **Backup proporcional** (`backup-manifest.json`; os arquivos ficam só no scratchpad): estrutura de `public` e
   `drizzle` com os GRANTs (o que a 0171/0172 mudam) e o ledger; conferências 5/5.
5. **Ensaio a seco** (`apply-0171-0172-dry-run.log`): pendentes exatamente 0171 e 0172.
6. **Aplicação** (`apply-0171-0172-apply.log`): aplicador guardado (`scripts/db-migrate-dev-limited.ts`, `--expect-from
   0170 --expect-to 0172`, `lock_timeout` 2 s), **171 → 173 em 7,5 s**, composição depois ok sem pendentes;
   observador: nenhuma sessão esperando lock.
7. **Pós-voo** (`post-0171-0172.json`): **20/20**.
   - Ledger: hashes e `when` iguais aos pins.
   - Funções iguais às fixadas no verificador.
   - Gatilhos `ENABLE ALWAYS`, com o de comando em cada uma das 15 partições.
   - O verificador único (`append-only-barrier.ts`) dá as duas trilhas instaladas e íntegras, e a saúde fica ok.
   - RLS e políticas iguais às do pré-voo; nenhuma linha sumiu.
   - `authenticated` continua com SELECT e INSERT em `audit_events`.
   - Recusas e aceites, numa transação desfeita no fim:
     - recusados (42501): UPDATE e DELETE do dono, também com `replica`, e TRUNCATE na partição;
     - a anonimização LGPD passa, e a que muda outra coluna é recusada;
     - na `hi_account_events`, DELETE e TRUNCATE são recusados;
     - na `super_admin_actions`, UPDATE, DELETE e TRUNCATE do dono são recusados, assim como o INSERT forjado do
       `authenticated` e o SELECT do `service_role`;
     - a clínica sintética sem TISS sai e a trilha dela fica; a cascata da clínica com histórico TISS é recusada;
     - a selagem idempotente das partições roda.
   - Depois do ROLLBACK, nada ficou.

Os dois `.log` do aplicador (ensaio e aplicação) ficaram só no scratchpad, porque o `.gitignore` exclui `*.log`; os números deles estão transcritos acima.

Reversão, se for preciso: `docs/convenios/migrations/0171_audit_trails_append_only.rollback.sql`, as linhas
`-- reversão:` do cabeçalho da 0172 e as duas linhas do ledger, com os GRANTs do dump de estrutura.
