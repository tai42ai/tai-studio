/**
 * @tai42/studio-sdk/plugin-build — the build of a Studio plugin: the bundle as the host
 * loads it, and the `studio-manifest.json` the host reads. It runs in Node; no other entry
 * may import it.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { InlineConfig, UserConfig } from 'vite';

import { SHARED_MODULES, STUDIO_PLUGIN_API_VERSION } from '../plugin/contract.js';
import { loadTools, type Tools } from './tools.js';

/** What the plugin's `register` entry contributes, by the ids it registers. */
export interface StudioPluginContributions {
  /** Each tool's panel component, by tool name. */
  tool_panels?: Record<string, string>;
  pages?: string[];
  settings_tabs?: string[];
  nav_entries?: string[];
  route_panels?: string[];
}

/** The `studio-manifest.json` the host reads. */
export interface StudioPluginManifest {
  name: string;
  version: string;
  api_version: number;
  entry: string;
  /** The `sha384-<base64>` digest of every shipped file, by file name. */
  integrity: Record<string, string>;
  contributions: Required<StudioPluginContributions>;
}

/** The files a build emitted, each by its name in `outDir`. */
export interface EmittedBundle {
  outDir: string;
  entry: string;
  /** Every chunk, the entry among them. */
  chunks: string[];
  /** Every other output, a worker and the stylesheet among them. */
  assets: string[];
}

export interface StudioPluginBuild {
  /**
   * The plugin's directory: it holds `package.json`, `pyproject.toml` and
   * `studio-src/index.tsx`, and the bundle is written to `src/<package>/studio/`.
   */
  root: string;
  /** The Python package the bundle ships in, which is the manifest's name. */
  package: string;
  contributions: StudioPluginContributions;
  /** The plugin's own Vite settings. A setting this build fixes wins over them. */
  vite?: UserConfig;
  /** The plugin's own assertions on its bundle, run before the manifest is written. */
  check?: (emitted: EmittedBundle) => void;
}

const MANIFEST_FILE = 'studio-manifest.json';

/** The `[project]` table's `version` of the plugin's `pyproject.toml`. */
function readProjectVersion(root: string): string {
  const file = resolve(root, 'pyproject.toml');
  let inProject = false;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (/^\s*\[/.test(line)) {
      inProject = /^\s*\[\s*project\s*\]/.test(line);
    } else if (inProject) {
      const version = /^\s*version\s*=\s*(["'])(.+?)\1/.exec(line)?.[2];
      if (version !== undefined) return version;
    }
  }
  throw new Error(`no [project] version in ${file}`);
}

/**
 * Where a worker's files go and how the bundle reaches them, unless the plugin says
 * otherwise: beside the entry, since the manifest lists the files of one folder and the host
 * serves them from the plugin's own address.
 */
function besideEntry(prefix: string): UserConfig {
  return {
    base: './',
    worker: {
      rolldownOptions: {
        output: {
          entryFileNames: `${prefix}-worker-[hash].js`,
          chunkFileNames: `${prefix}-worker-chunk-[hash].js`,
          assetFileNames: `${prefix}-worker-[hash][extname]`,
        },
      },
    },
  };
}

/** The settings the host's loading of a plugin fixes. */
function fixedConfig(
  { vite, react }: Tools,
  root: string,
  outDir: string,
  prefix: string,
): InlineConfig {
  const srcDir = resolve(root, 'studio-src');
  return {
    root: srcDir,
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    plugins: [react()],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      outDir,
      emptyOutDir: true,
      target: 'es2022',
      minify: true,
      cssCodeSplit: false,
      modulePreload: { polyfill: false },
      lib: { entry: resolve(srcDir, 'index.tsx'), formats: ['es'] },
      rolldownOptions: {
        // A plain `external` leaves a bundled CommonJS `require` of a shared module to a
        // shim that throws in the browser; the plugin turns it into an import.
        plugins: [vite.esmExternalRequirePlugin({ external: [...SHARED_MODULES] })],
        output: {
          // A lib build's `build.minify` keeps an ES bundle's whitespace.
          minify: true,
          entryFileNames: `${prefix}-[hash].js`,
          chunkFileNames: `${prefix}-chunk-[hash].js`,
          assetFileNames: `${prefix}-[hash][extname]`,
        },
      },
    },
  };
}

async function bundle(
  vite: Tools['vite'],
  config: InlineConfig,
  outDir: string,
): Promise<EmittedBundle> {
  const result = await vite.build(config);
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((one) =>
    'output' in one ? one.output : [],
  );
  const chunks = outputs.filter((output) => output.type === 'chunk');
  const entries = chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName);
  const [entry] = entries;
  if (entry === undefined || entries.length > 1) {
    throw new Error(`expected exactly one entry chunk, got ${entries.join(', ') || 'none'}`);
  }
  return {
    outDir,
    entry,
    chunks: chunks.map((chunk) => chunk.fileName),
    assets: outputs.filter((output) => output.type === 'asset').map((asset) => asset.fileName),
  };
}

/** The digest of every file in `outDir`, so that no shipped file goes unlisted. */
function integrityOf(outDir: string): Record<string, string> {
  return Object.fromEntries(
    readdirSync(outDir)
      .filter((name) => name !== MANIFEST_FILE)
      .map((name) => {
        const digest = createHash('sha384').update(readFileSync(resolve(outDir, name)));
        return [name, `sha384-${digest.digest('base64')}`];
      }),
  );
}

/** Builds the plugin at `root` into `src/<package>/studio/` and writes its manifest there. */
export async function buildStudioPlugin(
  options: StudioPluginBuild,
): Promise<{ outDir: string; manifest: StudioPluginManifest }> {
  const tools = await loadTools();
  // React's packages and the JSX transform pick their production form by it.
  process.env.NODE_ENV = 'production';
  const { root, package: name, contributions } = options;
  const version = readProjectVersion(root);
  const outDir = resolve(root, 'src', name, 'studio');
  const prefix = name.replaceAll('_', '-');
  const { mergeConfig } = tools.vite;
  const own = mergeConfig(besideEntry(prefix), options.vite ?? {});
  const config = mergeConfig(own, fixedConfig(tools, root, outDir, prefix));
  const emitted = await bundle(tools.vite, config, outDir);
  options.check?.(emitted);

  const manifest: StudioPluginManifest = {
    name,
    version,
    api_version: STUDIO_PLUGIN_API_VERSION,
    entry: emitted.entry,
    integrity: integrityOf(outDir),
    contributions: {
      tool_panels: contributions.tool_panels ?? {},
      pages: contributions.pages ?? [],
      settings_tabs: contributions.settings_tabs ?? [],
      nav_entries: contributions.nav_entries ?? [],
      route_panels: contributions.route_panels ?? [],
    },
  };
  writeFileSync(resolve(outDir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(
    `${name} built: ${outDir} (entry ${manifest.entry}, api_version ${String(manifest.api_version)}, files ${Object.keys(manifest.integrity).join(', ')})`,
  );
  return { outDir, manifest };
}
