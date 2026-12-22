/** The value an open form holds while its controls and its reactions both change it. */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { FormValueChange } from './open-form-value';
import { useOpenFormValue } from './open-form-value';
import type { JsonSchema } from './types';

const SCHEMA: JsonSchema = {
  type: 'object',
  properties: { file: { type: 'string' }, note: { type: 'string' }, count: { type: 'string' } },
};

const openForm = (initial: unknown) =>
  renderHook(() => useOpenFormValue(SCHEMA, () => initial)).result;

describe('useOpenFormValue', () => {
  it('returns both of two changes made before one render, and names the second field alone', () => {
    const form = openForm({});
    const { change } = form.current;
    let first: FormValueChange | undefined;
    let second: FormValueChange | undefined;
    act(() => {
      first = change({ file: 'a' }, ['file']);
      second = change({ note: 'x' }, ['note']);
    });
    expect(first).toEqual({ value: { file: 'a' }, changed: ['file'] });
    expect(second).toEqual({ value: { file: 'a', note: 'x' }, changed: ['note'] });
    expect(form.current.value).toEqual({ file: 'a', note: 'x' });
  });

  it('keeps what an update filled under a change made before the next render', () => {
    const form = openForm({ file: 'a' });
    const { change, update } = form.current;
    let after: FormValueChange | undefined;
    act(() => {
      update({ values: { count: 'one' }, options: {} });
      after = change({ file: 'a', note: 'x' }, ['note']);
    });
    expect(after).toEqual({ value: { file: 'a', count: 'one', note: 'x' }, changed: ['note'] });
    expect(form.current.value).toEqual({ file: 'a', count: 'one', note: 'x' });
  });

  it('takes a change that names no fields whole, a scalar included', () => {
    const form = openForm({ file: 'a', note: 'x' });
    let after: FormValueChange | undefined;
    act(() => {
      after = form.current.change({ note: 'y' });
    });
    expect(after).toEqual({ value: { note: 'y' }, changed: ['file', 'note'] });

    act(() => {
      after = form.current.change('text');
    });
    expect(after).toEqual({ value: 'text', changed: ['note'] });
    expect(form.current.value).toBe('text');
  });
});
