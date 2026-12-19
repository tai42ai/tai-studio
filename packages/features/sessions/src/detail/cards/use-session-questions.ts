/**
 * The questions a session waits on, each joined to the frame its card is drawn from: the session's
 * log says which are pending, the caller's interactions inbox holds their frames.
 */
import type { ApiClient, Interaction } from '@tai42/api-client';
import {
  readAgain,
  type RefreshableRead,
  type StreamInteraction,
  useApi,
  useInteractionsStream,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { sessionQuestionsKey } from '../../keys';
import type { Timeline } from '../fold';
import { standingQuestions } from './standing-questions';

/** The most questions the server puts on one page. */
const PAGE_SIZE = 200;

const NO_FRAMES: readonly Interaction[] = [];

/** Every page of the caller's pending questions, read in turn. */
async function readEveryPage(api: ApiClient, signal: AbortSignal): Promise<readonly Interaction[]> {
  const frames: Interaction[] = [];
  let cursor: string | undefined;
  do {
    const page = await api.listInteractions(cursor, PAGE_SIZE, signal);
    frames.push(...page.items);
    cursor = page.next_cursor ?? undefined;
  } while (cursor !== undefined);
  return frames;
}

export interface SessionQuestions {
  /**
   * The frame of each question with a card, the newest last. A card stands until the log ends its
   * question or the inbox drops its frame, through a history read again from its start too.
   */
  readonly cards: readonly StreamInteraction[];
  /** Every `ask_id` whose frame is held: a pending question outside it still waits for its card. */
  readonly framed: ReadonlySet<string>;
  /** The questions the first read that landed held; absent until one has. */
  readonly firstRead: ReadonlySet<string> | undefined;
  /** The inbox's paged read. */
  readonly read: RefreshableRead & { readonly isLoadingError: boolean };
  /** Why the deployment serves no live questions; `null` where it does. */
  readonly notLive: Error | null;
  /** A frame of the open stream that could not be read; `null` for none. */
  readonly frameError: Error | null;
}

/** The caller is keyed by the session: the cards that stand and the first read are its own. */
export function useSessionQuestions(sessionId: string, timeline: Timeline): SessionQuestions {
  const api = useApi();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => sessionQuestionsKey(sessionId), [sessionId]);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => readEveryPage(api, signal),
    // The read of an earlier visit is never this visit's first read.
    gcTime: 0,
  });

  const [firstRead, setFirstRead] = useState<ReadonlySet<string>>();
  if (firstRead === undefined && query.data !== undefined) {
    setFirstRead(new Set(query.data.map((frame) => frame.interaction_id)));
  }

  // A failure is the query's own state, which the screen says.
  const onResync = useCallback(
    () =>
      readAgain(queryClient, queryKey, { throwOnError: true }).then(
        () => true,
        () => false,
      ),
    [queryClient, queryKey],
  );
  const seed = query.data ?? NO_FRAMES;
  const stream = useInteractionsStream({ seed, total: seed.length, onResync });

  const { interactions } = stream;
  const frames = useMemo(
    () => new Map(interactions.map((frame) => [frame.interaction_id, frame])),
    [interactions],
  );
  const framed = useMemo(() => new Set(frames.keys()), [frames]);
  const [previous, setPrevious] = useState<readonly string[]>([]);
  const standing = useMemo(
    () => standingQuestions(previous, timeline, framed),
    [previous, timeline, framed],
  );
  if (standing !== previous) setPrevious(standing);
  const cards = useMemo(
    () =>
      standing.flatMap((id) => {
        const frame = frames.get(id);
        return frame === undefined ? [] : [frame];
      }),
    [standing, frames],
  );

  return {
    cards,
    framed,
    firstRead,
    read: query,
    notLive: stream.disabled ? stream.error : null,
    // A lost connection's error is the reconnect's, which the screen does not say here.
    frameError: stream.connected ? stream.error : null,
  };
}
