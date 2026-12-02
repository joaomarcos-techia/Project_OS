# QA-1 · pré-voo offline

O supervisor reserva uma identidade de 32 dígitos hexadecimais minúsculos, uma porta de loopback e um diretório privado fora de qualquer worktree, com o sufixo `qoro-qa-integrado/<identidade>`. A reserva e a criação do diretório cabem ao supervisor. A identidade e a porta esperadas chegam como argumentos independentes do JSON verificado. O pré-voo não provisiona serviços.

O contrato v1 está em `expectedManifest`, em `manifest.mjs`. Ele lista os únicos campos aceitos e as URLs literais de app, banco, Auth, Data API, Storage, SMTP e simulador. O projeto, a rede, o volume e os nomes internos dos serviços incorporam a identidade. O manifesto não contém credenciais. Ver um nome interno esperado no arquivo não atesta o dono do serviço em execução. A verificação da rede e das respostas dos serviços pertence à próxima fase.

## Execução

O supervisor confiável inicia o Python já disponível por caminho absoluto, com `-I -S`, diretório da execução e ambiente explícito vazio. Se necessário, o supervisor Windows pode fornecer o SystemRoot do próprio sistema. Documentos JSON chegam pela entrada padrão. Os caminhos de Python, Node e do validador são selecionados pelo supervisor e não vêm do manifesto. Não iniciar Node diretamente em ambiente de desenvolvimento com variáveis herdadas. O lançador recusa nomes inesperados antes de iniciar Node e constrói o ambiente do filho com o diretório obtido da API do Windows nessa plataforma e sem variáveis em POSIX. O processo lê apenas o manifesto e metadados locais de diretórios.

```text
<python-absoluto> -I -S <checkout>/scripts/qa-integrado/preflight.py <node-absoluto> <identidade-reservada> <porta-reservada>
```

Código 0 aprova apenas o contrato offline. Falhas terminam com código diferente de zero. A saída não reproduz os valores reprovados. Os casos de teste geram contratos inventados, espaços temporários independentes e processos com ambiente sintético:

```powershell
python -I -S scripts/qa-integrado/test_preflight.py (Get-Command node.exe).Source
```

Requer Node com suporte nativo à leitura de TypeScript, para reutilizar a classificação de bancos do projeto. O lançador usa exclusivamente a biblioteca padrão do Python. A inicialização de Auth, a atestação dos containers e a execução de migrations dependem da fase autorizada seguinte.

# QA-2 · contenção local

`prova-rede-desktop.py` roda o QA-1 e prova a contenção no Docker Desktop Linux do Windows. Usa o contexto `desktop-linux` com uma configuração vazia da CLI e somente a imagem local fixada por digest, com o entrypoint `node`, sem pull. Não executa o serviço da imagem. O módulo `qa2-probe.mjs` faz o papel de serviço HTTP sintético e roda com `node --input-type=module -e`.

Cada execução cria somente recursos marcados com `io.qoro.qa.run=<identidade>`. São duas redes `--internal` com gateway isolado e sem IPv6, dois volumes e containers sem capacidades, com raiz somente leitura, limites de memória, CPU e processos e sem portas publicadas. Serviços e sonda rodam como usuário 65534. Os dois carimbadores rodam como root, sem rede, só para gravar o volume antes da partida dos serviços. A prova cobre:

- tráfego permitido para o simulador interno, com uma linha SQLite e um objeto privado lidos de volume somente leitura;
- recusa (`ENETUNREACH`) dos sete efeitos simulados (cobrança, estorno, WhatsApp, e-mail, IA, TISS e webhook) e de um redirecionamento para a rede da sentinela, além da ausência de rota IPv4 padrão;
- contagem zero na sentinela depois do controle positivo;
- parada e reinício com o mesmo volume;
- inventário final vazio, redescoberto pela etiqueta.

```powershell
python -I -B scripts/qa-integrado/prova-rede-desktop.py <diretório-de-evidências>
python -I -B scripts/qa-integrado/prova-rede-desktop.py <diretório-de-evidências> --recover <identidade>
```

O segundo comando remove apenas os recursos de uma execução interrompida. A prova não sobe PostgreSQL da aplicação, Auth, RLS, migrations nem o produto Storage. Essas etapas dependem da autorização `QORO-1202-02-QA`.
