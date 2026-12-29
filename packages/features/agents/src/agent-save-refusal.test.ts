import { ApiConflictError, ApiError } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { type AgentField, type SaveRefusal, saveRefusalOf } from './agent-save-refusal';

/** A `400` whose body names the request-body `member` it refuses. */
function refusal(message: string, member?: string): ApiError {
  const body = member === undefined ? { error: message } : { error: message, field: member };
  return new ApiError(message, 400, undefined, undefined, body);
}

/** The refusal `error` makes, placed while the fields `onScreen` holds for are on screen. */
function refusalOf(
  error: unknown,
  onScreen: (field: AgentField) => boolean = () => true,
): SaveRefusal {
  const placed = saveRefusalOf(error, onScreen);
  if (placed === null) throw new Error('expected a refusal');
  return placed;
}

describe('saveRefusalOf', () => {
  it('is null while there is no error', () => {
    expect(saveRefusalOf(null, () => true)).toBeNull();
  });

  it.each([
    ['name', 'name'],
    ['kind', 'kind'],
    ['instructions', 'instructions'],
    ['skills', 'skills'],
    ['tools', 'tools'],
    ['sandbox_profile', 'sandboxProfile'],
    ['retention_seconds', 'retentionSeconds'],
    ['kind_settings', 'kindSettings'],
  ] as const)('a refusal naming %j sits under its control', (member, field) => {
    expect(refusalOf(refusal('refused', member))).toEqual({
      message: 'refused',
      field,
      conflict: false,
    });
  });

  it('reads the member from the body, never the text', () => {
    expect(refusalOf(refusal('unknown tool notes_search')).field).toBeNull();
    expect(refusalOf(refusal('kind ghost is not registered', 'tools')).field).toBe('tools');
  });

  it('a member the editor has no control for sits under the footer', () => {
    expect(refusalOf(refusal('invalid agent name', 'new_name')).field).toBeNull();
  });

  it('a 409 that names no member is a conflict under the footer', () => {
    const error = new ApiConflictError('agent planner has a newer version', {
      error: 'agent planner has a newer version',
    });
    expect(refusalOf(error)).toEqual({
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
    expect(refusalOf(error)).toEqual({
      message: 'agent planner already exists',
      field: 'name',
      conflict: true,
    });
  });

  it('any other refusal sits under the footer with its text', () => {
    expect(refusalOf(new ApiError('you have 20 agents; the limit is 20.', 429))).toEqual({
      message: 'you have 20 agents; the limit is 20.',
      field: null,
      conflict: false,
    });
    expect(refusalOf(new ApiError('invalid agent: kind: too short', 422)).field).toBeNull();
  });

  it('a validation refusal sits under the control of the member its first fields entry names', () => {
    const error = new ApiError('invalid request body', 422, undefined, undefined, {
      error: 'invalid request body',
      fields: [{ loc: ['tools'], type: 'value_error' }],
    });
    expect(refusalOf(error)).toEqual({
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
    expect(refusalOf(error).field).toBe('skills');
  });

  it('a refusal naming keep_running, a member with no control of its own, sits under the footer', () => {
    expect(refusalOf(refusal('refused', 'keep_running')).field).toBeNull();
  });

  it('a refusal naming environment sits under Environment', () => {
    const reach = refusal(
      'your environment reach is the base image only; packages or an image are not yours to set',
      'environment',
    );
    expect(refusalOf(reach)).toEqual({
      message:
        'your environment reach is the base image only; packages or an image are not yours to set',
      field: 'environment',
      conflict: false,
    });
  });

  it('a validation refusal of a nested environment member sits under Environment', () => {
    const error = new ApiError('invalid request body', 422, undefined, undefined, {
      error: 'invalid request body',
      fields: [{ loc: ['environment', 'image'], type: 'string_type' }],
    });
    expect(refusalOf(error).field).toBe('environment');
  });

  it('a validation refusal of a member the editor has no control for sits under the footer', () => {
    const error = new ApiError('invalid request body', 422, undefined, undefined, {
      error: 'invalid request body',
      fields: [{ loc: ['keep_running'], type: 'bool_type' }],
    });
    expect(refusalOf(error).field).toBeNull();
  });

  it('a field in the body wins over its fields', () => {
    const error = new ApiError('kind ghost is not registered', 400, undefined, undefined, {
      error: 'kind ghost is not registered',
      field: 'kind',
      fields: [{ loc: ['tools'], type: 'value_error' }],
    });
    expect(refusalOf(error).field).toBe('kind');
  });
});

describe('saveRefusalOf placing', () => {
  const settings = refusal('model is not known', 'kind_settings');

  it('keeps a refusal under its field while that field is on screen', () => {
    expect(refusalOf(settings)).toEqual({
      message: 'model is not known',
      field: 'kindSettings',
      conflict: false,
    });
  });

  it('moves a refusal under the footer when its field is not on screen', () => {
    expect(refusalOf(settings, (field) => field !== 'kindSettings')).toEqual({
      message: 'model is not known',
      field: null,
      conflict: false,
    });
  });
});
