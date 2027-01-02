import { build } from 'vite';
import { expect, test } from 'vitest';

import { refusePluginBuild } from './no-plugin-build.mjs';

const ENTRY = 'virtual:entry';

/** @param {string} code */
const bundle = (code) =>
  build({
    root: import.meta.dirname,
    configFile: false,
    logLevel: 'silent',
    plugins: [
      refusePluginBuild,
      {
        name: 'entry',
        resolveId: (id) => (id === ENTRY ? id : undefined),
        load: (id) => (id === ENTRY ? code : undefined),
      },
    ],
    build: {
      write: false,
      rolldownOptions: { input: ENTRY, preserveEntrySignatures: 'strict' },
    },
  });

test('a bundle that holds the plugin build fails, naming the module', async () => {
  await expect(bundle("export * from '@tai42/studio-sdk/plugin-build';")).rejects.toThrow(
    /holds modules of a Node build: .*plugin-build/,
  );
});

test('a bundle that reads the plugin contract passes', async () => {
  await expect(
    bundle("export { SHARED_MODULES } from '@tai42/studio-sdk/plugin-contract';"),
  ).resolves.toBeDefined();
});
