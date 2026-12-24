// A temporary tree for the tests of the whole-tree checks.

import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const SCRIPTS = import.meta.dirname;

// A directory that holds `files`, a map of path to text, removed when the test ends.
export function workspace(t, files) {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'tree-check-'));
  t.after(() => rmSync(root, { recursive: true }));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

// Runs `scripts/<script>` of a tree that holds `files` beside this repository's scripts and
// installed packages.
export function runOnTree(t, script, files, ...args) {
  const root = workspace(t, files);
  cpSync(SCRIPTS, join(root, 'scripts'), { recursive: true });
  symlinkSync(join(SCRIPTS, '..', 'node_modules'), join(root, 'node_modules'), 'dir');
  return spawnSync(process.execPath, [join(root, 'scripts', script), ...args], {
    encoding: 'utf8',
  });
}
