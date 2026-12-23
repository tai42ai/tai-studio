/**
 * The ends of a thread's destructive acts, held by the Conversations page so they outlive
 * the thread's pane: an act can end after the person opened another thread, another route
 * or "All routes". A done act refreshes what it changed and leaves the thread for its route's
 * list only where the person is still on it; a failure after its confirm closed is the page's
 * write line, under the thread's actions while the person is on that thread.
 */
import { useAppNavigate, useLeaveWhereStillOn } from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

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
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'threads', at.route] });
    void queryClient.invalidateQueries({
      queryKey: ['conversations', 'transcript', at.route, at.thread],
    });
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'failed-messages'] });
  };

  const erased = (at: ThreadPlace): void => {
    leave(at);
    // A person spans routes: every thread listing and transcript may have changed.
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'threads'] });
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'transcript'] });
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'failed-messages'] });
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
