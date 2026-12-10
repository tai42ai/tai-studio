/**
 * Refreshes the cached attachments of the states a saved binding names. Saving a binding
 * attaches every checked template the state does not carry yet, so each bound state's
 * attachments read and its composite read are stale once a door's save lands. Takes the
 * cache structurally (a TanStack `QueryClient` satisfies it), so the SDK names no query
 * library.
 */
import { stateAttachmentsKey, stateDetailKey } from '../query-keys';
import { boundStateNames } from './binding-reads';

/** The cache operation the refresh needs, as a TanStack `QueryClient` offers it. */
export interface QueryInvalidator {
  invalidateQueries(filters: { readonly queryKey: readonly unknown[] }): Promise<void>;
}

/** Invalidate the attachments and composite read of each state `binding` names; takes a
 *  request body's binding as sent, so only the state names are read. */
export async function invalidateBoundStateAttachments(
  cache: QueryInvalidator,
  binding: { readonly states: readonly { readonly state: string }[] } | null,
): Promise<void> {
  await Promise.all(
    boundStateNames(binding).flatMap((state) => [
      cache.invalidateQueries({ queryKey: stateAttachmentsKey(state) }),
      cache.invalidateQueries({ queryKey: stateDetailKey(state) }),
    ]),
  );
}
