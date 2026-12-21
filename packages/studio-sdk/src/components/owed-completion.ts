import { errorStatus } from '../errors';

/** True where a route that owes a completion after its act answered that the act landed and the completion is owed. */
export function landedWithCompletionOwed(error: unknown): boolean {
  return errorStatus(error) === 503;
}
