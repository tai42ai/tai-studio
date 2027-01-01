import type { LiveRegion } from '@tai42/studio-sdk';
import { useEffect, useRef } from 'react';

/**
 * A notice announced as its condition appears — `undefined` is no notice — and
 * retracted, emptying the region, when it lifts.
 *
 * It is not a standing assertion — a later announcement from the pane supersedes it,
 * newest wins, and it is not re-asserted when that message clears; the state a reader
 * comes back to is the on-screen StaleRead notice, not the region. The retraction lands
 * only while the region is still saying those words; anything said since stands.
 */
export function useStandingNotice(live: LiveRegion, message: string | undefined): void {
  const { announce, retract } = live;
  const standing = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (message !== undefined) {
      standing.current = message;
      announce(message);
      return;
    }
    const spoken = standing.current;
    if (spoken === undefined) return;
    standing.current = undefined;
    retract(spoken);
  }, [message, announce, retract]);
}
