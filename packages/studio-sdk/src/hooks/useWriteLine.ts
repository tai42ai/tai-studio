/**
 * A page's line of the writes its dialogs start: a refusal that ends after its dialog is gone
 * stands on the view the person is on when it lands, and the next dialog's opening ends it.
 */
import { useMemo } from 'react';

import type { WriteFailureProps } from '../components/write-failure';
import { useLandedOn } from './useLandedOn';

/** A page's ends of a write dialog it hosts: its opening, and a refusal's line for its seat. */
export interface WriteLineEnds {
  readonly opened: () => void;
  readonly failed: (line: Required<WriteFailureProps>) => void;
}

/**
 * The ends a page hands its write dialogs, and the refusal standing on `view`, if any. `view`
 * changes identity only when the view does.
 */
export function useWriteLine(view: unknown): {
  readonly ends: WriteLineEnds;
  readonly line: Required<WriteFailureProps> | null;
} {
  const { on, land } = useLandedOn<unknown, Required<WriteFailureProps>>(view);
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
