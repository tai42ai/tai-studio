import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The majors of each tool the build is proven with. The package declares the tools as
 * optional peers of any version, since a package manager may refuse a plugin whose own
 * build uses another one; the build itself holds to these.
 */
export const BUILD_TOOLS = { vite: [8], '@vitejs/plugin-react': [5, 6] } as const;

type Tool = keyof typeof BUILD_TOOLS;

const TOOLS = Object.keys(BUILD_TOOLS) as Tool[];

/** The tools the build needs, in words. */
export const NEEDED_TOOLS = TOOLS.map((name) => `${name} ${BUILD_TOOLS[name].join(' or ')}`).join(
  ' and ',
);

/**
 * The version of `name` an import in this module loads, by the module Node resolves, as not
 * every install has a `node_modules` folder and not every tool exports its `package.json`.
 */
function installedVersion(name: Tool): string | undefined {
  let file: string;
  try {
    file = fileURLToPath(import.meta.resolve(name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ERR_MODULE_NOT_FOUND') return undefined;
    throw error;
  }
  for (let directory = dirname(file); ; directory = dirname(directory)) {
    const manifest = join(directory, 'package.json');
    if (!existsSync(manifest)) continue;
    const found = JSON.parse(readFileSync(manifest, 'utf8')) as { name?: string; version: string };
    if (found.name === name) return found.version;
  }
}

/** Loads the build's tools, each of a version the build is proven with. */
export async function loadTools() {
  const found = TOOLS.map((name) => ({ name, version: installedVersion(name) }));
  const proven = found.every(({ name, version }) =>
    BUILD_TOOLS[name].some((major) => version?.startsWith(`${String(major)}.`)),
  );
  if (!proven) {
    const installed = found.map(({ name, version }) =>
      version === undefined ? `no ${name}` : `${name} ${version}`,
    );
    throw new Error(
      `buildStudioPlugin needs ${NEEDED_TOOLS} and found ${installed.join(' and ')}: install what it needs as dev dependencies, or keep the plugin's own build script, which this does not touch.`,
    );
  }
  const [vite, { default: react }] = await Promise.all([
    import('vite'),
    import('@vitejs/plugin-react'),
  ]);
  return { vite, react };
}

export type Tools = Awaited<ReturnType<typeof loadTools>>;
