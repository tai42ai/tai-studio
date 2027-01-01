/**
 * The entry of a served vendor module that hands a CommonJS package on whole.
 *
 * `export * from` such a package yields only `default` in the build, so a plugin's
 * `import { useState } from 'react'` would fail at link time. The entry's source is
 * therefore made from the names the package itself exports, each bound to the package's own.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const ID_PREFIX = 'tai-vendor:';
const RESOLVED_PREFIX = `\0${ID_PREFIX}`;

/**
 * The build input that hands `specifier` on.
 *
 * @param {string} specifier
 */
export const vendorEntryId = (specifier) => `${ID_PREFIX}${specifier}`;

/**
 * The entry's source: the whole module as `default`, and every name it exports.
 *
 * @param {string} specifier
 * @param {object} exported The module `specifier` resolves to.
 */
export const vendorEntrySource = (specifier, exported) =>
  `import whole from ${JSON.stringify(specifier)};\n` +
  'export default whole;\n' +
  `export const { ${Object.keys(exported).join(', ')} } = whole;\n`;

/** @type {import('vite').Plugin} */
export const serveVendorEntries = {
  name: 'tai-vendor-entries',
  resolveId(id) {
    return id.startsWith(ID_PREFIX) ? `\0${id}` : undefined;
  },
  load(id) {
    if (!id.startsWith(RESOLVED_PREFIX)) return undefined;
    const specifier = id.slice(RESOLVED_PREFIX.length);
    return vendorEntrySource(specifier, require(specifier));
  },
};
