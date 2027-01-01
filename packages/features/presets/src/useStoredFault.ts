/**
 * The stored row a presets read failed on, or `null`. Such a read fails until that row is
 * gone, so it stays out of the line of failed re-reads; every other read is registered there.
 */
import { type RefreshableRead, useApi, useRegisterRefreshableRead } from '@tai42/studio-sdk';

export function useStoredFault(
  query: RefreshableRead & { readonly isError: boolean },
): string | null {
  const api = useApi();
  const faulted = query.isError ? api.storedPresetFaultFromError(query.error) : null;
  useRegisterRefreshableRead({
    isRefetchError: query.isRefetchError && faulted === null,
    error: query.error,
    refetch: query.refetch,
  });
  return faulted;
}
