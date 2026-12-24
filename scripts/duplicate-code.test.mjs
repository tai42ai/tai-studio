import assert from 'node:assert/strict';
import { test } from 'node:test';

import { runOnTree } from './workspace-fixture.mjs';

const CONFIG = JSON.stringify({
  path: ['.'],
  format: ['typescript'],
  minTokens: 20,
  minLines: 3,
});

const block = (title) =>
  [
    `describe('${title}', () => {`,
    '  const kept = rows.filter((row) => row.size > 1);',
    '  const named = kept.map((row) => [row.name, row.size]);',
    '  return Object.fromEntries(named);',
    '});',
    '',
  ].join('\n');

const run = (t, files, ...args) =>
  runOnTree(t, 'duplicate-code.mjs', { 'jscpd.json': CONFIG, ...files }, ...args);

test('a copy fails, with both places it stands in', (t) => {
  const { status, stderr } = run(
    t,
    { 'a.ts': block('one'), 'b.ts': `let x;\n\n${block('two')}` },
    'jscpd.json',
  );
  assert.equal(status, 1);
  assert.match(
    stderr,
    /^::error::1 clones by jscpd\.json\n(a\.ts:1-5 and b\.ts:3-7|b\.ts:3-7 and a\.ts:1-5)$/m,
  );
});

test('a text twice in one file fails', (t) => {
  const { status, stderr } = run(t, { 'a.ts': block('one') + block('two') }, 'jscpd.json');
  assert.equal(status, 1);
  assert.match(stderr, /a\.ts:\d+-\d+ and a\.ts:\d+-\d+$/m);
});

test('files that share no code pass', (t) => {
  const { status, stdout } = run(
    t,
    { 'a.ts': block('one'), 'b.ts': 'export const b = 1;\n' },
    'jscpd.json',
  );
  assert.equal(status, 0);
  assert.equal(stdout, '0 clones by jscpd.json\n');
});

test('a scan that reads no file fails, and so does a call that names no config', (t) => {
  const empty = run(t, { 'a.txt': '' }, 'jscpd.json');
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /^::error::jscpd\.json: jscpd read no file under /m);
  const unnamed = run(t, { 'a.ts': block('one') });
  assert.equal(unnamed.status, 1);
  assert.match(unnamed.stderr, /^::error::name the jscpd config to run$/m);
});
