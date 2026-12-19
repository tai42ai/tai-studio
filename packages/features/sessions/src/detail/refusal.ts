import { ApiError } from '@tai42/api-client';

import type { SessionConnection } from './stream';

/**
 * Why the session is not the caller's to see, or no more: its record's `404`, before or after it
 * was read, or its stream's refusal. `null` where nothing says so.
 */
export function detailRefusal(
  recordError: Error | null,
  connection: SessionConnection,
): Error | null {
  if (recordError instanceof ApiError && recordError.status === 404) return recordError;
  return connection.state === 'refused' ? connection.error : null;
}
