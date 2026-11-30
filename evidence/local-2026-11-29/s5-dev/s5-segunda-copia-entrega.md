# S5 — entrega da 2ª cópia do selo (Resend DEV), conferida em 29/11/2026 (noite)

Leitura pela API do Resend (`GET /emails/{id}`) com a chave DEV do `.env.local`, sem imprimir a chave nem o corpo.
Scripts: `resend-status.mjs` e `resend-content-check.mjs` (scratchpad da sessão; saída só com campos de entrega,
booleanos e contagens).

| Campo | Valor |
| --- | --- |
| id | `01a22860-dcff-7991-b40b-0936a4411135` |
| último evento | **`delivered`** (o servidor de destino aceitou a mensagem) |
| criado em | 2026-11-29 17:36:06Z |
| remetente | domínio `@qoro.dev` |
| destinatário | `j***@gmail.com` (o `AUDIT_SEAL_COPY_TO` do DEV) |
| assunto | "Qoro DEV — selo diário da trilha de auditoria (2026-11-28) — prova S5" |
| corpo | texto 19.950 caracteres e HTML 20.024; JSON com `version`, `day`, `anchors`, `seal`, `verified` |
| corresponde ao selo | dia 2026-11-28; cabeça da trilha da clínica `944e417e…` e da plataforma `1d6ac01f…` (as da prova 21/21); carimbos DigiCert e Sectigo (2 tokens, no texto e no HTML) |
| dado pessoal | nenhum e-mail pessoal, CPF, telefone, `nome`, `paciente`, `dataNascimento` ou `cpf` no corpo |

**Classificação:** entrega pelo provedor **VERIFICADA** e conteúdo conferido. "Delivered" quer dizer que o servidor
do destinatário aceitou a mensagem. Que ela apareceu na caixa de entrada, e não no spam, só quem lê a caixa confirma;
é a única verificação humana que resta. A frase do resumo da 1ª execução ("a API não informa a entrega") estava
errada: a API informa o último evento.
