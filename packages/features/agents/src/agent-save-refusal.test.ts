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
