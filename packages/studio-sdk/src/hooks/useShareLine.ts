/**
 * A page's line of the shares it hosts: a refusal that ends after its share dialog is gone
 * stands on the view the person is on when it lands, and the next share's opening ends it.
 */
import { useMemo } from 'react';

import type { ShareEnds } from '../components/record-share-dialog';
import type { WriteFailureProps } from '../components/write-failure';
import { useLandedOn } from './useLandedOn';

/**
 * The ends a page hands its share dialogs, and the refusal standing on `view`, if any. `view`
 * changes identity only when the view does.
 */
export function useShareLine(view: unknown): {
  readonly ends: ShareEnds;
  readonly line: WriteFailureProps | null;
} {
  const { on, land } = useLandedOn<unknown, WriteFailureProps>(view);
  const ends = useMemo<ShareEnds>(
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
