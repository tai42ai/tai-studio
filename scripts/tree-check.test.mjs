import assert from 'node:assert/strict';
import { test } from 'node:test';

import { runOnTree } from './workspace-fixture.mjs';

// A check that finds what it is called with, and breaks when it is called with `broken`.
const CHECK = `
import { runCheck } from './tree-check.mjs';
runCheck(import.meta.url, (found) => {
  if (found[0] === 'broken') throw new TypeError('the check itself is broken');
  return { title: 'things', found };
});`;

const run = (t, ...found) => runOnTree(t, 'check.mjs', { 'scripts/check.mjs': CHECK }, ...found);

test('a check fails on every violation it finds and names each', (t) => {
  const { status, stderr } = run(t, 'a.ts:1', 'b.ts:2');
  assert.equal(status, 1);
  assert.equal(stderr, '::error::2 things\na.ts:1\nb.ts:2\n');
});

test('a check that finds nothing passes', (t) => {
  const { status, stdout } = run(t);
  assert.equal(status, 0);
  assert.equal(stdout, '0 things\n');
});

test('an error of the check itself is raised as it is', (t) => {
  const { status, stderr } = run(t, 'broken');
  assert.equal(status, 1);
  assert.match(stderr, /TypeError: the check itself is broken/);
});
