/**
 * The writes asked at the header or at a row of the timeline: which are in flight, and the one
 * refusal on the screen, at the place its act was asked, until the next act begins. A row's are
 * known by its position, so they leave with the rows when the history is read again.
 */
import { useLatest } from '@tai42/studio-sdk';
import { useCallback, useMemo, useState } from 'react';

/** The header, or the timeline's row at a position. */
export type ActPlace = 'header' | number;

export interface ActRefusal {
  readonly place: ActPlace;
  readonly error: unknown;
}

export interface ActRuns {
  readonly running: readonly ActPlace[];
  readonly refusal: ActRefusal | null;
  /** An act begins: the refusal before it leaves. */
  readonly begin: () => void;
  readonly refuse: (refusal: ActRefusal) => void;
  /**
   * Run `write` as the act asked at `place`; its failure is that place's refusal, the header's
   * where the row has left.
   */
  readonly run: (place: ActPlace, write: () => Promise<unknown>) => Promise<void>;
}

/** A value and the reading of the history its place is a position of. */
interface Placed<Held> {
  readonly held: Held;
  readonly replays: number;
}

/** The header stands through a history read again, a row does not. */
const stands = ({ replays }: Placed<unknown>, place: ActPlace, replaysNow: number): boolean =>
  place === 'header' || replays === replaysNow;

/**
 * Its functions stay the same ones through every render, and `running` the same list until an act
 * begins or ends or the history is read again.
 *
 * @param replays - How many times the history was read again from its start.
 */
export function useActRuns(replays: number): ActRuns {
  const [running, setRunning] = useState<readonly Placed<ActPlace>[]>([]);
  const [refusal, setRefusal] = useState<Placed<ActRefusal> | null>(null);
  const replaysNow = useLatest(replays);

  const begin = useCallback(() => {
    setRefusal(null);
  }, []);
  const refuse = useCallback(
    (held: ActRefusal) => {
      setRefusal({ held, replays: replaysNow.current });
    },
    [replaysNow],
  );
  const run = useCallback(
    async (place: ActPlace, write: () => Promise<unknown>): Promise<void> => {
      begin();
      const started: Placed<ActPlace> = { held: place, replays: replaysNow.current };
      setRunning((writes) => [...writes, started]);
      try {
        await write();
      } catch (error) {
        refuse({ place: started.replays === replaysNow.current ? place : 'header', error });
      } finally {
        setRunning((writes) => writes.filter((other) => other !== started));
      }
    },
    [begin, refuse, replaysNow],
  );

  const places = useMemo(
    () => running.filter((write) => stands(write, write.held, replays)).map(({ held }) => held),
    [running, replays],
  );
  return {
    running: places,
    refusal: refusal !== null && stands(refusal, refusal.held.place, replays) ? refusal.held : null,
    begin,
    refuse,
    run,
  };
}
