import { ApiConflictError, ApiError } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { placeRefusal, saveRefusalOf } from './agent-save-refusal';

/** A `400` whose body names the request-body `member` it refuses. */
function refusal(message: string, member?: string): ApiError {
  const body = member === undefined ? { error: message } : { error: message, field: member };
  return new ApiError(message, 400, undefined, undefined, body);
}

describe('saveRefusalOf', () => {
  it.each([
    ['name', 'name'],
    ['kind', 'kind'],
    ['instructions', 'instructions'],
    ['skills', 'skills'],
    ['tools', 'tools'],
    ['network', 'network'],
    ['kind_settings', 'kindSettings'],
  ] as const)('a refusal naming %j sits under its control', (member, field) => {
    expect(saveRefusalOf(refusal('refused', member))).toEqual({
      message: 'refused',
      field,
      conflict: false,
    });
  });

  it('reads the member from the body, never the text', () => {
    expect(saveRefusalOf(refusal('unknown tool notes_search')).field).toBeNull();
    expect(saveRefusalOf(refusal('kind ghost is not registered', 'tools')).field).toBe('tools');
  });

  it('a member the editor has no control for sits under the footer', () => {
    expect(saveRefusalOf(refusal('invalid agent name', 'new_name')).field).toBeNull();
  });

  it('a 409 that names no member is a conflict under the footer', () => {
    const error = new ApiConflictError('agent planner has a newer version', {
      error: 'agent planner has a newer version',
    });
    expect(saveRefusalOf(error)).toEqual({
      message: 'agent planner has a newer version',
      field: null,
      conflict: true,
    });
  });

  it('a 409 that names a member is a conflict under its control', () => {
    const error = new ApiConflictError('agent planner already exists', {
      error: 'agent planner already exists',
      field: 'name',
    });
    expect(saveRefusalOf(error)).toEqual({
      message: 'agent planner already exists',
      field: 'name',
      conflict: true,
    });
  });

  it('any other refusal sits under the footer with its text', () => {
    expect(saveRefusalOf(new ApiError('you have 20 agents; the limit is 20.', 429))).toEqual({
      message: 'you have 20 agents; the limit is 20.',
      field: null,
      conflict: false,
    });
    expect(saveRefusalOf(new ApiError('invalid agent: kind: too short', 422)).field).toBeNull();
  });

  it('a validation refusal sits under the control of the member its first fields entry names', () => {
    const error = new ApiError('invalid request body', 422, undefined, undefined, {
      error: 'invalid request body',
      fields: [{ loc: ['tools'], type: 'value_error' }],
    });
    expect(saveRefusalOf(error)).toEqual({
      message: 'invalid request body',
      field: 'tools',
      conflict: false,
    });
  });

  it('a validation refusal naming skills sits under Skills', () => {
    const error = new ApiError('invalid request body', 422, undefined, undefined, {
      error: 'invalid request body',
      fields: [{ loc: ['skills'], type: 'value_error' }],
    });
    expect(saveRefusalOf(error).field).toBe('skills');
  });

  it.each(['environment', 'keep_running'])(
    'a refusal naming %j, a member with no control of its own, sits under the footer',
    (member) => {
      expect(saveRefusalOf(refusal('refused', member)).field).toBeNull();
    },
  );

  it('a validation refusal of a member the editor has no control for sits under the footer', () => {
    const error = new ApiError('invalid request body', 422, undefined, undefined, {
      error: 'invalid request body',
      fields: [{ loc: ['environment', 'image'], type: 'string_type' }],
    });
    expect(saveRefusalOf(error).field).toBeNull();
  });

  it('a field in the body wins over its fields', () => {
    const error = new ApiError('kind ghost is not registered', 400, undefined, undefined, {
      error: 'kind ghost is not registered',
      field: 'kind',
      fields: [{ loc: ['tools'], type: 'value_error' }],
    });
    expect(saveRefusalOf(error).field).toBe('kind');
  });
});

describe('placeRefusal', () => {
  const network = {
    message: 'network egress is above',
    field: 'network',
    conflict: false,
  } as const;

  it('keeps a refusal under its field while that field is on screen', () => {
    expect(placeRefusal(network, () => true)).toEqual(network);
  });

  it('moves a refusal under the footer when its field is not on screen', () => {
    expect(placeRefusal(network, (field) => field !== 'network')).toEqual({
      ...network,
      field: null,
    });
  });
});
