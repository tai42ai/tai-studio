/** Every plugin binds the served modules: a name an entry lacks fails the plugin's module at link time. */
import { expect, it } from 'vitest';

import { vendorEntrySource } from './vendor-entry.mjs';

it('hands on the whole module and exactly the names it exports, in its order', () => {
  const exported = {
    useThing: () => 'thing',
    __INTERNALS_DO_NOT_USE: {},
    Alpha: null,
    version: '1',
  };

  expect(vendorEntrySource('some-package/sub', exported)).toBe(
    'import whole from "some-package/sub";\n' +
      'export default whole;\n' +
      'export const { useThing, __INTERNALS_DO_NOT_USE, Alpha, version } = whole;\n',
  );
});
