import {
  type RefreshableRead,
  useRegisterRefreshableRead,
} from '../components/failed-refresh-notice';
import { isForbiddenError } from '../errors';

/** Whether the caller's access refused `read`. */
export function isForbiddenRead(read: {
  readonly isError: boolean;
  readonly error: unknown;
}): boolean {
  return read.isError && isForbiddenError(read.error);
}

/** `read` as a line of failed re-reads takes it: a refusal is no failed re-read. */
export function unlessForbidden(read: RefreshableRead): RefreshableRead {
  return {
    isRefetchError: read.isRefetchError && !isForbiddenError(read.error),
    error: read.error,
    refetch: read.refetch,
  };
}

/**
 * Register `read` with the line of failed re-reads, except where the caller's access refused it:
 * the field it feeds says that itself. Returns whether it was refused.
 */
export function useForbiddenRead(read: RefreshableRead & { readonly isError: boolean }): boolean {
  useRegisterRefreshableRead(unlessForbidden(read));
  return isForbiddenRead(read);
}
