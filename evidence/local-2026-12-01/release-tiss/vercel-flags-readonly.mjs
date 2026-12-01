// SOMENTE LEITURA: valores das flags comerciais da Production na Vercel (booleanos/curtos). Lista de clínicas vira só a
// contagem; nenhuma outra variável é lida.
import { spawnSync } from 'node:child_process';
const VC = 'C:/Users/joaom/AppData/Local/Temp/claude/347a669c89a168d1/001c561d-7275-4230-86f4-828cec82f47a/scratchpad/vercel-cli/node_modules/vercel/dist/vc.js';
const P = 'prj_GYB0Y9e02ka9jurpJvF6m0feH3eZ';
const vc = (path) => {
  const r = spawnSync(process.execPath, [VC, 'api', path, '--raw'], { env: { ...process.env, MSYS_NO_PATHCONV: '1' }, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`falha ${path.split('?')[0]}`);
  return JSON.parse(r.stdout);
};
const want = ['SIGNUP_ENABLED', 'ABACATEPAY_NEW_CHECKOUTS_ENABLED', 'ABACATEPAY_CHECKOUT_CLINIC_IDS', 'SAAS_SIGNUP_PROVIDER'];
const envs = vc(`/v10/projects/${P}/env`).envs.filter((v) => want.includes(v.key) && v.target.includes('production'));
for (const v of envs) {
  const d = vc(`/v1/projects/${P}/env/${v.id}?decrypt=true`);
  const val = String(d.value ?? '');
  const shown = v.key === 'ABACATEPAY_CHECKOUT_CLINIC_IDS' ? `(${val.split(',').filter((x) => x.trim()).length} clínica(s) na lista)` : val.slice(0, 20);
  console.log(`${v.key} = ${shown}`);
}
