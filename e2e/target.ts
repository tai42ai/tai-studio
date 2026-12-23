import { fileURLToPath } from 'node:url';

import type { ReporterDescription } from '@playwright/test';
import { resolveTarget } from '@tai42/e2e-playwright-target';

/** The directory of the target files `TAI_E2E_TARGET` names. */
const TARGETS_DIR = fileURLToPath(new URL('./targets/', import.meta.url));

/** The running stack this run drives, or `undefined` when the suite boots its own. */
export const TARGET = resolveTarget(TARGETS_DIR);

/** Leaves out of the run the tests the target cannot serve; without a target it does nothing. */
export const LEFT_OUT_REPORTER: ReporterDescription = [
  '@tai42/e2e-playwright-target/left-out-reporter',
  { targetsDir: TARGETS_DIR },
];
