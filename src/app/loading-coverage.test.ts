/**
 * Etapa 1 (E1-ERR) — catraca da cobertura de `loading.tsx` nas telas do shell e do admin.
 *
 * Toda página do shell e do admin tem um `loading.tsx` no próprio segmento ou num ancestral, EXCETO as listadas
 * abaixo. A lista é exata nos dois sentidos: uma rota nova sem esqueleto reprova, e uma rota que ganhou esqueleto
 * tem de sair da lista.
 *
 * Por que há exceções: a HTTP-001 (`not-found-status.test.ts`) proíbe `loading.tsx` em qualquer segmento acima de
 * uma página que chama `notFound()`, porque o Suspense faz o shell sair com status 200 antes do 404. Essas rotas
 * ficam sem esqueleto até uma reestruturação que isole a página de lista do detalhe (fora desta fatia).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

const APP_DIR = resolve(process.cwd(), 'src/app');

/** Bloqueadas pela HTTP-001: a própria página ou uma descendente chama `notFound()`. */
const BLOQUEADAS_HTTP_001 = [
  '(admin)/admin',
  '(admin)/admin/clinicas',
  '(admin)/admin/clinicas/[id]',
  '(admin)/admin/feedbacks',
  '(admin)/admin/feedbacks/[id]',
  '(app)/(shell)/convenios',
  '(app)/(shell)/convenios/autorizacoes',
  '(app)/(shell)/convenios/autorizacoes/[authorizationId]',
  '(app)/(shell)/convenios/configuracao',
  '(app)/(shell)/convenios/configuracao/operadoras/[insurerId]',
  '(app)/(shell)/convenios/guias',
  '(app)/(shell)/convenios/guias/[guideId]',
  '(app)/(shell)/convenios/lotes',
  '(app)/(shell)/convenios/lotes/[batchId]',
  '(app)/(shell)/convenios/solicitacoes',
  '(app)/(shell)/convenios/solicitacoes/[requestId]',
  '(app)/(shell)/conversas',
  '(app)/(shell)/conversas/[id]',
  '(app)/(shell)/documentacao',
  '(app)/(shell)/documentacao/[topic]',
  '(app)/(shell)/pacientes',
  '(app)/(shell)/pacientes/[id]',
  '(app)/(shell)/pacientes/[id]/prontuarios/[pid]',
];

/**
 * Admin ainda sem esqueleto (próxima fatia). O guarda do admin dá `notFound()` no layout; falta provar que o
 * esqueleto abaixo dele mantém o 404 para quem não é super_admin AAL2.
 */
const PENDENTES_ADMIN = [
  '(admin)/admin/audit',
  '(admin)/admin/billing',
  '(admin)/admin/billing/operacao',
  '(admin)/admin/config',
  '(admin)/admin/conversas-ia',
  '(admin)/admin/documento',
  '(admin)/admin/metricas',
  '(admin)/admin/saude',
];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const rel = (p: string) => relative(APP_DIR, p).split(sep).join('/');

const pageDirs = walk(APP_DIR)
  .filter((f) => f.endsWith(`${sep}page.tsx`))
  .map((f) => dirname(f))
  .filter((d) => /^\((admin|app)\)\/(admin|\(shell\))(\/|$)/u.test(rel(d)));

function temLoadingAcima(dir: string): boolean {
  for (let d = dir; d.startsWith(APP_DIR); d = dirname(d)) {
    if (existsSync(join(d, 'loading.tsx'))) return true;
    if (dirname(d) === d) break;
  }
  return false;
}

describe('E1-ERR — cobertura de loading.tsx no shell e no admin', () => {
  it('encontra as páginas do shell e do admin (o teste não é vazio)', () => {
    expect(pageDirs.length).toBeGreaterThan(40);
  });

  it('as rotas sem esqueleto são exatamente as bloqueadas pela HTTP-001 e as pendentes do admin', () => {
    const sem = pageDirs
      .filter((d) => !temLoadingAcima(d))
      .map(rel)
      .sort();
    expect(sem).toEqual([...BLOQUEADAS_HTTP_001, ...PENDENTES_ADMIN].sort());
  });

  it.each(BLOQUEADAS_HTTP_001)('%s continua de fato bloqueada pela HTTP-001', (rota) => {
    // Se a rota deixar de ter `notFound()` abaixo dela, sai da lista e ganha esqueleto.
    const raiz = join(APP_DIR, rota);
    const comNotFound = walk(raiz).filter(
      (f) => f.endsWith(`${sep}page.tsx`) && readFileSync(f, 'utf8').includes('notFound()'),
    );
    expect(comNotFound.length).toBeGreaterThan(0);
  });

  it.each([
    ['(app)/(shell)/account/security', 'detail'],
    ['(app)/(shell)/convenios/atendimentos', 'table'],
    ['(app)/(shell)/convenios/carteirinhas', 'cards'],
    ['(app)/(shell)/convenios/conciliacao', 'cards'],
    ['(app)/(shell)/convenios/relatorios', 'table'],
    ['(app)/(shell)/convenios/repasses', 'table'],
  ])('%s usa o PageSkeleton %s', (rota, variante) => {
    const arquivo = join(APP_DIR, rota, 'loading.tsx');
    expect(existsSync(arquivo), `${rota}/loading.tsx`).toBe(true);
    expect(readFileSync(arquivo, 'utf8')).toContain(`<PageSkeleton variant="${variante}" />`);
  });
});
