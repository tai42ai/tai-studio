/**
 * What an ending leaves on a page stands on the view it landed on — the view the person was
 * on when it landed, or the one the ending moved them to — and leaves with that view.
 */
import { useCallback, useState } from 'react';

import { useLatest } from './useLatest';

interface Landing<V, S> {
  readonly at: V;
  readonly state: S;
}

/** The last landing, and the view shown since it was last judged. */
interface Stored<V, S> {
  readonly shown: V;
  readonly landing: Landing<V, S> | null;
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
  const [{ shown, landing }, setStored] = useState<Stored<V, S>>({ shown: view, landing: null });
  if (!Object.is(shown, view)) {
    setStored({
      shown: view,
      landing: landing !== null && same(landing.at, view) ? landing : null,
    });
  }
  const here = useLatest(view);
  const landOn = useCallback((at: V, state: S): void => {
    setStored((stored) => ({ ...stored, landing: { at, state } }));
  }, []);
  const land = useCallback(
    (state: S | null): void => {
      const at = here.current;
      setStored((stored) => ({ ...stored, landing: state === null ? null : { at, state } }));
    },
    [here],
  );
  const isOn = useCallback((at: V): boolean => same(here.current, at), [here, same]);
  return {
    on: landing !== null && same(landing.at, view) ? landing.state : null,
    land,
    landOn,
    isOn,
  };
}
