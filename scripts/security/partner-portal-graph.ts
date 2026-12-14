/**
 * N-03(a). Resolve o código do portal como o projeto. Usado apenas nos testes
 * e na conciliação dos manifestos, nunca no bundle da aplicação.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, relative, resolve } from 'node:path';

import ts from 'typescript';

const segment = 'src/app/(app)/parceiro';
const invite = segment + '/convite';
const saga = 'src/contexts/identity/internal/partner-accept.ts';
const database = 'src/lib/db/index.ts';
// Só a chamada da ação pública para a saga versionada. Não há Storage de parceiro neste produto.
const acceptedEdge = {
  from: invite + '/actions.ts',
  to: saga,
  fromHash: '768530f2dcdc6b196fa734b9afd68ef5ffbd0739d1aa7a37c162a792276011bb',
  toHash: 'fb8c412b0fed41757cfe2544af13825167ebd0ef78e8def246f59cc380fdd057',
};
const forbidden = new Set([
  'src/lib/auth/tenant-context.ts',
  'src/lib/auth/partner-resume.ts',
  'src/lib/platform-settings/index.ts',
  'src/contexts/identity/internal/partner-login.ts',
  saga,
  'src/lib/auth/supabase-admin.ts',
  'src/lib/db/tenant.ts',
  'src/lib/storage/clinical.ts',
]);
const normalize = (name: string) => name.replaceAll('\\', '/');
const hash = (source: string) =>
  createHash('sha256').update(source.replaceAll('\r\n', '\n')).digest('hex');

function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const file = folder + '/' + entry.name;
    return entry.isDirectory()
      ? sourceFiles(file)
      : /\.[cm]?[jt]sx?$/.test(file) && !/\.(?:test|spec|d)\.tsx?$/.test(file)
        ? [file]
        : [];
  });
}

// Também usado pelo conferente do build para rotas, layouts, ações e respectivos workers.
export function comparePartnerEntries(expected: string[], actual: string[]) {
  const source = new Set(expected);
  const built = new Set(actual);
  return [
    ...[...source].filter((item) => !built.has(item)).map((item) => 'ausente no build: ' + item),
    ...[...built].filter((item) => !source.has(item)).map((item) => 'ausente no código: ' + item),
  ].sort();
}

export function inspectPartnerPortal(readText = (file: string) => readFileSync(file, 'utf8')) {
  const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile);
  if (config.error) throw new Error('tsconfig.json inválido');
  const { options, errors } = ts.convertCompilerOptionsFromJson(
    config.config.compilerOptions,
    process.cwd(),
  );
  if (errors.length) throw new Error('Opções TypeScript inválidas');
  const modules = new Map<string, ts.SourceFile>();
  const issues = new Set<string>();
  const edges: { file: string; to: string; names: string[] }[] = [];
  const exemptions: (typeof acceptedEdge)[] = [];
  const read = (file: string) => {
    const cached = modules.get(file);
    if (cached) return cached;
    const source = ts.createSourceFile(file, readText(file), ts.ScriptTarget.Latest, true);
    modules.set(file, source);
    return source;
  };
  const files = sourceFiles(segment).sort();
  const routes = files.filter((file) => /\/(?:layout|page|route)\.[jt]sx?$/.test(file));
  const actions = files.filter((file) =>
    read(file).statements.some(
      (node) =>
        ts.isExpressionStatement(node) &&
        ts.isStringLiteral(node.expression) &&
        node.expression.text === 'use server',
    ),
  );
  const actionNames: string[] = [];
  for (const file of actions) {
    for (const node of read(file).statements) {
      if ((ts.isExportDeclaration(node) && !node.isTypeOnly) || ts.isExportAssignment(node))
        issues.add('rever ação: ' + file);
      if (
        !ts.canHaveModifiers(node) ||
        !ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      )
        continue;
      if (ts.isFunctionDeclaration(node) && node.name)
        actionNames.push(file + '#' + node.name.text);
      else if (!ts.isTypeAliasDeclaration(node) && !ts.isInterfaceDeclaration(node))
        issues.add('rever ação: ' + file);
    }
  }
  const layouts = [
    'src/app/layout.tsx',
    'src/app/(app)/layout.tsx',
    ...routes.filter((file) => file.includes('/layout.')),
  ];
  const entries = [...new Set([...routes, ...actions, ...layouts, 'src/middleware.ts'])];
  for (const file of new Set([...files, ...layouts])) {
    if (
      read(file).statements.some(
        (node) =>
          ts.isVariableStatement(node) &&
          node.declarationList.declarations.some(
            (d) =>
              d.name.getText() === 'runtime' &&
              (!d.initializer ||
                !ts.isStringLiteral(d.initializer) ||
                d.initializer.text !== 'nodejs'),
          ),
      )
    )
      issues.add('runtime: ' + file);
  }
  const seen = new Set<string>();
  function walk(file: string, scope: 'invite' | 'portal' | 'middleware') {
    const id = scope + ':' + file;
    if (seen.has(id)) return;
    seen.add(id);
    const source = read(file);
    const deny = (name: string) => issues.add(file + ' -> ' + name);
    if (
      scope === 'middleware' &&
      /\b(?:SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY)\b/.test(source.text)
    )
      deny('service role');
    function visitEdge(spec: string, names: string[]) {
      if (isBuiltin(spec)) return;
      if (spec.endsWith('.css') && spec.startsWith('.') && existsSync(resolve(dirname(file), spec)))
        return;
      const found = ts.resolveModuleName(spec, resolve(file), options, ts.sys).resolvedModule;
      if (!found) {
        deny('sem resolução: ' + spec);
        return;
      }
      if (found.isExternalLibraryImport) {
        if (
          (spec === 'next/server' || spec === 'next/server.js') &&
          (names.includes('after') || names.includes('*'))
        )
          deny('after');
        if (scope === 'middleware' && spec.startsWith('@supabase/')) deny(spec);
        if (file !== database && (spec === 'postgres' || spec === 'drizzle-orm/postgres-js'))
          deny(spec);
        return;
      }
      const to = normalize(relative(process.cwd(), found.resolvedFileName));
      edges.push({ file, to, names });
      if (!to.startsWith('src/') || to.endsWith('.d.ts')) {
        deny(to);
        return;
      }
      if (
        scope === 'invite' &&
        file === acceptedEdge.from &&
        to === acceptedEdge.to &&
        hash(source.text) === acceptedEdge.fromHash &&
        hash(read(to).text) === acceptedEdge.toHash
      ) {
        exemptions.push(acceptedEdge);
        return;
      }
      if (names.includes('uploadStorageFile')) deny('uploadStorageFile');
      if (forbidden.has(to) || (scope === 'middleware' && to.startsWith('src/lib/db/'))) {
        deny(to);
        return;
      }
      if (
        to === database &&
        names.some((name) => ['db', 'dbAdmin', 'dbWorker', '*', 'default'].includes(name))
      )
        deny(to + ' ' + names.join(','));
      walk(to, scope);
    }
    function visit(node: ts.Node) {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) return;
        const imported = ts.isImportDeclaration(node);
        if (imported ? node.importClause?.isTypeOnly : node.isTypeOnly) return;
        const bindings = imported ? node.importClause?.namedBindings : node.exportClause;
        const names: string[] = [];
        if (imported && node.importClause?.name) names.push('default');
        if (bindings && 'elements' in bindings) {
          for (const e of bindings.elements)
            if (!e.isTypeOnly) names.push((e.propertyName ?? e.name).text);
          if (bindings.elements.length && !names.length) return;
        } else if (bindings || !imported) names.push('*');
        visitEdge(node.moduleSpecifier.text, names);
      } else if (
        ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
      ) {
        const arg = node.arguments[0];
        if (!arg || !ts.isStringLiteralLike(arg)) deny('importação não literal');
        else visitEdge(arg.text, ['*']);
      } else if (
        ts.isImportEqualsDeclaration(node) &&
        !node.isTypeOnly &&
        ts.isExternalModuleReference(node.moduleReference)
      ) {
        const arg = node.moduleReference.expression;
        if (ts.isStringLiteral(arg)) visitEdge(arg.text, ['*']);
        else deny('importação não literal');
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  for (const entry of entries) {
    const isInvite = entry === invite + '/page.tsx' || entry === acceptedEdge.from;
    if (!isInvite && entry.startsWith(segment + '/')) {
      const guarded = read(entry).statements.some((node) => {
        if (
          !ts.isFunctionDeclaration(node) ||
          !node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
        )
          return false;
        const first = node.body?.statements[0];
        return (
          first &&
          ts.isReturnStatement(first) &&
          first.expression &&
          ts.isCallExpression(first.expression) &&
          first.expression.expression.getText() === 'runInPartnerScope'
        );
      });
      if (!guarded) issues.add('sem guarda: ' + entry);
    }
    walk(entry, entry === 'src/middleware.ts' ? 'middleware' : isInvite ? 'invite' : 'portal');
  }
  if (exemptions.length !== 1) issues.add('rever exceção da saga de convite');
  const hashes = Object.fromEntries(
    [...modules].map(([file, source]) => [file, hash(source.text)]),
  );
  return {
    version: ts.version,
    routes,
    layouts,
    actions,
    actionNames,
    entries,
    edges,
    exemptions,
    hashes,
    issues: [...issues],
  };
}
