import { fileURLToPath } from 'node:url';

import type { ViteUserConfig } from 'vitest/config';

type TestConfig = NonNullable<ViteUserConfig['test']>;

/**
 * The least coverage, in percent, a package's tests must reach. Each number sits just under
 * what the package's tests achieve: the headroom absorbs one newly uncovered branch without
 * breaking the build, and losing a component's tests drops coverage past the threshold and
 * fails the run.
 */
interface CoverageThresholds {
  statements: number;
  branches: number;
  functions: number;
  lines: number;
}

/**
 * The per-test budget: a hang detector, not a performance gate. The tests wait on rendered
 * state, never on a timer, so a test that reaches it is stuck. The workspace runs its
 * packages one at a time (`pnpm test`) and each package's Vitest pool is sized to the
 * machine's cores, so a test runs on about one core; the slowest test measured that way on
 * CI's 4-vCPU runner is 3.6 s (`features/conversations` RouteFormDialog › "keeps the
 * revealed secret on Escape, then closes only on the explicit Done") and the budget is at
 * least twice that, rounded up to a round number.
 */
const TEST_TIMEOUT_MS = 20_000;

/**
 * The setup file every jsdom package runs before its own `src/test-setup.ts`: it sets
 * Testing Library's async-utility wait (and holds that measured value) once for the whole
 * workspace. It lives in the SDK package, which carries the Testing Library dependency it
 * imports; its `test-` name keeps it out of the SDK's build and published files, as every
 * `test-*` helper is.
 */
const SHARED_TEST_SETUP = fileURLToPath(
  new URL('./packages/studio-sdk/src/test-shared-setup.ts', import.meta.url),
);

/**
 * The test settings of a package with no DOM: a plain Node environment. Coverage (v8) is
 * opt-in via `--coverage`.
 */
export function nodeTest(thresholds: CoverageThresholds): TestConfig {
  return {
    testTimeout: TEST_TIMEOUT_MS,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/**/test-*.{ts,tsx}',
        'src/**/index.ts',
        'src/**/*.d.ts',
      ],
      reporter: ['text'],
      thresholds,
    },
  };
}

/**
 * The test settings of a package that renders: a jsdom environment + React Testing Library,
 * so its components and hooks are exercised as real rendered DOM. CSS imports are ignored,
 * so no computed style can be asserted.
 */
export function domTest(thresholds: CoverageThresholds): TestConfig {
  return {
    ...nodeTest(thresholds),
    environment: 'jsdom',
    globals: true,
    css: false,
    setupFiles: [SHARED_TEST_SETUP, './src/test-setup.ts'],
  };
}
