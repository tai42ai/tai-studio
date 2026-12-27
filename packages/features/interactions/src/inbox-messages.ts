/** The messages the inbox shows for a question that cannot be read, a failed withdraw and a failed read. */
import { ApiConflictError, ApiError } from '@tai42/api-client';

export const UNREADABLE_LABEL = 'Cannot be read';
export const UNREADABLE_MESSAGE =
  'This question cannot be read, so it cannot be answered. It waits until it is cancelled.';

/**
 * The withdraw-confirm's specific failure copy. A 409 means the question was answered
 * (by another client, or by a door resuming the run that asked it, in the meantime) or
 * already withdrawn, and is no longer cancellable; a 404 means it is already gone
 * (answered, withdrawn, or expired). Both are states the operator cannot retry, so the
 * dialog names them plainly rather than showing a raw server line. Any other failure falls
 * through to the generic message.
 */
const CANCEL_CONFLICT_MESSAGE =
  'This question was already answered or withdrawn and can no longer be cancelled.';
const CANCEL_GONE_MESSAGE =
  'This question is no longer pending — it may have been answered or already withdrawn.';

/** Resolve the message the withdraw-confirm dialog shows for a failed cancel. */
export function resolveCancelError(error: Error | null): string | null {
  if (error === null) return null;
  if (error instanceof ApiConflictError) return CANCEL_CONFLICT_MESSAGE;
  if (error instanceof ApiError && error.status === 404) return CANCEL_GONE_MESSAGE;
  return error.message;
}

/**
 * Resolve the message the page's ErrorState shows for a read failure: a list-read
 * failure first, then a stream error.
 */
export function resolveErrorMessage(
  streamError: Error | null,
  loadError: Error | null,
): string | null {
  if (loadError !== null) return loadError.message;
  if (streamError !== null) return streamError.message;
  return null;
}
