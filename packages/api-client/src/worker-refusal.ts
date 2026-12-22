/**
 * What a `503` says of the change it answers, by its body's envelope. A worker's door answers two
 * before a change begins, each retriable: the reload gate held (`{ error, reloading: true }`), or
 * the worker leaving (`{ error, leaving }`). A route that made a change which landed, and did not
 * finish, answers `{ error, completion_owed: true }`; its message names the change and what is not
 * done. Any other `503` is a refusal.
 */
import { ApiError } from './errors';
import { completionOwedError, leavingError, reloadingError } from './generated/openapi-schemas';

/** Whether `error` is the reload gate's refusal: a `503` whose body is the reloading envelope. */
export const isReloadingError = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 503 && reloadingError.safeParse(error.body).success;

/**
 * Whether `error` is a leaving worker's refusal: a `503` whose body is the leaving envelope. The
 * worker begins no change; another worker takes the same request.
 */
export const isWorkerLeavingError = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 503 && leavingError.safeParse(error.body).success;

/**
 * Whether `error` answers a request that made a change which landed, and did not finish: a `503`
 * whose body is the completion-owed envelope, its message the change and what is not done.
 */
export const isCompletionOwedError = (error: unknown): boolean =>
  error instanceof ApiError &&
  error.status === 503 &&
  completionOwedError.safeParse(error.body).success;
