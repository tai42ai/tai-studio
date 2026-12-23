/**
 * The acts this screen sent whose outcome has not arrived. An act is pending from its send, before
 * the answer: its outcome travels on the stream and can land first. It ends at the first outcome
 * of its kind the timeline receives, or at the write's own failure. The host keys its user by the
 * session.
 */
import { useState } from 'react';

import type { StreamedAct, Timeline } from '../fold';

export type SentAct =
  | { readonly act: 'close' }
  | { readonly act: 'move'; readonly version: number }
  | { readonly act: 'rewind'; readonly turn: number };

type SentOf<Act extends StreamedAct> = Extract<SentAct, { act: Act }>;

/** Each pending act as it was sent; an act that is not pending is absent. */
export type PendingActs = { readonly [Act in StreamedAct]?: SentOf<Act> };

interface Send {
  readonly sent: SentAct;
  readonly outcomesBefore: number;
}

export interface PendingActsControl {
  readonly pending: PendingActs;
  /** Run `write` as the send of `sent`: what it answers, or its own failure, comes through. */
  readonly send: <Answer>(sent: SentAct, write: () => Promise<Answer>) => Promise<Answer>;
}

export function usePendingActs({ outcomes }: Pick<Timeline, 'outcomes'>): PendingActsControl {
  const [sends, setSends] = useState<readonly Send[]>([]);

  const pending = Object.fromEntries(
    sends
      .filter(({ sent, outcomesBefore }) => outcomes[sent.act] === outcomesBefore)
      .map(({ sent }) => [sent.act, sent]),
  ) as PendingActs;

  const send = async <Answer>(sent: SentAct, write: () => Promise<Answer>): Promise<Answer> => {
    const started: Send = { sent, outcomesBefore: outcomes[sent.act] };
    setSends((held) => [...held.filter((other) => other.sent.act !== sent.act), started]);
    try {
      return await write();
    } catch (error) {
      // Only this send: a later one of the same act may be under way.
      setSends((held) => held.filter((other) => other !== started));
      throw error;
    }
  };

  return { pending, send };
}
