import assert from 'node:assert/strict';
import { test } from 'node:test';

import { exportedDefinitions, duplicateNames } from './duplicate-names.mjs';
import { GateError } from './gate-error.mjs';
import { runOnTree, workspace } from './workspace-fixture.mjs';

test('every exported declaration defines its name, a re-export, a default export and a local one do not', () => {
  const text = [
    'export function a() {}',
    'export const b = 1, c = 2;',
    'export class D {}',
    'export interface E {}',
    'export type F = string;',
    'function g() {}',
    'export { g };',
    'const inner = 1;',
    'export { inner as outer };',
    'export const { j, k: [l] } = source;',
    "export { h } from './h';",
    "import { i } from './i';",
    'export { i };',
    'function local() {}',
    'export { local as default };',
    'export default function main() {}',
  ].join('\n');
  assert.deepEqual(exportedDefinitions('x.ts', text), [
    'value a',
    'value b',
    'value c',
    'value D',
    'type D',
    'type E',
    'type F',
    'value g',
    'value outer',
    'value j',
    'value l',
  ]);
});

test('a name read straight off an imported module defines nothing under that name', () => {
  const text = [
    "import * as ns from './ns';",
    "import type * as types from 'types';",
    'export const a = ns.a;',
    'export const b: string = ns.b;',
    'export type C = ns.C;',
    'export type D = types.D;',
    'const e = ns.e;',
    'export { e };',
    'const inner = ns.f;',
    'export { inner as f };',
  ].join('\n');
  assert.deepEqual(exportedDefinitions('x.ts', text), []);
});

test('every other assignment defines its name', () => {
  const text = [
    "import * as ns from './ns';",
    "import held, { Held } from './held';",
    'const local = { h: 1 };',
    'export const a = ns.other;',
    'export const b = ns.b();',
    'export const c = [ns.c];',
    'export const d = ns.d ?? 1;',
    'export const e = ns.inner.e;',
    'export const f = Held.f;',
    'export const g = held.g;',
    'export const h = local.h;',
    'export const i = unbound.i;',
    'export const { j } = ns.j;',
    'export type K = ns.Other;',
    'export type L = ns.L<string>;',
    'export type M = ns.M | null;',
    'export type N = Held.N;',
    'const o = ns.o;',
    'export { o as renamed };',
  ].join('\n');
  assert.deepEqual(exportedDefinitions('x.ts', text), [
    ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map((name) => `value ${name}`),
    ...['K', 'L', 'M', 'N'].map((name) => `type ${name}`),
    'value renamed',
  ]);
});

test('a name two packages define is a duplicate, generated or not; one package or a test file makes none', (t) => {
  const root = workspace(t, {
    'packages/one/src/a.ts': 'export const twice = 1;\nexport const once = 1;',
    'packages/one/src/b.ts': 'export const once = 2;',
    'packages/features/two/src/a.tsx': 'export const twice = 2;\nexport type once = string;',
    'apps/three/src/a.test.ts': 'export const twice = 3;',
    'packages/one/src/generated/routes.ts': 'export const route = 1;',
    'packages/features/two/src/route.ts': 'export const route = 2;',
    'packages/one/src/generated/open-schemas.ts': 'export const schema = 1;',
    'packages/features/two/src/schema.ts': 'export const schema = 2;',
    'packages/one/dist/a.ts': 'export const built = 1;',
  });
  assert.deepEqual(duplicateNames(root), {
    'value route': ['packages/features/two/src/route.ts', 'packages/one/src/generated/routes.ts'],
    'value schema': [
      'packages/features/two/src/schema.ts',
      'packages/one/src/generated/open-schemas.ts',
    ],
    'value twice': ['packages/features/two/src/a.tsx', 'packages/one/src/a.ts'],
  });
});

test('the check fails on a duplicate name, with the files that define it, and passes without one', (t) => {
  const one = { 'packages/one/src/a.ts': 'export const twice = 1;' };
  const red = runOnTree(t, 'duplicate-names.mjs', {
    ...one,
    'packages/two/src/a.ts': 'export const twice = 2;',
  });
  assert.equal(red.status, 1);
  assert.equal(
    red.stderr,
    '::error::1 duplicate public names\nvalue twice: defined in packages/one/src/a.ts, packages/two/src/a.ts\n',
  );
  const green = runOnTree(t, 'duplicate-names.mjs', one);
  assert.equal(green.status, 0);
  assert.equal(green.stdout, '0 duplicate public names\n');
});

test('a tree with no source file fails', (t) => {
  assert.throws(() => duplicateNames(workspace(t, {})), GateError);
});
