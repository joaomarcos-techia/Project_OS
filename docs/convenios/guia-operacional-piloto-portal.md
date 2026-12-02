# Guia operacional do piloto: faturar convênio pelo portal da operadora com o XML do Qoro

Para quem fatura na clínica piloto e para quem acompanha pelo Qoro. Vale só depois do GO de ativação (P15.8) e
**não** é homologação: o aceite de uma operadora real é a B5 (`pacote-homologacao-operadora-b5.md`). Nada aqui
envia dado a operadora por conta do Qoro: **quem envia é a clínica, no portal da operadora**.

## 1. Antes do primeiro lote (no dia da configuração)

| # | Item | Onde | Quem |
| --- | --- | --- | --- |
| 1 | Operadoras que a clínica já fatura e, de cada uma, se o portal **aceita upload de XML TISS** (lote de guias) | conversa com a clínica | clínica |
| 2 | Registro ANS da operadora e **código do prestador** da clínica nela | Convênios › Configuração › Operadoras | clínica |
| 3 | Versão TISS que a operadora aceita (o Qoro gera **4.03.00**) e regras próprias do manual dela | §4.3 do pacote B5 | clínica |
| 4 | Contrato: procedimentos TUSS, valores, vigência, exigência de autorização | Convênios › Configuração › contrato da operadora | clínica, com o Qoro |
| 5 | Profissional: conselho, número e UF (sem CPF) | Convênios › Configuração | clínica |
| 6 | Operadora em envio **manual** (sem credencial de webservice) | Convênios › Configuração › Operadoras | Qoro confere |
| 7 | Quem fatura e com qual papel (owner, gestor, recepção, financeiro, profissional) | §1 item 12 da P15.8 | clínica |

Se o portal da operadora **não** aceita XML, o piloto com ela fica para a conferência dos dados e do valor: a guia
é digitada no portal como hoje e o Qoro serve de conferência, sem envio de arquivo.

## 2. Ciclo de uma guia, passo a passo

| Passo | Na clínica | No Qoro |
| --- | --- | --- |
| 1. Atendimento | atende como hoje | o atendimento de convênio aparece em Convênios › Atendimentos |
| 2. Autorização (quando o contrato exige) | pede no portal da operadora | registra a senha e a validade em Convênios › Autorizações |
| 3. Guia | confere os campos | Consulta ou SP/SADT em Convênios › Guias; a guia guarda um retrato do que foi emitido |
| 4. Lote | escolhe as guias da mesma operadora | Convênios › Lotes › Montar lote |
| 5. XML | — | "Gerar e validar XML": valida no XSD oficial 4.03.00 e calcula o hash do epílogo; "Baixar XML" |
| 6. Envio | **sobe o XML no portal da operadora** | "Marcar como enviado": como foi enviado (portal, data, número do envio) |
| 7. Protocolo | copia o protocolo e o recibo do portal | "Registrar protocolo": número e recibo anexado (o SHA-256 do recibo vira a evidência) |
| 8. Retorno | baixa o demonstrativo no portal | "Importar demonstrativo XML" ou "Registrar pagamento" / "Registrar glosa" |
| 9. Glosa | decide se recorre | recurso: escolher as glosas em aberto, escrever a justificativa, preparar; registrar data e protocolo do envio do recurso |

"Enviado" não é "recebido": o valor fica a receber da operadora até o pagamento ou a glosa.

## 3. Regras que evitam cobrança duplicada

- **Cada guia vai por um caminho só.** A guia que sai pelo Qoro não é enviada também pelo processo antigo, e
  vice-versa. Combinar por operadora: no piloto, tudo dela passa pelo Qoro ou nada passa.
- O banco garante:
  - a mesma guia não entra em dois lotes ativos;
  - o número da guia é único por operadora (com chave de idempotência);
  - o protocolo de lote é único por operadora;
  - uma guia substituída só tem uma substituta.
- O lote é imutável depois do XML: correção vira **nova versão** do lote, nunca sobrescrita.
- O Qoro **nunca reenvia sozinho**. Na dúvida se um lote chegou, conferir no portal antes de qualquer reenvio.

## 4. Se a operadora rejeitar

| Situação | O que fazer |
| --- | --- |
| Portal recusa o arquivo (estrutura, versão, hash) | não insistir; registrar a mensagem do portal; mandar ao Qoro o arquivo e a mensagem; faturar essas guias pelo processo de sempre **e** cancelar o lote no Qoro, para não haver dois caminhos |
| Lote aceito, guia glosada | registrar a glosa (ou importar o demonstrativo); recorrer pelo Qoro se cabível |
| Divergência de valor | conferir o contrato no Qoro contra o demonstrativo; o Qoro não ajusta valor por conta própria |
| Portal fora do ar | tentar depois; nada muda no Qoro até o envio real |

Toda rejeição é dado da B5: a mensagem exata, a versão e o SHA do Qoro entram no registro do piloto (fora do
repositório público).

## 5. Parar o piloto (reversão)

O fundador desliga o módulo da clínica no console do super admin (TOTP novo e motivo). Os
registros ficam preservados e consultáveis. Guias já enviadas pelo portal seguem o curso normal na operadora. A
clínica volta ao processo de sempre. Detalhe: §6 de `ativacao-piloto-p15-8.md`.

## 6. O que fica para a B5 (operadora real)

O que este piloto pode provar, por operadora: aceite do XML pelo portal (P15.3/P15.4: Consulta e SP/SADT), retorno
com protocolo e demonstrativo, e glosas reais para a classificação (P13.6). O envio pelo webservice (P9.4) e a
configuração por operadora (P2.5) seguem o roteiro H22–H26 do pacote B5, com credencial de **homologação** da
operadora e participação da clínica. Sem o documento de aceite da operadora, nada é "homologado".
