/** The structured-error readers: the holders of a refused rename or delete, the stored
 *  preset a read could not walk, and the request-body member a refusal names. */
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import {
  ApiConflictError,
  ApiError,
  holdersFromError,
  isCloseRefusal,
  refusedFieldFromError,
  refusedFieldsFromError,
  runsAsRefusalOf,
  storedPresetFaultFromError,
} from './errors';

const holder = {
  kind: 'hook',
  tag: 'hooks',
  name: 'h',
  locator: { hook: 'h' },
  summary: "hook 'h' names 'jq/gate' at condition",
  owned_kind: null,
};

describe('holdersFromError', () => {
  it('reads the holders a 409 body carries', () => {
    const error = new ApiError('held by: …', 409, undefined, undefined, {
      error: 'held by: …',
      holders: [holder],
    });
    expect(holdersFromError(error)).toEqual([holder]);
  });

  it('answers null for a body without holders and for a non-ApiError', () => {
    expect(
      holdersFromError(new ApiError('boom', 500, undefined, undefined, { error: 'boom' })),
    ).toBeNull();
    expect(holdersFromError(new ApiError('boom', 500))).toBeNull();
    expect(holdersFromError(new Error('boom'))).toBeNull();
  });

  it('throws on a malformed holders list', () => {
    const error = new ApiError('held', 409, undefined, undefined, { holders: [{ kind: 'hook' }] });
    expect(() => holdersFromError(error)).toThrow();
  });
});

describe('storedPresetFaultFromError', () => {
  it('answers the preset name a stored-preset-unreadable error carries', () => {
    const error = new ApiError('unreadable', 500, 'stored-preset-unreadable', undefined, {
      error: 'unreadable',
      code: 'stored-preset-unreadable',
      preset: 'nightly',
    });
    expect(storedPresetFaultFromError(error)).toBe('nightly');
  });

  it('throws when the code is set but the preset name is missing or empty', () => {
    const missing = new ApiError('x', 500, 'stored-preset-unreadable', undefined, { error: 'x' });
    const empty = new ApiError('x', 500, 'stored-preset-unreadable', undefined, { preset: '' });
    expect(() => storedPresetFaultFromError(missing)).toThrow('carried no stored preset name');
    expect(() => storedPresetFaultFromError(empty)).toThrow('carried no stored preset name');
  });

  it('answers null for any other error', () => {
    expect(storedPresetFaultFromError(new ApiError('x', 500, 'other'))).toBeNull();
    expect(storedPresetFaultFromError(new Error('x'))).toBeNull();
  });
});

describe('refusedFieldFromError', () => {
  it('answers the request-body member a refusal names', () => {
    const error = new ApiError('kind ghost is not registered', 400, undefined, undefined, {
      error: 'kind ghost is not registered',
      field: 'kind',
    });
    expect(refusedFieldFromError(error)).toBe('kind');
  });

  it('answers null for a body naming no member, no body or no ApiError', () => {
    expect(
      refusedFieldFromError(new ApiError('boom', 400, undefined, undefined, { error: 'boom' })),
    ).toBeNull();
    expect(refusedFieldFromError(new ApiError('boom', 400))).toBeNull();
    expect(refusedFieldFromError(new Error('boom'))).toBeNull();
  });

  it('throws on a field that is no string', () => {
    const error = new ApiError('boom', 400, undefined, undefined, { error: 'boom', field: 3 });
    expect(() => refusedFieldFromError(error)).toThrow(ZodError);
  });
});

describe('refusedFieldsFromError', () => {
  it('answers the request members a validation refusal names', () => {
    const fields = [
      { loc: ['tools'], type: 'value_error' },
      { loc: ['environment', 'mounts', 0], type: 'string_type' },
    ];
    const error = new ApiError('invalid request body', 422, undefined, undefined, {
      error: 'invalid request body',
      fields,
    });
    expect(refusedFieldsFromError(error)).toEqual(fields);
  });

  it('answers null for a body without fields, no body or no ApiError', () => {
    expect(
      refusedFieldsFromError(new ApiError('boom', 400, undefined, undefined, { error: 'boom' })),
    ).toBeNull();
    expect(refusedFieldsFromError(new ApiError('boom', 422))).toBeNull();
    expect(refusedFieldsFromError(new Error('boom'))).toBeNull();
  });

  it('throws on a malformed fields list', () => {
    const error = new ApiError('invalid request body', 422, undefined, undefined, {
      error: 'invalid request body',
      fields: [{ loc: 'tools' }],
    });
    expect(() => refusedFieldsFromError(error)).toThrow(ZodError);
  });
});

describe('isCloseRefusal', () => {
  it('answers true for a refusal carrying the close_refused code', () => {
    const text = 'a turn is running; close with force to stop it';
    expect(
      isCloseRefusal(
        new ApiConflictError(text, { error: text, code: 'close_refused' }, 'close_refused'),
      ),
    ).toBe(true);
  });

  it('answers false for a 409 with no code, another code, or no ApiError', () => {
    const inFlight = "conversation thread 'chat/+1' has a turn in flight; retry once it drains";
    expect(isCloseRefusal(new ApiConflictError(inFlight, { error: inFlight }))).toBe(false);
    expect(isCloseRefusal(new ApiError('held', 409, 'other'))).toBe(false);
    expect(isCloseRefusal(new Error('close_refused'))).toBe(false);
  });
});

describe('runsAsRefusalOf', () => {
  const blank = 'a route needs a key to run as: set runs_as';

  it('answers the text of a refusal naming the runs_as member', () => {
    const refusal = new ApiError(blank, 400, undefined, undefined, {
      error: blank,
      field: 'runs_as',
    });
    expect(runsAsRefusalOf(refusal)).toBe(blank);
  });

  it('answers null for a refusal naming another member or none, and for no ApiError', () => {
    const other = new ApiError('session s-1 is not yours', 400, undefined, undefined, {
      error: 'session s-1 is not yours',
      field: 'target_name',
    });
    expect(runsAsRefusalOf(other)).toBeNull();
    expect(
      runsAsRefusalOf(new ApiError(blank, 400, undefined, undefined, { error: blank })),
    ).toBeNull();
    expect(runsAsRefusalOf(null)).toBeNull();
  });
});
