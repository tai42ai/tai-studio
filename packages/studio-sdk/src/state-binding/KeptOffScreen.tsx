/**
 * A part of the editor that leaves the screen for a while and comes back as the person left it:
 * the state of its fields stays, an unfinished one's too, which the binding does not hold. Off
 * the screen it stands as last shown, so nothing it is given meanwhile reaches a field, and it
 * is not made before it is first shown, so a field opens over what is known by then.
 */
import { type CSSProperties, type ReactNode, useState } from 'react';

/** The part's own children lay out as its parent's. */
const shownStyle: CSSProperties = { display: 'contents' };

export function KeptOffScreen({
  shown,
  children,
}: {
  readonly shown: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const [lastShown, setLastShown] = useState<ReactNode>(shown ? children : null);
  if (shown && !Object.is(lastShown, children)) setLastShown(children);
  return (
    <div hidden={!shown} style={shown ? shownStyle : undefined}>
      {lastShown}
    </div>
  );
}
