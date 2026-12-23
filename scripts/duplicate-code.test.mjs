import assert from 'node:assert/strict';
import { test } from 'node:test';

import { clonePlaces } from './duplicate-code.mjs';
import { GateError } from './gate-error.mjs';
import { workspace } from './workspace-fixture.mjs';

const CONFIG = JSON.stringify({
  path: ['.'],
  format: ['typescript'],
  minTokens: 20,
  minLines: 3,
});

// A test block whose copies share all but the title, so a clone begins inside its first line.
const block = (title, { size = 1, comment = '' } = {}) =>
  [
    `describe('${title}', () => {`,
    `  const kept = rows.filter((row) => row.size > ${size});${comment}`,
    '  const named = kept.map((row) => [row.name, row.size]);',
    '  return Object.fromEntries(named);',
    '});',
    '',
  ].join('\n');

const THREE = { 'a.ts': block('one'), 'b.ts': block('two'), 'c.ts': block('three') };

function entriesOf(t, files) {
  const { places } = clonePlaces(workspace(t, { 'jscpd.json': CONFIG, ...files }), 'jscpd.json');
  return places.map(({ digest, file }) => `${digest} ${file}`);
}

const filesOf = (entries) => entries.map((entry) => entry.split(' ')[1]);

test('a text in three files is one digest with each file once', (t) => {
  const entries = entriesOf(t, THREE);
  assert.deepEqual(filesOf(entries), ['a.ts', 'b.ts', 'c.ts']);
  assert.equal(new Set(entries.map((entry) => entry.split(' ')[0])).size, 1);
});

test('an edit outside the text leaves the entries, on the line where the text begins too', (t) => {
  const entries = entriesOf(t, THREE);
  assert.deepEqual(entriesOf(t, { ...THREE, 'a.ts': block('one — renamed') }), entries);
  assert.deepEqual(entriesOf(t, { ...THREE, 'c.ts': block('renamed') }), entries);
  assert.deepEqual(entriesOf(t, { ...THREE, 'b.ts': `let x;\n\n${block('two')}` }), entries);
});

test('a copy indented anew keeps its entry', (t) => {
  const indented = block('two').replaceAll('\n  ', '\n\n\t\t');
  assert.deepEqual(entriesOf(t, { ...THREE, 'b.ts': indented }), entriesOf(t, THREE));
});

test('a copy removed takes its own entry alone, the first copy too', (t) => {
  const entries = entriesOf(t, THREE);
  for (const file of Object.keys(THREE)) {
    const rest = Object.fromEntries(Object.entries(THREE).filter(([name]) => name !== file));
    assert.deepEqual(
      entriesOf(t, rest),
      entries.filter((entry) => !entry.endsWith(file)),
    );
  }
});

test('a copy added is one new entry, for its file', (t) => {
  const entries = entriesOf(t, THREE);
  const added = entriesOf(t, { ...THREE, 'd.ts': block('four') });
  assert.deepEqual(filesOf(added.filter((entry) => !entries.includes(entry))), ['d.ts']);
  assert.equal(added.length, entries.length + 1);
});

test('an edit inside every copy changes every entry', (t) => {
  const files = { 'a.ts': block('one', { size: 2 }), 'b.ts': block('two', { size: 2 }) };
  const edited = entriesOf(t, files);
  assert.deepEqual(filesOf(edited), ['a.ts', 'b.ts']);
  const entries = entriesOf(t, THREE);
  assert.ok(edited.every((entry) => !entries.includes(entry)));
});

test('a comment inside one copy changes the entry of its file alone', (t) => {
  const entries = entriesOf(t, THREE);
  const edited = entriesOf(t, { ...THREE, 'a.ts': block('one', { comment: ' // kept' }) });
  assert.deepEqual(filesOf(edited).sort(), ['a.ts', 'b.ts', 'c.ts']);
  assert.deepEqual(filesOf(edited.filter((entry) => !entries.includes(entry))), ['a.ts']);
});

test('a text twice in one file is two entries', (t) => {
  const [first, second, ...rest] = entriesOf(t, { 'a.ts': block('one') + block('two') });
  assert.deepEqual(rest, []);
  assert.equal(first, second);
});

test('files that share no code hold no clone, and a scan that reads no file fails', (t) => {
  assert.deepEqual(entriesOf(t, { 'a.ts': block('one'), 'b.ts': 'export const b = 1;\n' }), []);
  assert.throws(() => entriesOf(t, {}), GateError);
});
