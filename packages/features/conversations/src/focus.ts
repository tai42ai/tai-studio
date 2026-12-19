/**
 * FOCUS MANAGEMENT (WCAG 2.4.3) for the monitor's controls that remove themselves when used.
 */
import { type RefObject, useCallback, useMemo, useRef } from 'react';

/** The two ends of a self-removing control's focus handoff. */
export interface FocusHandoff {
  /** Call from the control's own handler, before its result lands. */
  readonly hold: () => void;
  /** Call once that result is on screen: focus is placed, or deliberately left. */
  readonly settle: () => void;
}

/**
 * Focus for a control that DOES NOT SURVIVE being used — the two paging buttons
 * (gone once their last page is in) and the two that resume a paused read (gone
 * with the notice that carried them).
 *
 * Every one of them takes focus to activate it and then removes it: a `disabled`
 * button is blurred by the browser the instant it is disabled, and an unmounted
 * one takes its focus with it. Either way the reader is left on `<body>` with
 * hundreds of new rows and a moved scroll position — the 2.4.3 drop this module
 * exists to prevent.
 *
 * `settle` puts focus back on the control when it is still there, and on
 * `fallback` — the pane's own heading — when it is not, so the reader lands at the
 * top of the pane whose content just changed. A reader who moved focus somewhere
 * else while the read was in flight keeps it: only focus sitting on `<body>`, which
 * the removal is what put there, is taken back.
 *
 * @param control the control itself, or a ref that is empty once it is gone.
 * @param fallback where focus goes when the control did not survive.
 */
export function useFocusHandoff(
  control: RefObject<HTMLElement | null>,
  fallback: RefObject<HTMLElement | null>,
): FocusHandoff {
  const armed = useRef(false);

  const hold = useCallback(() => {
    armed.current = true;
  }, []);

  const settle = useCallback(() => {
    if (!armed.current) return;
    armed.current = false;
    const active = document.activeElement;
    // Anywhere but `<body>` is a place the reader chose; it is not ours to move.
    if (active !== null && active !== document.body) return;
    (control.current ?? fallback.current)?.focus();
  }, [control, fallback]);

  // Stable, so an effect may depend on the handoff without re-running per render.
  return useMemo(() => ({ hold, settle }), [hold, settle]);
}
