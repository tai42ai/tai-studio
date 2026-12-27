/** Every plugin binds the served React: a name it lacks fails the plugin's module at link time. */
import React from 'react';
import { expect, it } from 'vitest';

import * as vendor from './react';

it("exports every public name of the installed React, bound to React's own", () => {
  const { default: whole, ...named } = vendor;
  expect(whole).toBe(React);
  expect(named).toEqual({ ...React });
});
