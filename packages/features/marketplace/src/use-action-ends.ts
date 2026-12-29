/**
 * How the plugin actions a page starts end: the receipt of one that landed and the line of one
 * refused once its dialog was gone. Each stands on the view the person is on when it lands, and
 * the next action's opening ends both.
 */
import {
  useLandedOn,
  useWriteLine,
  type WriteFailureProps,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMemo } from 'react';

import type { ActionResult } from './plugin-detail-data';

export interface ActionEnds {
  readonly lineEnds: WriteLineEnds;
  readonly refusalLine: Required<WriteFailureProps> | null;
  readonly landed: (result: ActionResult) => void;
  readonly result: ActionResult | null;
}

/** `view` is the plugin whose page is open, `null` on the list. */
export function useActionEnds(view: string | null): ActionEnds {
  const { ends, line } = useWriteLine(view);
  const { on: result, land } = useLandedOn<string | null, ActionResult>(view);
  const lineEnds = useMemo<WriteLineEnds>(
    () => ({
      ...ends,
      opened: () => {
        ends.opened();
        land(null);
      },
    }),
    [ends, land],
  );
  return { lineEnds, refusalLine: line, landed: land, result };
}
