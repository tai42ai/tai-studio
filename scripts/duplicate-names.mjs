#!/usr/bin/env node
// Refuse a public name two packages of the workspace both define. A definition is an exported
// top-level declaration in a package's product source, its generated modules among it. A
// re-export is none, and neither is a name assigned the same name of an imported module
// (`export const a = ns.a`). A value and a type are compared apart, since one name may stand for
// both. The baseline holds the packages that define each duplicate name; a package it does not
// hold, and an entry that no longer holds, both fail.
//
// Usage: node scripts/duplicate-names.mjs [--update-baseline]

import { readFileSync } from 'node:fs';
import { relative } from 'node:path';

import ts from 'typescript';

import { fail } from './gate-error.mjs';
import { REPO_ROOT, runCheck } from './tree-check.mjs';

const BASELINE = 'scripts/duplicate-names-baseline.json';
const SOURCES = ['apps/*/src/**/*', 'packages/*/src/**/*', 'packages/features/*/src/**/*'];
const NOT_PRODUCT = ['**/*.test.*', '**/test-*', '**/*.d.ts'];

const namesBoundBy = (binding) =>
  ts.isIdentifier(binding)
    ? [binding.text]
    : binding.elements.flatMap((element) => (element.name ? namesBoundBy(element.name) : []));

// Each name a statement declares, as `[space, name, assigned]`: `assigned` is what the name as a
// whole is assigned, if anything.
function namesDeclaredBy(statement) {
  if (ts.isInterfaceDeclaration(statement)) {
    return [['type', statement.name.text]];
  }
  if (ts.isTypeAliasDeclaration(statement)) {
    return [['type', statement.name.text, statement.type]];
  }
  if (ts.isFunctionDeclaration(statement) && statement.name) {
    return [['value', statement.name.text]];
  }
  if ((ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) && statement.name) {
    return [
      ['value', statement.name.text],
      ['type', statement.name.text],
    ];
  }
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap(({ name, initializer }) =>
      ts.isIdentifier(name)
        ? [['value', name.text, initializer]]
        : namesBoundBy(name).map((bound) => ['value', bound]),
    );
  }
  return [];
}

// `export default` exports the default slot, never the name.
function exportsItsName(statement) {
  const kinds = statement.modifiers?.map((modifier) => modifier.kind) ?? [];
  return (
    kinds.includes(ts.SyntaxKind.ExportKeyword) && !kinds.includes(ts.SyntaxKind.DefaultKeyword)
  );
}

// The local names of the modules imported whole, `import * as ns`.
function importedModules(statements) {
  return new Set(
    statements
      .filter((s) => ts.isImportDeclaration(s))
      .map((s) => s.importClause?.namedBindings)
      .filter((bindings) => bindings && ts.isNamespaceImport(bindings))
      .map((bindings) => bindings.name.text),
  );
}

// The name `assigned` reads straight off one of `modules`: `a` for `ns.a`, none for any other.
function memberOfModule(assigned, modules) {
  if (!assigned) return undefined;
  let object, member;
  if (ts.isPropertyAccessExpression(assigned)) {
    ({ expression: object, name: member } = assigned);
  } else if (
    ts.isTypeReferenceNode(assigned) &&
    !assigned.typeArguments &&
    ts.isQualifiedName(assigned.typeName)
  ) {
    ({ left: object, right: member } = assigned.typeName);
  }
  return object && ts.isIdentifier(object) && modules.has(object.text) ? member.text : undefined;
}

// The names a module defines and exports, as `<space> <name>`, each under its exported name.
export function exportedDefinitions(path, text) {
  const { statements } = ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
  const listed = statements
    .filter((s) => ts.isExportDeclaration(s) && !s.moduleSpecifier && s.exportClause?.elements)
    .flatMap((s) => [...s.exportClause.elements])
    .map((e) => ({ local: (e.propertyName ?? e.name).text, exported: e.name.text }))
    .filter((e) => e.exported !== 'default');
  const modules = importedModules(statements);
  return statements.flatMap((statement) =>
    namesDeclaredBy(statement).flatMap(([space, name, assigned]) => {
      const member = memberOfModule(assigned, modules);
      return [
        ...(exportsItsName(statement) ? [name] : []),
        ...listed.filter((e) => e.local === name).map((e) => e.exported),
      ]
        .filter((exported) => exported !== member)
        .map((exported) => `${space} ${exported}`);
    }),
  );
}

// Each name more than one package defines, with the packages, both in order.
export function duplicateNames(root) {
  const files = ts.sys.readDirectory(root, ['.ts', '.tsx'], NOT_PRODUCT, SOURCES);
  if (files.length === 0) fail(`no source file found under ${root}`);
  const packages = new Map();
  for (const file of files) {
    const path = relative(root, file);
    const owner = path.slice(0, path.indexOf('/src/'));
    for (const name of exportedDefinitions(path, readFileSync(file, 'utf8'))) {
      packages.set(name, (packages.get(name) ?? new Set()).add(owner));
    }
  }
  return Object.fromEntries(
    [...packages]
      .filter(([, owners]) => owners.size > 1)
      .map(([name, owners]) => [name, [...owners].sort()])
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

runCheck(import.meta.url, () => {
  const found = duplicateNames(REPO_ROOT);
  return {
    baseline: BASELINE,
    found,
    describe: (name) => `defined in ${found[name].join(', ')}`,
    count: Object.keys(found).length,
    title: 'duplicate public names',
  };
});
