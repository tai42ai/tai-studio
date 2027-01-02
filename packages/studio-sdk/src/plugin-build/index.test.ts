import { createHash } from 'node:crypto';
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
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SHARED_MODULES, STUDIO_PLUGIN_API_VERSION } from '../plugin/contract';
import { buildStudioPlugin, type EmittedBundle, type StudioPluginBuild } from './index';

const PACKAGE = 'fixture_plugin';

/** A plugin's files, by path. */
const PLUGIN = {
  'package.json': '{ "name": "fixture-plugin", "type": "module" }',
  'pyproject.toml':
    '[tool.other]\nversion = "9.9.9"\n\n[project]\nname = "fixture-plugin"\nversion = "1.2.3"\n',
  'studio-src/index.tsx': [
    "import { Button } from '@tai42/studio-sdk';",
    "import { lazy } from 'react';",
    "const Lazy = lazy(() => import('./lazy'));",
    'const Page = () => <Button><Lazy /></Button>;',
    'export const register = (context) =>',
    "  context.registerPage({ path: 'fixture', title: 'Fixture', component: Page });",
  ].join('\n'),
  'studio-src/lazy.tsx': 'export default () => <p>lazy</p>;',
};

describe('buildStudioPlugin', () => {
  let root = '';
  let outDir = '';

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'studio-plugin-build-'));
    outDir = join(root, 'src', PACKAGE, 'studio');
    mkdirSync(join(root, 'studio-src'));
    for (const [name, text] of Object.entries(PLUGIN)) writeFileSync(join(root, name), text);
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const run = (options: Partial<StudioPluginBuild> = {}) =>
    buildStudioPlugin({ root, package: PACKAGE, contributions: {}, ...options });
  const manifestFile = () => join(outDir, 'studio-manifest.json');

  it('writes the manifest the host reads, every shipped file under its digest', async () => {
    let emitted: EmittedBundle | undefined;
    const built = await run({
      contributions: { pages: ['fixture'] },
      check: (bundle) => {
        emitted = bundle;
        expect(existsSync(manifestFile())).toBe(false);
      },
    });

    expect(built.outDir).toBe(outDir);
    expect(readFileSync(manifestFile(), 'utf8')).toBe(
      `${JSON.stringify(built.manifest, null, 2)}\n`,
    );
    const shipped = readdirSync(outDir).filter((name) => name !== 'studio-manifest.json');
    const digests = shipped.map((name): [string, string] => [
      name,
      `sha384-${createHash('sha384')
        .update(readFileSync(join(outDir, name)))
        .digest('base64')}`,
    ]);
    expect(built.manifest).toEqual({
      name: PACKAGE,
      version: '1.2.3',
      api_version: STUDIO_PLUGIN_API_VERSION,
      entry: emitted?.entry,
      integrity: Object.fromEntries(digests),
      contributions: {
        tool_panels: {},
        pages: ['fixture'],
        settings_tabs: [],
        nav_entries: [],
        route_panels: [],
      },
    });
    expect(emitted?.entry).toMatch(/^fixture-plugin-(?!chunk-)[\w-]+\.js$/);
    expect(emitted?.chunks).toHaveLength(2);
    expect(emitted?.chunks).toContain(emitted?.entry);
    expect(emitted?.chunks).toContainEqual(expect.stringMatching(/^fixture-plugin-chunk-/));
    expect([...(emitted?.chunks ?? []), ...(emitted?.assets ?? [])].sort()).toEqual(shipped.sort());
  });

  it('leaves every shared module an import, a CommonJS require of one too', async () => {
    const names = SHARED_MODULES.map((_, index) => `shared${String(index)}`);
    writeFileSync(join(root, 'studio-src', 'legacy.cjs'), "module.exports = require('react');\n");
    writeFileSync(
      join(root, 'studio-src', 'index.tsx'),
      [
        ...SHARED_MODULES.map(
          (name, index) => `import * as shared${String(index)} from '${name}';`,
        ),
        "import legacy from './legacy.cjs';",
        `export const register = () => [legacy, ${names.join(', ')}];`,
      ].join('\n'),
    );
    const { manifest } = await run();
    const entry = readFileSync(join(outDir, manifest.entry), 'utf8');
    const imported = [...entry.matchAll(/from\s*["'`]([^"'`]+)["'`]/g)].map((match) => match[1]);
    expect([...new Set(imported)].sort()).toEqual([...SHARED_MODULES].sort());
    expect(entry).not.toMatch(/\brequire\b/);
  });

  it("takes the plugin's own Vite settings, and keeps the ones it fixes", async () => {
    writeFileSync(
      join(root, 'studio-src', 'index.tsx'),
      "import './plugin.css';\nexport const register = () => OWN_VALUE;\n",
    );
    writeFileSync(join(root, 'studio-src', 'plugin.css'), '.fixture_plugin-root { top: 0 }\n');
    let assets: string[] = [];
    const { manifest } = await run({
      vite: {
        define: { OWN_VALUE: '"own value"' },
        build: {
          outDir: join(root, 'elsewhere'),
          rolldownOptions: { output: { entryFileNames: 'own.js' } },
        },
      },
      check: (emitted) => {
        assets = emitted.assets;
      },
    });
    expect(manifest.entry).toMatch(/^fixture-plugin-/);
    expect(existsSync(join(root, 'elsewhere'))).toBe(false);
    expect(readFileSync(join(outDir, manifest.entry), 'utf8')).toContain('own value');
    expect(assets).toEqual([expect.stringMatching(/^fixture-plugin-.+\.css$/)]);
  });

  it("puts a worker beside the entry, under the plugin's own name for it where it has one", async () => {
    writeFileSync(join(root, 'studio-src', 'worker.ts'), 'postMessage(1);\n');
    writeFileSync(
      join(root, 'studio-src', 'index.tsx'),
      "export const register = () => new Worker(new URL('./worker.ts', import.meta.url));\n",
    );
    const workerOf = async (vite?: StudioPluginBuild['vite']) => {
      const { manifest } = await run({ vite });
      const names = Object.keys(manifest.integrity).filter((name) => name !== manifest.entry);
      expect(names).toHaveLength(1);
      const entry = readFileSync(join(outDir, manifest.entry), 'utf8');
      expect(entry).toMatch(new RegExp(`new URL\\(.${String(names[0])}.,\\s*import\\.meta\\.url`));
      return names[0];
    };
    expect(await workerOf()).toMatch(/^fixture-plugin-worker-[\w-]+\.js$/);
    const output = { entryFileNames: 'own-[hash].js' };
    expect(await workerOf({ worker: { rolldownOptions: { output } } })).toMatch(/^own-/);
  });

  it("fails on the plugin's own check, and leaves no manifest", async () => {
    await run();
    const check = () => {
      throw new Error('refused by the plugin');
    };
    await expect(run({ check })).rejects.toThrow('refused by the plugin');
    expect(existsSync(manifestFile())).toBe(false);
  });

  it('fails on a pyproject.toml whose [project] table has no version', async () => {
    const file = join(root, 'pyproject.toml');
    writeFileSync(file, '[project]\nname = "fixture-plugin"\n\n[tool.other]\nversion = "9.9.9"\n');
    await expect(run()).rejects.toThrow(`no [project] version in ${file}`);
  });
});
