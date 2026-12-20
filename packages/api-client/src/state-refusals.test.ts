/** The reader of a schema change's migration refusals recognises each by its code, never its text. */
import { describe, expect, it } from 'vitest';

import { ApiError } from './errors';
import { stateMigrationRefusalFromError } from './state-refusals';

function refusal(status: number, code: string, body: Record<string, unknown>): ApiError {
  return new ApiError('x', status, code, undefined, { error: 'x', code, ...body });
}

describe('stateMigrationRefusalFromError', () => {
  const subject = { target_kind: 'agent', target_name: 'assistant', kind: 'thread', key: 't-1' };

  it('reads the state whose schema a change narrows', () => {
    const error = refusal(409, 'state-schema-narrows', {
      state: 'notes',
      reasons: ['body is removed'],
      template: 'summary',
      path: ['summary'],
    });
    expect(stateMigrationRefusalFromError(error)).toEqual({ kind: 'narrows', state: 'notes' });
  });

  it('reads the state, the subject and the reason a failed migration names', () => {
    const error = refusal(409, 'state-migration-failed', {
      state: 'notes',
      subject,
      reason: 'title is required',
    });
    expect(stateMigrationRefusalFromError(error)).toEqual({
      kind: 'failed',
      state: 'notes',
      subject,
      reason: 'title is required',
    });
  });

  it('reads a program that does not compile, for a change that names no state too', () => {
    expect(stateMigrationRefusalFromError(refusal(422, 'state-migration-program', {}))).toEqual({
      kind: 'program',
    });
  });

  it.each(['state-schema-narrows', 'state-migration-failed'])(
    'throws when the code is %s but the body names no state',
    (code) => {
      expect(() => stateMigrationRefusalFromError(refusal(409, code, {}))).toThrow();
    },
  );

  it('answers null for any other error', () => {
    expect(stateMigrationRefusalFromError(new ApiError('narrows', 409))).toBeNull();
    expect(stateMigrationRefusalFromError(refusal(409, 'other', { state: 'notes' }))).toBeNull();
    expect(stateMigrationRefusalFromError(new Error('x'))).toBeNull();
  });
});
