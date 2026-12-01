// SOMENTE LEITURA na Production: GET sem sessão, sem cookie e sem segredo nas rotas de Convênios/TISS e no cron da S5.
// Não segue redirecionamento. Registra só status, destino (caminho) e tamanho do corpo. Ids dinâmicos = UUID zerado.
const BASE = process.argv[2] ?? 'https://app.qoro.dev';
const Z = '00000000-0000-0000-0000-000000000000';
const pages = ['/convenios', '/convenios/atendimentos', '/convenios/autorizacoes', `/convenios/autorizacoes/${Z}`,
  '/convenios/carteirinhas', '/convenios/conciliacao', '/convenios/configuracao', `/convenios/configuracao/operadoras/${Z}`,
  '/convenios/guias', `/convenios/guias/${Z}`, '/convenios/lotes', `/convenios/lotes/${Z}`, '/convenios/relatorios',
  '/convenios/repasses', '/convenios/solicitacoes', `/convenios/solicitacoes/${Z}`];
const files = [`/financeiro/convenios/arquivos/${Z}`, `/financeiro/convenios/comprovantes/${Z}`,
  `/financeiro/convenios/guias/${Z}/pdf`, `/financeiro/convenios/guias/${Z}/via`, '/financeiro/convenios/relatorios/csv',
  `/financeiro/convenios/solicitacoes/${Z}/pdf`];
const other = ['/api/cron/audit-anchor-seal', '/api/health/tiss-xsd', '/admin/documento', '/configuracoes/assinatura', '/dashboard'];
const rows = [];
for (const [grupo, list] of [['pagina', pages], ['arquivo', files], ['outro', other]]) {
  for (const p of list) {
    const t0 = Date.now();
    const r = await fetch(BASE + p, { redirect: 'manual', headers: { 'user-agent': 'qoro-release-readonly-probe' } });
    const body = await r.arrayBuffer();
    const loc = r.headers.get('location');
    rows.push({ grupo, rota: p.replaceAll(Z, ':id'), status: r.status,
      destino: loc ? new URL(loc, BASE).pathname : null, bytes: body.byteLength, ms: Date.now() - t0 });
  }
}
const vazou = rows.filter((r) => r.grupo !== 'outro' && !(r.status >= 300 && r.status < 400 && r.destino === '/login') && ![401, 403, 404].includes(r.status));
console.log(JSON.stringify({ lido_em: new Date().toISOString(), base: BASE, rotas: rows.length, sem_bloqueio: vazou, rows }, null, 1));
