/** The error helpers: the readable message and the no-grant refusal test. */
import { describe, expect, it } from 'vitest';

import { errorMessage, errorStatus, isForbiddenError } from './errors';

describe('errorStatus', () => {
  it("reads an object's numeric status", () => {
    expect(errorStatus({ status: 409 })).toBe(409);
    expect(errorStatus(Object.assign(new Error('owed'), { status: 503 }))).toBe(503);
  });

  it('is undefined for a status that is no number, an object without one and a non-object', () => {
    expect(errorStatus({ status: '409' })).toBeUndefined();
    expect(errorStatus(new Error('boom'))).toBeUndefined();
    expect(errorStatus(null)).toBeUndefined();
    expect(errorStatus(409)).toBeUndefined();
  });
});

describe('isForbiddenError', () => {
  it('is true for a 403', () => {
    expect(isForbiddenError({ status: 403 })).toBe(true);
    expect(isForbiddenError(Object.assign(new Error('forbidden'), { status: 403 }))).toBe(true);
  });

  it('is false for 401, 404, 501 and non-objects', () => {
    expect(isForbiddenError({ status: 401 })).toBe(false);
    expect(isForbiddenError(Object.assign(new Error('missing'), { status: 404 }))).toBe(false);
    expect(isForbiddenError({ status: 501 })).toBe(false);
    expect(isForbiddenError(null)).toBe(false);
    expect(isForbiddenError('403')).toBe(false);
    expect(isForbiddenError(403)).toBe(false);
  });
});

describe('errorMessage', () => {
  it('reads an Error, a string and anything else', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom');
    expect(errorMessage('plain')).toBe('plain');
    expect(errorMessage(42)).toBe('An unexpected error occurred.');
  });
});
