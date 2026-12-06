import { ApiConflictError, ApiError } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { saveRefusalOf } from './agent-save-refusal';

describe('saveRefusalOf', () => {
  it.each([
    ["invalid agent name 'A B': must match ^[a-z]", 'name'],
    ['kind ghost is not registered', 'kind'],
    ['unknown tool notes_search', 'tools'],
    ['network egress is above the deployment ceiling internal', 'network'],
    ['kind_settings is not valid for kind claude-code: model: required', 'kindSettings'],
  ] as const)('a 400 %j sits under its field', (message, field) => {
    expect(saveRefusalOf(new ApiError(message, 400))).toEqual({
      message,
      field,
      conflict: false,
    });
  });

  it('a 409 is a conflict under the footer', () => {
    expect(saveRefusalOf(new ApiConflictError('agent planner already exists'))).toEqual({
      message: 'agent planner already exists',
      field: null,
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
