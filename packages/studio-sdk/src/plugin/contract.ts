/**
 * The facts a plugin build reads. The module and what it imports load in plain Node, which
 * asks for the full file name in a relative import.
 */
export type { VersionGateResult } from './version.js';
export { checkPluginApiVersion, STUDIO_PLUGIN_API_VERSION } from './version.js';

/**
 * The specifiers the host's import map serves to a plugin bundle. Every plugin build leaves
 * them external: a bundled copy is a second instance beside the host's.
 */
export const SHARED_MODULES = [
  'react',
  'react-dom',
  'react/jsx-runtime',
  'react-dom/client',
  '@tai42/studio-sdk',
  '@tai42/jq-studio',
] as const;
