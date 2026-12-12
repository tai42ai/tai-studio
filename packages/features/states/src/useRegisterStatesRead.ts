/**
 * Report a states read to the screen's line of a failed re-read. A read refused because the
 * states store is OFF keeps its own FeatureDisabled state, so it is not reported.
 */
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
