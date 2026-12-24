// What the whole-tree checks share: the command that fails on every violation a check finds.

import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { GateError, fail } from './gate-error.mjs';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Runs a check when its module is the script node was started with. `check` takes the arguments
// and returns `{ title, found }`: what it looks for, and one line per violation, its place in it.
export function runCheck(moduleUrl, check) {
  if (moduleUrl !== pathToFileURL(process.argv[1]).href) return;
  try {
    const { title, found } = check(process.argv.slice(2));
    if (found.length > 0) fail(`${found.length} ${title}\n${found.join('\n')}`);
    console.log(`0 ${title}`);
  } catch (error) {
    if (!(error instanceof GateError)) throw error;
    console.error(`::error::${error.message}`);
    process.exit(1);
  }
}
