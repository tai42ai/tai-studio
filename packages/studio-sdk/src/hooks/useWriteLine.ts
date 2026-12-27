/**
 * A page's line of the writes its dialogs and forms start: a refusal that lands once what sent
 * the write is gone, or the notes a write's answer carries, stands on the view the person is on
 * then, and the next act's start ends it.
 */
import { useMemo } from 'react';

import type { WriteFailureProps } from '../components/write-failure';
import type { WriteNotesProps } from '../components/write-notes';
import { useLandedOn } from './useLandedOn';

/** A page's ends of a write it hosts: a dialog's opening or a write's start, a refusal, and the notes. */
export interface WriteLineEnds {
  readonly opened: () => void;
  readonly failed: (line: Required<WriteFailureProps>) => void;
  readonly noted: (notes: WriteNotesProps) => void;
}

/** What stands on the line: one of the two, the last to land. */
interface Standing {
  readonly line: Required<WriteFailureProps> | null;
  readonly notes: WriteNotesProps | null;
}

/**
 * The ends a page hands its write dialogs, and the refusal or the notes standing on `view`, if any:
 * never both. A page whose writes note nothing reads the refusal alone. `view` changes identity
 * only when the view does.
 */
export function useWriteLine(view: unknown): {
  readonly ends: WriteLineEnds;
  readonly line: Required<WriteFailureProps> | null;
  readonly notes: WriteNotesProps | null;
} {
  const { on, land } = useLandedOn<unknown, Standing>(view);
  const ends = useMemo<WriteLineEnds>(
    () => ({
      opened: () => {
        land(null);
      },
      failed: (line) => {
        land({ line, notes: null });
      },
      noted: (notes) => {
        land({ line: null, notes });
      },
    }),
    [land],
  );
  return { ends, line: on?.line ?? null, notes: on?.notes ?? null };
}
