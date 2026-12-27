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

interface QuestionList {
  readonly frames: readonly Interaction[];
  /** When the read of the list began. */
  readonly readAt: number;
}

/** Every page of the caller's pending questions, read in turn. */
async function readEveryPage(api: ApiClient, signal: AbortSignal): Promise<QuestionList> {
  const readAt = Date.now();
  const frames: Interaction[] = [];
  let cursor: string | undefined;
  do {
    const page = await api.listInteractions(cursor, PAGE_SIZE, signal);
    frames.push(...page.items);
    cursor = page.next_cursor ?? undefined;
  } while (cursor !== undefined);
  return { frames, readAt };
}

export interface SessionQuestions {
  /**
   * The frame of each question with a card, the newest last. A card stands until the log ends its
   * question or the inbox drops its frame, through a history read again from its start too.
   */
  readonly cards: readonly StreamInteraction[];
  /** Every `ask_id` whose frame is held: a pending question outside it still waits for its card. */
  readonly framed: ReadonlySet<string>;
  /** The inbox's paged read. */
  readonly read: RefreshableRead & { readonly isLoadingError: boolean };
  /** Why the deployment serves no live questions; `null` where it does. */
  readonly notLive: Error | null;
  /** A frame of the open stream that could not be read; `null` for none. */
  readonly frameError: Error | null;
}

/** The caller is keyed by the session: the cards that stand are its own. */
export function useSessionQuestions(sessionId: string, timeline: Timeline): SessionQuestions {
  const api = useApi();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => sessionQuestionsKey(sessionId), [sessionId]);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => readEveryPage(api, signal),
    // An earlier visit's read is not shown: its questions may have ended since.
    gcTime: 0,
  });

  // A failure is the query's own state, which the screen says.
  const onResync = useCallback(() => readAgain(queryClient, queryKey), [queryClient, queryKey]);
  const seed = query.data?.frames ?? NO_FRAMES;
  const stream = useInteractionsStream({
    seed,
    total: seed.length,
    readAt: query.data?.readAt,
    onResync,
  });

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
    read: query,
    notLive: stream.disabled ? stream.error : null,
    // A lost connection's error is the reconnect's, which the screen does not say here.
    frameError: stream.connected ? stream.error : null,
  };
}
