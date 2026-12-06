import { ApiConflictError, ApiError } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { placeRefusal, saveRefusalOf } from './agent-save-refusal';

describe('saveRefusalOf', () => {
  it.each([
    ["invalid agent name 'A B': must match ^[a-z]", 'name'],
    ['kind ghost is not registered', 'kind'],
    ['unknown tool notes_search', 'tools'],
    ['network egress is above the deployment ceiling internal', 'network'],
    ['kind_settings is not valid for kind claude-code: model: required', 'kindSettings'],
  ] as const)('a 400 %j sits under its field', (message, field) => {
    expect(saveRefusalOf(new ApiError(message, 400), false)).toEqual({
      message,
      field,
      conflict: false,
    });
  });

  it('a 409 on a saved agent is a conflict under the footer', () => {
    expect(saveRefusalOf(new ApiConflictError('agent planner has a newer version'), false)).toEqual(
      { message: 'agent planner has a newer version', field: null, conflict: true },
    );
  });

  it('a 409 on a new agent is its name taken, under the name, with no conflict', () => {
    expect(saveRefusalOf(new ApiConflictError('agent planner already exists'), true)).toEqual({
      message: 'agent planner already exists',
      field: 'name',
      conflict: false,
    });
  });

  it('any other refusal sits under the footer with its text', () => {
    expect(saveRefusalOf(new ApiError('you have 20 agents; the limit is 20.', 429), true)).toEqual({
      message: 'you have 20 agents; the limit is 20.',
      field: null,
      conflict: false,
    });
    expect(
      saveRefusalOf(new ApiError('invalid agent: kind: too short', 422), false).field,
    ).toBeNull();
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
