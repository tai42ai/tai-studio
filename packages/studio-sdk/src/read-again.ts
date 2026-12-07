/** The two query-client calls {@link readAgain} makes, as `QueryClient` types them. */
export interface QueryReads {
  cancelQueries(
    filters: { queryKey: readonly unknown[] },
    options: { silent: boolean },
  ): Promise<void>;
  invalidateQueries(
    filters: { queryKey: readonly unknown[] },
    options: { throwOnError?: boolean },
  ): Promise<void>;
}

/**
 * Read `queryKey` again after an event. A read that began before the event cannot carry
 * it, so one in flight is abandoned, a first read included, which an invalidation alone
 * would join. What the key already holds stays until the new answer.
 *
 * The two calls run in one step, and the cancel is `silent`: a caller still waiting on the
 * abandoned read then settles with the read that replaced it, never with the old data.
 *
 * @param options.throwOnError - reject when the read fails; by default the promise resolves
 * either way and the failure is the query's own state.
 */
export function readAgain(
  queryClient: QueryReads,
  queryKey: readonly unknown[],
  options: { readonly throwOnError?: boolean } = {},
): Promise<void> {
  void queryClient.cancelQueries({ queryKey }, { silent: true });
  return queryClient.invalidateQueries({ queryKey }, options);
}
