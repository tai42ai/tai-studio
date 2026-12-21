/**
 * The States page's write line: the refusal of a write whose dialog is gone. The page holds it,
 * so it outlives the tab, list or row that started the write; it stands on the view the person
 * is on when it lands, until they leave that view or open the next of these dialogs.
 */
import { type RouteSearch, useLandedOn, type WriteFailureProps } from '@tai42/studio-sdk';
import { useMemo } from 'react';

export type RefusedWrite = Required<WriteFailureProps>;

export interface WriteLineEnds {
  /** The next dialog opened: the last refusal is answered. */
  readonly opened: () => void;
  readonly failed: (refused: RefusedWrite) => void;
}

/** The ends the page hands the views it hosts, and the refusal standing on the view `search` names. */
export function useWriteLine({ state, template, subject, target }: RouteSearch<'states'>): {
  readonly ends: WriteLineEnds;
  readonly line: RefusedWrite | null;
} {
  const view = useMemo(
    () => ({ state, template, subject, target }),
    [state, template, subject, target],
  );
  const { on, land } = useLandedOn<typeof view, RefusedWrite>(view);
  const ends = useMemo<WriteLineEnds>(
    () => ({
      opened: () => {
        land(null);
      },
      failed: land,
    }),
    [land],
  );
  return { ends, line: on };
}
