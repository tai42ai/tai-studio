/**
 * What an install of the packed SDK gives a plugin: alone, beside a build script of the
 * plugin's own, and beside the tools the plugin build needs.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { build, type Rolldown } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { STUDIO_PLUGIN_API_VERSION } from '../plugin/contract';
import { NEEDED_TOOLS } from './tools';

const packages = resolve(import.meta.dirname, '../../..');

/** An install reads the registry, which the per-test budget does not foresee. */
const INSTALL_TIMEOUT_MS = 180_000;

/** The SDK's subpaths a plugin's own build or its host names. */
const ADDRESSED_SUBPATHS = [
  '.',
  './host',
  './testing',
  './schema-form',
  './tokens.css',
  './fonts.css',
  './components.css',
  './package.json',
];

/** A build script of a plugin's own, as one written before the SDK had a build. */
const OWN_SCRIPT = `
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { build } from 'vite';
const source = readFileSync('node_modules/@tai42/studio-sdk/src/plugin/version.ts', 'utf8');
const version = /export const STUDIO_PLUGIN_API_VERSION\\s*=\\s*(\\d+)\\s*;/.exec(source)[1];
await build({
  configFile: false,
  logLevel: 'silent',
  plugins: [react()],
  build: {
    outDir: 'own-dist',
    lib: { entry: 'studio-src/index.tsx', formats: ['es'], fileName: () => 'own.js' },
    rollupOptions: { external: ['react', 'react/jsx-runtime', '@tai42/studio-sdk'] },
  },
});
console.log(version);
`;

const KIT_SCRIPT = `
import { buildStudioPlugin } from '@tai42/studio-sdk/plugin-build';
try {
  await buildStudioPlugin({ root: '.', package: 'fixture_plugin', contributions: {} });
} catch (error) {
  console.log(error.message);
  process.exitCode = 3;
}
`;

/** Resolves the build's tools from the workspace, as a loader without `node_modules` does. */
const TOOLS_LOADER = `
import { registerHooks } from 'node:module';
registerHooks({
  resolve: (name, context, next) =>
    next(name, /^(?:vite|@vitejs\\/plugin-react)$/.test(name)
      ? { ...context, parentURL: process.env.TOOLS_PARENT }
      : context),
});
`;

interface Manifest {
  exports: Record<string, string | { import: string }>;
}

describe('the packed SDK', () => {
  let root = '';
  const tarballs: Record<string, string> = {};

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'studio-sdk-install-'));
    for (const name of ['studio-sdk', 'api-client']) {
      const file = join(root, `${name}.tgz`);
      execFileSync('pnpm', ['pack', '--out', file], { cwd: join(packages, name), stdio: 'pipe' });
      tarballs[name] = `file:${file}`;
    }
  }, INSTALL_TIMEOUT_MS);
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  /** Installs the SDK into a new plugin beside `devDependencies`, and returns its folder. */
  const installInto = (
    name: string,
    manager: 'npm' | 'pnpm',
    devDependencies: Record<string, string>,
  ): string => {
    const plugin = join(root, name);
    const { packageManager } = JSON.parse(
      readFileSync(resolve(packages, '../package.json'), 'utf8'),
    ) as { packageManager: string };
    // The sibling this commit builds, whose version may not be published yet.
    const overrides = { '@tai42/api-client': tarballs['api-client'] };
    const files = {
      'package.json': JSON.stringify({
        name: 'fixture-plugin',
        private: true,
        type: 'module',
        ...(manager === 'pnpm' ? { packageManager } : { overrides }),
        dependencies: { '@tai42/studio-sdk': tarballs['studio-sdk'] },
        devDependencies,
      }),
      ...(manager === 'pnpm' && { 'pnpm-workspace.yaml': JSON.stringify({ overrides }) }),
      'pyproject.toml': '[project]\nversion = "1.2.3"\n',
      'studio-src/index.tsx':
        "import { Button } from '@tai42/studio-sdk';\nexport const register = () => <Button />;\n",
      'own.mjs': OWN_SCRIPT,
      'kit.mjs': KIT_SCRIPT,
      'loader.mjs': TOOLS_LOADER,
    };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(plugin, path)), { recursive: true });
      writeFileSync(join(plugin, path), text);
    }
    execFileSync(manager, ['install', '--prefer-offline', '--ignore-scripts'], {
      cwd: plugin,
      stdio: 'pipe',
    });
    return plugin;
  };

  // The test runner's NODE_ENV is not one a build script runs under.
  const run = (plugin: string, ...args: string[]) =>
    spawnSync(process.execPath, args, {
      cwd: plugin,
      encoding: 'utf8',
      env: { ...process.env, NODE_ENV: undefined, TOOLS_PARENT: import.meta.url },
    });

  describe('installed alone', () => {
    let plugin = '';
    let sdk = '';
    let exported: Manifest['exports'] = {};

    beforeAll(() => {
      plugin = installInto('alone', 'pnpm', {});
      sdk = join(plugin, 'node_modules/@tai42/studio-sdk');
      exported = (JSON.parse(readFileSync(join(sdk, 'package.json'), 'utf8')) as Manifest).exports;
    }, INSTALL_TIMEOUT_MS);

    it('pulls neither Vite nor the React plugin', () => {
      const installed = readdirSync(join(plugin, 'node_modules/.pnpm'));
      expect(installed.some((name) => name.startsWith('@tai42+studio-sdk@'))).toBe(true);
      expect(installed.filter((name) => /^(?:vite|@vitejs\+[\w-]+)@/.test(name))).toEqual([]);
    });

    it('gives every browser entry, free of the build, of Vite and of Node', async () => {
      const entries = Object.entries(exported)
        .filter(([subpath, target]) => typeof target === 'object' && subpath !== './plugin-build')
        .map(([subpath]) => subpath.replace('.', '@tai42/studio-sdk'));
      expect(entries.length).toBeGreaterThan(1);
      for (const entry of entries) {
        const input = join(plugin, 'entry.js');
        writeFileSync(input, `export * from '${entry}';\n`);
        const result = await build({
          root: plugin,
          configFile: false,
          logLevel: 'error',
          build: {
            write: false,
            rolldownOptions: { input, preserveEntrySignatures: 'strict' },
          },
        });
        const { output } = result as Rolldown.RolldownOutput;
        const modules = output.flatMap((file) => (file.type === 'chunk' ? file.moduleIds : []));
        expect(modules.length, entry).toBeGreaterThan(0);
        expect(
          modules.filter((id) =>
            /plugin-build|[\\/]node_modules[\\/]vite|browser-external/.test(id),
          ),
          entry,
        ).toEqual([]);
      }
    });

    it('names what to install when the plugin build runs without its tools', () => {
      const built = run(plugin, 'kit.mjs');
      expect(built.status).toBe(3);
      expect(built.stdout).toContain(
        `needs ${NEEDED_TOOLS} and found no vite and no @vitejs/plugin-react: install`,
      );
    });

    it('builds with tools a loader finds outside node_modules', () => {
      expect(run(plugin, '--import', './loader.mjs', 'kit.mjs')).toMatchObject({
        status: 0,
        stderr: '',
      });
    });

    it("keeps every subpath a plugin's own build or a host names", () => {
      const missing = ADDRESSED_SUBPATHS.filter((subpath) => {
        const target = exported[subpath];
        const file = typeof target === 'object' ? target.import : target;
        return file === undefined || !existsSync(join(sdk, file));
      });
      expect(missing).toEqual([]);
    });
  });

  it.each(['pnpm', 'npm'] as const)(
    "installs with %s beside a plugin's own Vite 7 script, which still builds",
    (manager) => {
      const plugin = installInto(`own-${manager}`, manager, {
        vite: '^7.0.0',
        '@vitejs/plugin-react': '^4.0.0',
      });
      expect(run(plugin, 'own.mjs')).toMatchObject({
        status: 0,
        stdout: `${String(STUDIO_PLUGIN_API_VERSION)}\n`,
      });
      expect(readFileSync(join(plugin, 'own-dist/own.js'), 'utf8')).toContain('register');

      const built = run(plugin, 'kit.mjs');
      expect(built.status).toBe(3);
      expect(built.stdout).toMatch(
        /^buildStudioPlugin needs .* and found vite 7\.\S+ and @vitejs\/plugin-react 4\.\S+: .*own build script, which this does not touch\.\n$/,
      );
    },
    INSTALL_TIMEOUT_MS,
  );

  // The workspace's own React plugin, which index.test.ts builds with, is the other major.
  it(
    'builds a plugin with React plugin 6',
    () => {
      const plugin = installInto('react-6', 'pnpm', {
        vite: '^8.0.0',
        '@vitejs/plugin-react': '^6.0.0',
      });
      const built = run(plugin, 'kit.mjs');
      expect(built).toMatchObject({ status: 0, stderr: '' });
      expect(existsSync(join(plugin, 'src/fixture_plugin/studio/studio-manifest.json'))).toBe(true);
    },
    INSTALL_TIMEOUT_MS,
  );

  it('states in the README the tools the build needs', () => {
    const readme = readFileSync(join(packages, 'studio-sdk/README.md'), 'utf8');
    expect(readme.replace(/\s+/g, ' ')).toContain(`It needs ${NEEDED_TOOLS}`);
  });
});
