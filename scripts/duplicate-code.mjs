#!/usr/bin/env node
// Refuse a copy of existing code. jscpd finds the clones, by the config it is given. An entry of
// the baseline is a file and the digest of the text jscpd reports it shares with another copy: the
// longest run of equal code between the two places, which can reach past the copied block into
// equal code beside it. The text is read from the file as it stands, import lines and comments
// included, each run of whitespace as one space. An edit that changes what the two places share,
// inside the text or beside it, can move, add or remove an entry of both files; one to a TypeScript
// import line or comment can move its own file's alone. A copy added or removed can also move the
// entries of files jscpd pairs anew. `--update-baseline` relists what stands.
//
// Usage: node scripts/duplicate-code.mjs <config> [--update-baseline]

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { getJscpdReport } from 'jscpd';

import { fail } from './gate-error.mjs';
import { REPO_ROOT, runCheck } from './tree-check.mjs';

const BASELINES = {
  '.jscpd.json': 'scripts/duplicate-code-baseline.json',
  '.jscpd.tests.json': 'scripts/duplicate-code-tests-baseline.json',
};

// The text `side` of a clone holds, whitespace apart. It is read from the side's own file: two sides
// may differ in their comments. A position counts bytes.
function cloneText(root, { name, startLoc, endLoc }) {
  const bytes = readFileSync(resolve(root, name)).subarray(startLoc.position, endLoc.position);
  return bytes.toString().trim().split(/\s+/).join(' ');
}

// How many clones jscpd finds under `root`, and each place one stands in, once however many clones
// it is a side of.
export function clonePlaces(root, config) {
  const { duplicates, statistics } = getJscpdReport(['--config', config], {
    cwd: root,
    stdio: ['pipe', 'ignore', 'inherit'],
  });
  if (statistics.total.sources === 0) fail(`${config}: jscpd read no file under ${root}`);
  const places = new Map();
  for (const side of duplicates.flatMap(({ firstFile, secondFile }) => [firstFile, secondFile])) {
    const digest = createHash('sha256').update(cloneText(root, side)).digest('hex').slice(0, 12);
    const lines = `${side.name}:${side.start}-${side.end}`;
    places.set(`${digest} ${lines}`, { digest, file: side.name, lines });
  }
  const sorted = [...places].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, place]) => place);
  return { count: duplicates.length, places: sorted };
}

runCheck(import.meta.url, ([config]) => {
  if (!Object.hasOwn(BASELINES, config)) {
    fail(`name the jscpd config to run: ${Object.keys(BASELINES).join(' or ')}`);
  }
  const { count, places } = clonePlaces(REPO_ROOT, config);
  const texts = Object.groupBy(places, ({ digest }) => digest);
  return {
    baseline: BASELINES[config],
    found: Object.fromEntries(
      Object.entries(texts).map(([digest, held]) => [digest, held.map(({ file }) => file)]),
    ),
    describe: (digest) => `stands at ${texts[digest].map(({ lines }) => lines).join(', ')}`,
    count,
    title: `clones by ${config}`,
  };
});
