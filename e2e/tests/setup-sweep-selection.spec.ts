/**
 * The config's own selection, read from `playwright test --list` of this suite's config: the
 * setup-screen sweep is in the run only when `STUDIO_SEED_AUTH` boots a deployment that still
 * awaits setup.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';
import { needs } from '@tai42/e2e-playwright-target';

const E2E_DIR = fileURLToPath(new URL('..', import.meta.url));
const CLI = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
const SWEEP = 'login-setup-shots.spec.ts';

interface Listing {
  suites: { file: string }[];
}

/** The spec files a run lists under `seedAuth` (unset when `undefined`). */
async function listedFiles(seedAuth: string | undefined): Promise<string[]> {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (seedAuth === undefined) delete env.STUDIO_SEED_AUTH;
  else env.STUDIO_SEED_AUTH = seedAuth;
  const child = spawn(process.execPath, [CLI, 'test', '--list', '--reporter=json'], {
    cwd: E2E_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const code = await new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  expect(code, stderr).toBe(0);
  return (JSON.parse(stdout) as Listing).suites.map((suite) => suite.file);
}

test.describe('', { tag: needs('no-stack') }, () => {
  test('a run whose stack is seeded leaves the setup sweep out', async () => {
    for (const seedAuth of [undefined, '', '1']) {
      const files = await listedFiles(seedAuth);
      expect(files, String(seedAuth)).toContain('spa-build-flag.spec.ts');
      expect(files, String(seedAuth)).not.toContain(SWEEP);
    }
  });

  test('a run whose stack awaits setup holds the setup sweep', async () => {
    expect(await listedFiles('0')).toContain(SWEEP);
  });
});
