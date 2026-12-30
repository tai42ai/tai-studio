/**
 * The ends of a thread's destructive acts, held by the Conversations page so they outlive
 * the thread's pane: an act can end after the person opened another thread, another route
 * or "All routes". A done act drops the cached reads that hold message text, refreshes the
 * thread listings it changed and leaves the thread for its route's
 * list only where the person is still on it; a failure after its confirm closed is the page's
 * write line, under the thread's actions while the person is on that thread.
 */
import { useAppNavigate, useLeaveWhereStillOn } from '@tai42/studio-sdk';
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import {
  conversationFailedMessagesKey,
  conversationMessageSearchesKey,
  conversationThreadListingsKey,
  conversationThreadsPrefix,
  conversationTranscriptsKey,
} from './keys';
import type { PlaceView, ThreadPlace, WriteLine, WriteLineEnds } from './write-line';

/** A thread act that failed after its confirm closed. */
export interface ThreadActFailure {
  readonly at: ThreadPlace;
  readonly scope: 'delete thread' | 'erase person';
  /** What failed, as the page's line names it. */
  readonly about: string;
  readonly error: unknown;
}

export interface ThreadActEnds {
  /** The page's write line, for the actions to show a failure of theirs under themselves. */
  readonly line: WriteLine | null;
  /** A thread act opened: the last ending is answered. */
  readonly opened: () => void;
  readonly deleted: (at: ThreadPlace) => void;
  readonly erased: (at: ThreadPlace) => void;
  readonly failed: (failure: ThreadActFailure) => void;
}

/** Every read that holds message text, whatever thread or route it was made on. */
const MESSAGE_TEXT_READS = [
  conversationTranscriptsKey,
  conversationMessageSearchesKey,
  conversationFailedMessagesKey,
] as const;

/**
 * Drops every cached read that holds message text, once a thread or a person is forgotten: a
 * thread's messages show on each route it spans and in any search. A read no pane shows
 * leaves the cache; one a pane shows starts over from its first page, since a removed one
 * would leave that pane on what it last drew.
 */
export function dropMessageText(queryClient: QueryClient): void {
  for (const queryKey of MESSAGE_TEXT_READS) {
    queryClient.removeQueries({ queryKey, type: 'inactive' });
    void queryClient.resetQueries({ queryKey, type: 'active' });
  }
}

const samePlace = (now: PlaceView, named: PlaceView): boolean =>
  now.route === named.route && now.thread === named.thread;

export function useThreadActEnds(view: PlaceView, line: WriteLineEnds): ThreadActEnds {
  const navigate = useAppNavigate();
  const queryClient = useQueryClient();
  const toRouteList = useCallback(
    (at: PlaceView) => {
      navigate('conversations', { route: at.route });
    },
    [navigate],
  );
  const leave = useLeaveWhereStillOn<PlaceView>(view, toRouteList, samePlace);

  const deleted = (at: ThreadPlace): void => {
    leave(at);
    void queryClient.invalidateQueries({ queryKey: conversationThreadsPrefix(at.route) });
    dropMessageText(queryClient);
  };

  const erased = (at: ThreadPlace): void => {
    leave(at);
    // A person spans routes: every thread listing may have changed.
    void queryClient.invalidateQueries({ queryKey: conversationThreadListingsKey });
    dropMessageText(queryClient);
  };

  return {
    line: line.line,
    opened: line.started,
    deleted,
    erased,
    failed: ({ at, scope, about, error }) => {
      line.failed({ seat: { place: at, control: 'actions' }, scope, about, error });
    },
  };
}
