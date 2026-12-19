/** The three migration refusals a schema change can get, as the server sends them. */
import { ApiError } from '@tai42/api-client';

export const NARROWS_MESSAGE = "state 'profile' has records and the new schema narrows it";
export const PROGRAM_MESSAGE = 'the migration program does not compile';

function refusal(status: number, code: string, error: string, body: object): ApiError {
  return new ApiError(error, status, code, undefined, { error, code, ...body });
}

export const narrows = (): ApiError =>
  refusal(409, 'state-schema-narrows', NARROWS_MESSAGE, {
    state: 'profile',
    reasons: ['note is removed'],
  });

export const migrationFailed = (): ApiError =>
  refusal(409, 'state-migration-failed', 'the migration failed', {
    state: 'profile',
    subject: { target_kind: 'agent', target_name: 'assistant', kind: 'thread', key: 't-1' },
    reason: 'title is required',
  });

export const badProgram = (): ApiError =>
  refusal(422, 'state-migration-program', PROGRAM_MESSAGE, { state: 'profile' });
