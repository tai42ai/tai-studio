/**
 * Report a states read to the screen's line of a failed re-read. A read refused because the
 * states store is OFF keeps its own FeatureDisabled state, and a record read refused because
 * the record is missing keeps its own empty state, so neither is reported.
 */
import { ApiError } from '@tai42/api-client';
import {
  isFeatureDisabled,
  type RefreshableRead,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';

export function useRegisterStatesRead(read: RefreshableRead): void {
  useRegisterRefreshableRead({
    isRefetchError: read.isRefetchError && !isFeatureDisabled(read.error),
    error: read.error,
    refetch: read.refetch,
  });
}

/** Whether a read of one states record (a state, a template) was refused as missing. */
export function isMissingStatesRecord(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

/** Report a read of one states record: neither an OFF store nor a missing record is reported. */
export function useRegisterStatesRecordRead(read: RefreshableRead): void {
  useRegisterStatesRead({
    isRefetchError: read.isRefetchError && !isMissingStatesRecord(read.error),
    error: read.error,
    refetch: read.refetch,
  });
}
