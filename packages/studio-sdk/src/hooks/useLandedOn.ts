/**
 * What an ending leaves on a page stands on the view it landed on — the view the person was
 * on when it landed, or the one the ending moved them to — and leaves with that view.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

interface Landing<V, S> {
  readonly at: V;
  readonly state: S;
}

/**
 * The last landing on the page, shown while `view` is the view it landed on; leaving that view
 * drops it, never to come back. Pass a `view` whose identity changes only when the view does.
 * `same` compares a composite view; `Object.is` by default.
 */
export function useLandedOn<V, S>(
  view: V,
  same: (a: V, b: V) => boolean = Object.is,
): {
  /** What stands on `view`: the last landing, while `view` is the view it landed on. */
  readonly on: S | null;
  /** Land `state` on the view the person is on now; `null` ends what stands. */
  readonly land: (state: S | null) => void;
  /** Land `state` on `at`, the view the ending moves the person to. */
  readonly landOn: (at: V, state: S) => void;
  /** Whether the person is on `at` now. */
  readonly isOn: (at: V) => boolean;
} {
  const [stored, setStored] = useState<Landing<V, S> | null>(null);
  const here = useRef(view);
  useEffect(() => {
    here.current = view;
    setStored((landing) => (landing !== null && !same(landing.at, view) ? null : landing));
  }, [view, same]);
  const land = useCallback((state: S | null): void => {
    setStored(state === null ? null : { at: here.current, state });
  }, []);
  const landOn = useCallback((at: V, state: S): void => {
    setStored({ at, state });
  }, []);
  const isOn = useCallback((at: V): boolean => same(here.current, at), [same]);
  return {
    on: stored !== null && same(stored.at, view) ? stored.state : null,
    land,
    landOn,
    isOn,
  };
}
