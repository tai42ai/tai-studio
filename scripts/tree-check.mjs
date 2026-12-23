// What the whole-tree checks share: a baseline, and the command that judges the tree by it. A
// baseline lists, per key, the values the tree holds today. A value it does not hold, and one the
// tree no longer holds, both fail.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { GateError, fail } from './gate-error.mjs';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// The values `held` does not hold, a value listed twice counted twice.
function missingFrom(held = [], values) {
  const left = [...held];
  return values.filter((value) => {
    const at = left.indexOf(value);
    if (at === -1) return true;
    left.splice(at, 1);
    return false;
  });
}

// One line per key that differs; `describe` says where the tree holds a key.
export function driftFromBaseline(found, baseline, describe) {
  const lines = [];
  for (const [key, values] of Object.entries(found)) {
    const added = missingFrom(baseline[key], values);
    if (added.length > 0) {
      lines.push(`${key}: ${describe(key)}; not in the baseline: ${added.join(', ')}`);
    }
  }
  for (const [key, values] of Object.entries(baseline)) {
    const gone = missingFrom(found[key], values);
    if (gone.length > 0) {
      lines.push(`${key}: in the baseline but gone: ${gone.join(', ')}; run --update-baseline`);
    }
  }
  return lines;
}

// Runs a check when its module is the script node was started with. `check` takes the arguments
// but `--update-baseline`, which rewrites the baseline with what is found, and returns
// `{ baseline, found, describe, count, title }`, the baseline's path from the repo root.
export function runCheck(moduleUrl, check) {
  if (moduleUrl !== pathToFileURL(process.argv[1]).href) return;
  const args = process.argv.slice(2);
  try {
    const { baseline, found, describe, count, title } = check(
      args.filter((arg) => arg !== '--update-baseline'),
    );
    const path = resolve(REPO_ROOT, baseline);
    if (args.includes('--update-baseline')) {
      writeFileSync(path, `${JSON.stringify(found, null, 2)}\n`);
      return;
    }
    const lines = driftFromBaseline(found, JSON.parse(readFileSync(path, 'utf8')), describe);
    if (lines.length > 0) fail(`${title}\n${lines.join('\n')}`);
    console.log(`${count} ${title}, all in the baseline`);
  } catch (error) {
    if (!(error instanceof GateError)) throw error;
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}
