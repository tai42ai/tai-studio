/**
 * TanStack Query keys for the conversation monitor. Each key embeds the window it
 * queries with EXCEPT the page cursor: both paged reads are infinite queries, so
 * their accumulated pages live under one key and only a route/thread/page-size
 * change is a new cache entry.
 */

/** Key for the stored routing rows (the route picker). */
export { conversationRoutesKey } from '@tai42/studio-sdk';

/** Key for the replies a route on `door` may word; `undefined` before a door is picked. */
export function conversationReplyCodesKey(
  door: string | undefined,
): readonly ['conversations', 'reply-codes', string | null] {
  return ['conversations', 'reply-codes', door ?? null];
}

/** Key for the stored per-target presentation configs (the config admin surface). */
export const conversationConfigsKey = ['conversations', 'configs'] as const;

/** Key for the failed-delivery listing (spans every route the session reads). */
export const conversationFailedMessagesKey = ['conversations', 'failed-messages'] as const;

/** Prefix over every route's thread listings. */
export const conversationThreadListingsKey = ['conversations', 'threads'] as const;

/** Prefix over every read of any thread's transcript. */
export const conversationTranscriptsKey = ['conversations', 'transcript'] as const;

/** Prefix over every route's message searches. */
export const conversationMessageSearchesKey = ['conversations', 'message-search'] as const;

/** Prefix over EVERY thread listing of one route (any filter, any page size). */
export function conversationThreadsPrefix(
  routeName: string,
): readonly ['conversations', 'threads', string] {
  return [...conversationThreadListingsKey, routeName];
}

/** Key for one route's thread listing. The status/address filters are part of the
 * key: a different filter is a different listing, never this one re-paged. */
export function conversationThreadsKey(
  routeName: string,
  pageSize: number,
  status: string | undefined,
  address: string | undefined,
): readonly ['conversations', 'threads', string, number, string | null, string | null] {
  return [...conversationThreadsPrefix(routeName), pageSize, status ?? null, address ?? null];
}

/** Prefix over EVERY read of one thread's transcript (any page size, any `q`
 * filter). A write into the thread invalidates them all through this prefix. */
export function conversationTranscriptPrefix(
  routeName: string,
  threadId: string,
): readonly ['conversations', 'transcript', string, string] {
  return [...conversationTranscriptsKey, routeName, threadId];
}

/** Key for one thread's transcript. The `q` text filter is part of the key: a
 * filtered read is a different transcript window, never this one re-tailed. */
export function conversationTranscriptKey(
  routeName: string,
  threadId: string,
  pageSize: number,
  q: string | undefined,
): readonly ['conversations', 'transcript', string, string, number, string | null] {
  return [...conversationTranscriptPrefix(routeName, threadId), pageSize, q ?? null];
}

/** Key for one route's message search (`?q=`, across threads). */
export function conversationMessageSearchKey(
  routeName: string,
  pageSize: number,
  q: string,
): readonly ['conversations', 'message-search', string, number, string] {
  return [...conversationMessageSearchesKey, routeName, pageSize, q];
}

/** Key for one thread's reply mode (agent vs. manual). */
export function conversationThreadModeKey(
  routeName: string,
  threadId: string,
): readonly ['conversations', 'thread-mode', string, string] {
  return ['conversations', 'thread-mode', routeName, threadId];
}
