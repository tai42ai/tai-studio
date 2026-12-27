/**
 * TanStack Query key factory for the hooks surface. The hook list is keyed
 * `['hooks', topic]` so changing the topic filter is a distinct key that
 * refetches; an empty topic string is the "list all" variant. Post-mutation
 * invalidation targets every variant by matching the `'hooks'` root, so a
 * register or unregister refreshes the list regardless of the active filter.
 */
import type { Query } from '@tanstack/react-query';

export { tokensPayloadKey } from '@tai42/studio-sdk';

/** The shared root segment every hooks-list key starts with. */
export const HOOKS_KEY_ROOT = 'hooks' as const;

/** Key for the hook list under a given topic filter (empty string = list all). */
export function hooksListKey(topic: string): readonly [typeof HOOKS_KEY_ROOT, string] {
  return [HOOKS_KEY_ROOT, topic];
}

/**
 * Key for the registered webhook-verifier catalog (the bind picker's source). It
 * sits under its OWN root, distinct from {@link HOOKS_KEY_ROOT}: the catalog is a
 * server-fixed registry that a bind/unbind never changes, so the list-invalidation
 * a bind fires must not needlessly refetch it.
 */
export const hookVerifiersKey = ['hook-verifiers'] as const;

/**
 * Key for the conversation targets a hook's subject may point at. It sits under its OWN root,
 * distinct from {@link HOOKS_KEY_ROOT}: any second segment there is a topic someone may filter by.
 */
export const conversationTargetsKey = ['hook-conversation-targets'] as const;

/** The shared root segment the trigger-links list key starts with. It sits under
 * its OWN root, distinct from {@link HOOKS_KEY_ROOT}: a hook register/unregister
 * must not needlessly refetch the trigger links, and vice versa. */
export const TRIGGER_LINKS_KEY_ROOT = 'trigger-links' as const;

/** Key for the trigger-links list (there is one unfiltered list). */
export function triggerLinksListKey(): readonly [typeof TRIGGER_LINKS_KEY_ROOT] {
  return [TRIGGER_LINKS_KEY_ROOT];
}

/** Matches every read a topic's verifier binding shows in: the hook lists, which carry the
 *  bindings, and the trigger links, whose doors are derived from them. */
export function readsTopicVerifiers({ queryKey }: Pick<Query, 'queryKey'>): boolean {
  return queryKey[0] === HOOKS_KEY_ROOT || queryKey[0] === TRIGGER_LINKS_KEY_ROOT;
}
