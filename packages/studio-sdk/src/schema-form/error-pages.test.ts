import { describe, expect, it } from 'vitest';

import { errorPathField, firstPageWithError } from './error-pages';

describe('errorPathField', () => {
  it('maps a nested error path to its top-level field', () => {
    const fields = ['name', 'addr', 'items'];
    expect(errorPathField('name', fields)).toBe('name');
    expect(errorPathField('addr.city', fields)).toBe('addr');
    expect(errorPathField('items[0].label', fields)).toBe('items');
  });

  it('finds a field whose own name holds a dot or a bracket', () => {
    const fields = ['a', 'a.b', 'tags[0]'];
    expect(errorPathField('a.b', fields)).toBe('a.b');
    expect(errorPathField('a.b.c', fields)).toBe('a.b');
    expect(errorPathField('a.c', fields)).toBe('a');
    expect(errorPathField('tags[0]', fields)).toBe('tags[0]');
    expect(errorPathField('tags[0][1]', fields)).toBe('tags[0]');
  });

  it('gives no field for a path that belongs to none', () => {
    expect(errorPathField('', ['name'])).toBeUndefined();
    expect(errorPathField('names', ['name'])).toBeUndefined();
  });
});

describe('firstPageWithError', () => {
  it('returns the index of the first page carrying an errored field (nested paths included)', () => {
    const pages = [{ fields: ['name'] }, { fields: ['addr'] }];
    expect(firstPageWithError(pages, { 'addr.city': 'required' })).toBe(1);
  });

  it('finds the page of a field whose name holds a dot or a bracket', () => {
    const pages = [{ fields: ['a'] }, { fields: ['a.b'] }, { fields: ['tags[0]'] }];
    expect(firstPageWithError(pages, { 'a.b': 'required' })).toBe(1);
    expect(firstPageWithError(pages, { 'tags[0]': 'required' })).toBe(2);
  });

  it('returns -1 when no page carries an errored field', () => {
    expect(firstPageWithError([{ fields: ['name'] }], { phone: 'required' })).toBe(-1);
  });
});
