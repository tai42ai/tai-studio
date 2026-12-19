/** The reader of the refusals a schema change answers when it is judged against stored records. */
import { ApiError } from './errors';
import { stateMigrationFailure, stateSchemaNarrowing, type StateSubject } from './schemas/states';

/**
 * Why a schema change (a re-declare, a template attach, detach or replace) was refused over
 * stored records:
 * - `narrows`: the new schema narrows the one `state` has; a migration program resolves it.
 * - `failed`: the program did not produce a fitting document for `subject` of `state`.
 * - `program`: the program itself does not compile; the error's message says why.
 */
export type StateMigrationRefusal =
  | { readonly kind: 'narrows'; readonly state: string }
  | {
      readonly kind: 'failed';
      readonly state: string;
      readonly subject: StateSubject;
      readonly reason: string;
    }
  | { readonly kind: 'program' };

/**
 * Read `error` as a schema change's migration refusal, by its code and parsed body (a
 * malformed body throws). Any other error, every other 409 included, answers `null`.
 */
export const stateMigrationRefusalFromError = (error: unknown): StateMigrationRefusal | null => {
  if (!(error instanceof ApiError)) return null;
  switch (error.code) {
    case 'state-schema-narrows':
      return { kind: 'narrows', ...stateSchemaNarrowing.parse(error.body) };
    case 'state-migration-failed':
      return { kind: 'failed', ...stateMigrationFailure.parse(error.body) };
    case 'state-migration-program':
      return { kind: 'program' };
    default:
      return null;
  }
};
