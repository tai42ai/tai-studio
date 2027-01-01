// A failure the release gates raise on purpose (bad config, dishonest release, missing
// report, a report the surface diff cannot classify), and how a gate's script reports it.
// A test can catch it as a normal exception without the process being torn down.

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

class GateError extends Error {}

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  throw new GateError(message);
}

/**
 * Run `main` when the module at `moduleUrl` is the script node was started with. A GateError
 * it throws is printed as an ::error:: annotation and exits 1; any other error surfaces.
 *
 * @param {string} moduleUrl
 * @param {() => void} main
 */
function runAsScript(moduleUrl, main) {
  if (!process.argv[1] || resolve(process.argv[1]) !== fileURLToPath(moduleUrl)) return;
  try {
    main();
  } catch (err) {
    if (err instanceof GateError) {
      console.error(`::error::${err.message}`);
      process.exit(1);
    }
    throw err;
  }
}

export { fail, GateError, runAsScript };
