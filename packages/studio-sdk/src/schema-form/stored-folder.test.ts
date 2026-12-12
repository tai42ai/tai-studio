import { describe, expect, it } from 'vitest';

import { isStoredFolder, withoutStoredFolderFiles } from './stored-folder';
import type { JsonSchema } from './types';

const FOLDER: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: { name: { type: 'string' }, source: { type: 'string' } },
  required: ['name', 'source'],
  'x-tai42-stored-folder': true,
};

/** A kind's own model of the same shape, carrying no mark. */
const OWN_FOLDER: JsonSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    source: { type: 'string' },
    files: { type: 'array', items: { type: 'string' } },
  },
  required: ['name', 'source'],
};

const LABEL: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: { label: { type: 'string' }, files: { type: 'array', items: { type: 'string' } } },
  required: ['label'],
};

const SETTINGS: JsonSchema = {
  type: 'object',
  properties: {
    docs: { $ref: '#/$defs/StoredFolder' },
    more: { type: 'array', items: { $ref: '#/$defs/StoredFolder' } },
    maybe: { anyOf: [{ $ref: '#/$defs/StoredFolder' }, { type: 'null' }] },
    by_name: { type: 'object', additionalProperties: { $ref: '#/$defs/StoredFolder' } },
    nested: { $ref: '#/$defs/Nested' },
    either: { anyOf: [{ $ref: '#/$defs/StoredFolder' }, { $ref: '#/$defs/Label' }] },
    own: { $ref: '#/$defs/OwnFolder' },
    model: { type: 'string' },
  },
  $defs: {
    StoredFolder: FOLDER,
    OwnFolder: OWN_FOLDER,
    Label: LABEL,
    Nested: { type: 'object', properties: { inner: { $ref: '#/$defs/StoredFolder' } } },
  },
};

const pinned = (name: string) => ({
  name,
  source: `skills/${name}`,
  files: [`skills/${name}/a.md`],
});
const unpinned = (name: string) => ({ name, source: `skills/${name}` });

describe('isStoredFolder', () => {
  it('is true on a schema the contract marks, and false on the same shape unmarked', () => {
    expect(isStoredFolder(FOLDER)).toBe(true);
    expect(isStoredFolder(OWN_FOLDER)).toBe(false);
    expect(isStoredFolder({ ...FOLDER, 'x-tai42-stored-folder': 'yes' })).toBe(false);
  });
});

describe('withoutStoredFolderFiles', () => {
  it("leaves out every stored folder's files at every site, and keeps every other member", () => {
    const value = {
      docs: pinned('a'),
      more: [pinned('b'), pinned('c')],
      maybe: pinned('d'),
      by_name: { first: pinned('e') },
      nested: { inner: pinned('f') },
      either: pinned('g'),
      model: 'm1',
      undeclared: { files: ['kept'] },
    };
    const before = structuredClone(value);
    expect(withoutStoredFolderFiles(value, SETTINGS)).toEqual({
      docs: unpinned('a'),
      more: [unpinned('b'), unpinned('c')],
      maybe: unpinned('d'),
      by_name: { first: unpinned('e') },
      nested: { inner: unpinned('f') },
      either: unpinned('g'),
      model: 'm1',
      undeclared: { files: ['kept'] },
    });
    expect(value).toEqual(before);
  });

  it("keeps an optional folder that is null, a union's other variant and a kind's own unmarked model as given", () => {
    const value = {
      maybe: null,
      either: { label: 'x', files: ['x.md'] },
      own: pinned('h'),
    };
    expect(withoutStoredFolderFiles(value, SETTINGS)).toEqual(value);
  });

  it('throws on a reference the schema cannot resolve', () => {
    const broken: JsonSchema = { type: 'object', properties: { docs: { $ref: '#/$defs/Gone' } } };
    expect(() => withoutStoredFolderFiles({ docs: pinned('a') }, broken)).toThrow();
  });
});
