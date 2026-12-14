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
 *
 * E1-ERR-2: "chama `notFound()`" inclui o 404 dado por um helper (ex.: `guardAdminAccess()`, chamado no topo de
 * toda página do admin), descoberto por ponto fixo em `src/lib/test/not-found-graph.ts`, sem comentários. Por isso
 * todo o admin está bloqueado e não recebe `loading.tsx`. Um `layout.tsx` que dá 404 abaixo da rota também bloqueia.
 * Limites (escapam da detecção): reexportação, import de namespace com chamada por membro e chamada dinâmica
 * (`import()`, função guardada em variável). Alias de import é seguido.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

import { analisar404, lerFontes } from '@/lib/test/not-found-graph';

const APP_DIR = resolve(process.cwd(), 'src/app');
const analise = analisar404(lerFontes(resolve(process.cwd(), 'src')));
/** Arquivos de rota (page/layout) que dão 404, relativos a `src/app`. */
const rotas404 = [...analise.modulos]
  .filter((m) => /^app\/.*(^|\/)(page|layout)\.tsx$/u.test(m))
  .map((m) => m.slice('app/'.length));

/**
 * Bloqueadas pela HTTP-001: a própria página ou uma descendente dá 404 (direto ou por helper), ou um layout
 * abaixo da rota dá 404.
 */
const BLOQUEADAS_HTTP_001 = [
  '(admin)/admin',
  '(admin)/admin/audit',
  '(admin)/admin/billing',
  '(admin)/admin/billing/operacao',
  '(admin)/admin/clinicas',
  '(admin)/admin/clinicas/[id]',
  '(admin)/admin/config',
  '(admin)/admin/conversas-ia',
  '(admin)/admin/documento',
  '(admin)/admin/feedbacks',
  '(admin)/admin/feedbacks/[id]',
  '(admin)/admin/metricas',
  '(admin)/admin/saude',
  '(admin)/admin/suporte',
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

  it('a descoberta de helpers encontra o guardAdminAccess (a busca não quebrou em silêncio)', () => {
    expect([...analise.helpers]).toContain('guardAdminAccess');
    expect(rotas404).toContain('(admin)/admin/audit/page.tsx');
  });

  it('as rotas sem esqueleto são exatamente as bloqueadas pela HTTP-001', () => {
    const sem = pageDirs
      .filter((d) => !temLoadingAcima(d))
      .map(rel)
      .sort();
    expect(sem).toEqual([...BLOQUEADAS_HTTP_001].sort());
  });

  it.each(BLOQUEADAS_HTTP_001)('%s continua de fato bloqueada pela HTTP-001', (rota) => {
    // Se a rota deixar de ter 404 abaixo dela, sai da lista e ganha esqueleto. Página: na própria rota ou abaixo.
    // Layout: só ABAIXO da rota (o layout da própria rota envolve o loading.tsx dela).
    const bloqueios = rotas404.filter((r) => {
      const seg = r.split('/').slice(0, -1).join('/');
      const ehLayout = r.endsWith('/layout.tsx');
      return ehLayout ? seg.startsWith(`${rota}/`) : seg === rota || seg.startsWith(`${rota}/`);
    });
    expect(bloqueios.length).toBeGreaterThan(0);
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
