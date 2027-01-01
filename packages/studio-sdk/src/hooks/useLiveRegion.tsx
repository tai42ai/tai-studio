import { type ReactNode, useCallback, useState } from 'react';

/** What a screen says through its live region, and the region itself. */
export interface LiveRegion {
  /** Say `message`, also where it is what the region already says. */
  readonly announce: (message: string) => void;
  /** Blank the region if `message` is still what it says; anything newer stands. */
  readonly retract: (message: string) => void;
  /** Render once, unconditionally, never behind a condition. */
  readonly region: ReactNode;
}

/**
 * A screen's one polite live region.
 *
 * A region reports what changes INSIDE it. An element that mounts with its text already in
 * place changes nothing within itself, so the region has to stand on the screen before the
 * words do: it mounts empty and stays, and each message is a new element within it, so the
 * same words said twice are two changes.
 */
export function useLiveRegion(testId: string): LiveRegion {
  const [said, setSaid] = useState({ count: 0, message: '' });

  const announce = useCallback((message: string) => {
    setSaid(({ count }) => ({ count: count + 1, message }));
  }, []);

  const retract = useCallback((message: string) => {
    setSaid((current) => (current.message === message ? { ...current, message: '' } : current));
  }, []);

  const region = (
    <span aria-live="polite" className="tai-visually-hidden" data-testid={testId}>
      {said.message === '' ? null : <span key={said.count}>{said.message}</span>}
    </span>
  );

  return { announce, retract, region };
}
