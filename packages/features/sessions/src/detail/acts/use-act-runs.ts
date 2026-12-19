/**
 * The writes asked at the header or at a row of the timeline: which are in flight, and the one
 * refusal on the screen, at the place its act was asked, until the next act begins.
 */
import { useCallback, useState } from 'react';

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
  /** Run `write` as the act asked at `place`; its failure is that place's refusal. */
  readonly run: (place: ActPlace, write: () => Promise<unknown>) => Promise<void>;
}

/** Its functions stay the same ones through every render. */
export function useActRuns(): ActRuns {
  const [running, setRunning] = useState<readonly ActPlace[]>([]);
  const [refusal, setRefusal] = useState<ActRefusal | null>(null);

  const begin = useCallback(() => {
    setRefusal(null);
  }, []);
  const run = useCallback(
    async (place: ActPlace, write: () => Promise<unknown>): Promise<void> => {
      begin();
      setRunning((held) => [...held, place]);
      try {
        await write();
      } catch (error) {
        setRefusal({ place, error });
      } finally {
        setRunning((held) => held.filter((other) => other !== place));
      }
    },
    [begin],
  );

  return { running, refusal, begin, refuse: setRefusal, run };
}
