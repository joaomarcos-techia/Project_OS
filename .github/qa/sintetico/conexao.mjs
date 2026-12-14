/** Somente o intermediário desta execução. A senha nasce dentro do trabalho. */
export function conexao(papel, valor) {
  if (!['postgres', 'qoro_runtime'].includes(papel) || !/^[a-f0-9]{64}$/.test(valor))
    throw new Error('Parâmetros de conexão inválidos');
  const url = new URL('postgres://127.0.0.1:55714/postgres');
  url.username = papel + '.c9local';
  url.password = valor;
  return url.href;
}
