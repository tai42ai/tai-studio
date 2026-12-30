import { describe, expect, it } from 'vitest';

import { settingsSchemaOf } from './settings-schema';

describe('settingsSchemaOf', () => {
  it('is the schema that declares a setting', () => {
    const schema = { type: 'object', properties: { model: { type: 'string' } } };
    expect(settingsSchemaOf(schema)).toBe(schema);
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['an open schema', {}],
    ['no property', { type: 'object', properties: {} }],
    ['properties that are no object', { properties: [] }],
  ])('is null for %s', (_served, served) => {
    expect(settingsSchemaOf(served)).toBeNull();
  });
});
