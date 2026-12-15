// Apenas dados de teste de uma clínica A ou B na instalação descartável de QA.
export function provaEditor(raw, clinicas, papel) {
  if (!['A', 'B'].includes(papel)) throw Error('papel');
  const outro = papel === 'A' ? 'B' : 'A';
  const proximo = clinicas[papel].paciente,
    alheio = clinicas[outro].paciente;
  if (
    ![proximo, alheio].every(
      (x) => typeof x === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x),
    ) ||
    proximo === alheio
  )
    throw Error('massa');
  const html = raw
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');
  const campos = [...html.matchAll(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi)];
  const marca = (s, k) => s.replace(/\s+/g, ' ').trim() === 'QA ' + k;
  const completo = campos.some(
    ([, attrs, v]) => /(?:^|\s)disabled(?:\s|=|$)/i.test(attrs) && marca(v, papel),
  );
  const volta = (id) =>
    [...html.matchAll(/<a\b[^>]*?\shref=["']([^"']+)["']/gi)].some(
      ([, href]) => href === '/pacientes/' + id + '?tab=prontuarios',
    );
  const assinado = /Prontuário\s*(?:\(assinado\)|assinado\s*[-—]\s*somente leitura)/i.test(
    html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '),
  );
  const estranho =
    volta(alheio) ||
    campos.some(([, , v]) => marca(v, outro)) ||
    new RegExp('"observacoes"\\s*:\\s*"QA ' + outro + '"').test(raw.replaceAll('\\"', '"'));
  return { assinado, completo, retorno: volta(proximo), estranho };
}
export function julgarRepeticao(a, b, d) {
  if (!d.efeitoUnico) return [false, 'Houve alteração adicional na comparação final.'];
  if (
    !d.mesma ||
    !d.sobreposicao ||
    ![a, b].every((r) => r.aceito === true && [200, 303].includes(r.status))
  )
    return [null, 'Não há duas confirmações simultâneas aceitas na mesma sessão.'];
  return [
    true,
    'Duas confirmações aceitas com retorno ao financeiro, mesma sessão e um único efeito.',
  ];
}
