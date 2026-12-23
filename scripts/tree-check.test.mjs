import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { driftFromBaseline } from './tree-check.mjs';
import { workspace } from './workspace-fixture.mjs';

const drift = (found, baseline) => driftFromBaseline(found, baseline, (key) => `where ${key} is`);

test('the baseline passes as it stands and reports a new and a gone value', () => {
  const baseline = { a: ['one', 'two'] };
  assert.deepEqual(drift(baseline, baseline), []);
  assert.deepEqual(drift({ a: ['one', 'three', 'two'], b: ['one'] }, baseline), [
    'a: where a is; not in the baseline: three',
    'b: where b is; not in the baseline: one',
  ]);
  assert.deepEqual(drift({ a: ['two'] }, { ...baseline, b: ['one'] }), [
    'a: in the baseline but gone: one; run --update-baseline',
    'b: in the baseline but gone: one; run --update-baseline',
  ]);
});

test('a value held twice is counted twice', () => {
  assert.equal(drift({ a: ['one', 'one'] }, { a: ['one'] }).length, 1);
  assert.equal(drift({ a: ['one'] }, { a: ['one', 'one'] }).length, 1);
  assert.deepEqual(drift({ a: ['one', 'one'] }, { a: ['one', 'one'] }), []);
});

test('a check exits 1 on a new and on a gone value, and passes once the baseline is rewritten', (t) => {
  const root = workspace(t, { 'baseline.json': '{}' });
  const baseline = join(root, 'baseline.json');
  const script = join(root, 'check.mjs');
  const run = (found, ...args) => {
    writeFileSync(
      script,
      `import { runCheck } from ${JSON.stringify(new URL('tree-check.mjs', import.meta.url))};
      const found = ${JSON.stringify(found)};
      runCheck(import.meta.url, ([where]) => ({
        baseline: ${JSON.stringify(baseline)}, found, describe: () => where, count: 1, title: 'things',
      }));`,
    );
    return spawnSync(process.execPath, [script, 'here', ...args], { encoding: 'utf8' });
  };
  const added = run({ a: ['one'] });
  assert.equal(added.status, 1);
  assert.match(added.stderr, /^::error::things\na: here; not in the baseline: one$/m);
  assert.equal(run({ a: ['one'] }, '--update-baseline').status, 0);
  assert.deepEqual(JSON.parse(readFileSync(baseline, 'utf8')), { a: ['one'] });
  const kept = run({ a: ['one'] });
  assert.equal(kept.status, 0);
  assert.equal(kept.stdout, '1 things, all in the baseline\n');
  const gone = run({});
  assert.equal(gone.status, 1);
  assert.match(gone.stderr, /a: in the baseline but gone: one; run --update-baseline/);
});
