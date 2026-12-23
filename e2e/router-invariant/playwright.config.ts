import { defineConfig, devices } from '@playwright/test';

import { LEFT_OUT_REPORTER, TARGET } from '../target';

/**
 * A SELF-CONTAINED Playwright project, deliberately separate from the live e2e
 * harness (e2e/playwright.config.ts): it serves the tiny router fixture with a bare
 * `vite` dev server — NO skeleton backend, NO Docker, NO import map — because the
 * invariant it pins is a property of `@tanstack/react-router` alone. That keeps it a
 * cheap, fast tripwire that runs on every PR without the platform boot.
 *
 * The one spec here drives the suite's own vite fixture page, which no running stack
 * serves: with `TAI_E2E_TARGET` set nothing is started, the spec is left out with that
 * reason, and the run fails as one that holds no tests. Every other run writes a
 * `junit.xml` report next to this file.
 */
const baseURL = 'http://127.0.0.1:5233';

export default defineConfig({
  testDir: '.',
  testMatch: 'entry-state-persistence.spec.ts',
  timeout: 30_000,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI
    ? [['github'], ['list'], LEFT_OUT_REPORTER, ['junit', { outputFile: 'junit.xml' }]]
    : [['list'], LEFT_OUT_REPORTER, ['junit', { outputFile: 'junit.xml' }]],
  use: { baseURL, trace: 'off' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: TARGET
    ? undefined
    : {
        // Invoke the vite bin directly (the e2e package's own dependency) rather than
        // through `pnpm exec`: on CI runners the pnpm-exec indirection from this
        // non-package subfolder died silently before vite ever started. Piping the
        // server's output keeps any future startup failure visible in the CI log
        // instead of surfacing only as an opaque webServer timeout.
        command: 'node ../node_modules/vite/bin/vite.js --config vite.config.ts',
        cwd: import.meta.dirname,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        stdout: 'pipe',
        stderr: 'pipe',
      },
});
