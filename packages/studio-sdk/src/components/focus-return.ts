/**
 * Focus return: for a modal that renders no Radix `Trigger`, and for a block that
 * leaves the document while focus is inside it, or inside the list or dialog it opened.
 *
 * Radix composes its own close handler AFTER the consumer's — `composeEventHandlers`
 * runs the consumer's `onCloseAutoFocus` first and skips Radix's only when that
 * handler called `preventDefault`. Radix's handler is
 * `event.preventDefault(); triggerRef.current?.focus()`: it returns focus to the
 * Trigger and cancels the focus scope's restore in the same breath. A modal
 * driven purely by `open`/`onOpenChange` — every confirm mounted for the
 * duration of one action — has no Trigger for that ref to point at, so if that
 * handler is allowed to run the cancel lands, the focus does not, and the reader
 * is left on `<body>` with their place in the page gone (WCAG 2.4.3).
 *
 * So with no Trigger this stands in for one and never yields the decision back:
 * it prevents default unconditionally and then lands the focus itself, on the
 * first of these that will take it:
 *
 *   1. the element focus left on the way in, when it can still hold focus;
 *   2. the nearest of that element's ancestors still in the document, borrowing
 *      it a `tabindex="-1"` if it has none — unless the page itself has placed
 *      the focus, as when the confirmed action moved it to another screen.
 *
 * The second case is the common one, not the exotic one: the action a confirm
 * confirms is usually what removes, disables or hides the control that opened
 * it. The list or table the vanished row sat in is still on screen and is where
 * the reader was, so that is where they are put back.
 *
 * Those ancestors are recorded on the way IN because they cannot be recovered on
 * the way out: detaching a node clears its own `parentElement`, so walking up
 * from a removed row's button dead-ends inside the removed subtree instead of
 * reaching the list that is still there. While the opener is still attached its
 * live chain is used instead, so an opener that moved is followed rather than
 * remembered wrongly.
 *
 * A borrowed `tabindex` is handed back on the `blur` that takes the focus off the
 * element, so the DOM keeps the attribute only while that element actually holds
 * focus — a switch of window blurs it and leaves it the active one — and an element
 * that is itself removed first takes the listener with it. Removing it any
 * earlier would strip the attribute out from under the focus it exists to hold.
 *
 * A modal opened while nothing held focus — `<body>` or the document element
 * active, as when a page opens it from code — has no opener and no place in the
 * page to return to. Nothing is recorded, and on close the handler only cancels
 * Radix's default: focus stays wherever the close left it, including wherever
 * the page itself moved it.
 *
 * When a Trigger IS rendered both handlers stand down and prevent nothing, so
 * Radix's own restore runs untouched — there is never a second mechanism
 * competing with the primitive.
 */
import { type RefObject, useLayoutEffect, useRef } from 'react';

export interface ModalFocusReturnHandlers {
  /** Runs before Radix moves focus into the panel, while the opener still holds it. */
  readonly onOpenAutoFocus: (event: Event) => void;
  /** Runs as the panel unmounts, before the focus scope would restore. */
  readonly onCloseAutoFocus: (event: Event) => void;
}

/**
 * `element`'s ancestors, nearest first, stopping short of `<body>` — landing on
 * `<body>` is the failure this module exists to prevent, and it is already where
 * focus falls when nothing else will take it.
 */
function ancestorChain(element: HTMLElement): HTMLElement[] {
  const chain: HTMLElement[] = [];
  const { body } = element.ownerDocument;
  for (
    let node = element.parentElement;
    node !== null && node !== body;
    node = node.parentElement
  ) {
    chain.push(node);
  }
  return chain;
}

/**
 * Focuses a container that was never meant to be focusable, lending it a
 * `tabindex="-1"` if it has none and taking that back when it loses focus.
 *
 * @returns whether the focus actually landed.
 */
export function focusAsFallback(element: HTMLElement, options?: FocusOptions): boolean {
  const borrowed = !element.hasAttribute('tabindex');
  if (borrowed) element.setAttribute('tabindex', '-1');
  element.focus(options);
  if (element.ownerDocument.activeElement !== element) {
    if (borrowed) element.removeAttribute('tabindex');
    return false;
  }
  if (borrowed) {
    const onBlur = (): void => {
      if (element.ownerDocument.activeElement === element) return;
      element.removeEventListener('blur', onBlur);
      element.removeAttribute('tabindex');
    };
    element.addEventListener('blur', onBlur);
  }
  return true;
}

/**
 * Puts the focus back on the first element of `chain` still in the document that will
 * take it, unless the page has placed the focus: `<body>` is where it sits when nothing
 * holds it.
 */
function returnFocusToChain(
  { activeElement, body }: Document,
  chain: readonly HTMLElement[],
): void {
  if (activeElement !== null && activeElement !== body) return;
  for (const element of chain) {
    if (element.isConnected && focusAsFallback(element, { preventScroll: true })) return;
  }
}

/**
 * Whether `active` is inside `root` or inside an element `root` names in its
 * `aria-controls`, as a trigger names its open list, which a portal draws outside it.
 */
function holdsFocus(root: HTMLElement, active: HTMLElement): boolean {
  if (root.contains(active)) return true;
  const controlled = root.getAttribute('aria-controls')?.split(/\s+/) ?? [];
  return controlled.some((id) => root.ownerDocument.getElementById(id)?.contains(active) === true);
}

/**
 * When `root` leaves the document with focus inside it or inside what its
 * `aria-controls` names, the reader is put back at its nearest ancestor still in the
 * document, unless the page itself placed the focus. The landing does not scroll the
 * page, and a place the page takes only when nothing holds the focus comes after it.
 *
 * The cleanup runs before React detaches `root` and what is drawn after it, so what
 * `root` controls is drawn after `root`, a portal too: one drawn before it is already
 * gone, and the focus with it. Which ancestors leave is known only once the commit is
 * done: the landing waits for the microtask after it.
 */
export function useFocusReturnOnLeave(root: RefObject<HTMLElement | null>): void {
  useLayoutEffect(
    () => () => {
      const element = root.current;
      if (element === null) return;
      const active = element.ownerDocument.activeElement;
      if (!(active instanceof HTMLElement) || !holdsFocus(element, active)) return;
      const chain = ancestorChain(element);
      queueMicrotask(() => {
        returnFocusToChain(element.ownerDocument, chain);
      });
    },
    [root],
  );
}

/**
 * The `onOpenAutoFocus` / `onCloseAutoFocus` pair to spread onto a Radix
 * `Dialog.Content`.
 *
 * @param hasTrigger - whether a Radix `Trigger` is rendered. When it is, both
 *   handlers stand down and Radix's own focus return applies.
 */
export function useModalFocusReturn(hasTrigger: boolean): ModalFocusReturnHandlers {
  const openerRef = useRef<HTMLElement | null>(null);
  const openedUnderRef = useRef<HTMLElement[]>([]);

  return {
    onOpenAutoFocus: (): void => {
      // Recording is only ever read by the close handler, which stands down with
      // a Trigger present. Standing down here too keeps the pair symmetric and
      // stops the hook holding the opener and its whole ancestor chain alive for
      // a modal that will never consult them.
      if (hasTrigger) return;
      // The focus scope dispatches this BEFORE it focuses the panel, so the
      // active element is still whatever the reader activated to open the modal,
      // and its ancestors are still attached to record. `<body>` and the
      // document element are where focus sits when nothing holds it, so they
      // are no opener.
      const active = document.activeElement;
      const opener =
        active instanceof HTMLElement &&
        active !== document.body &&
        active !== document.documentElement
          ? active
          : null;
      openerRef.current = opener;
      openedUnderRef.current = opener === null ? [] : ancestorChain(opener);
    },
    onCloseAutoFocus: (event: Event): void => {
      if (hasTrigger) return;
      const opener = openerRef.current;
      const openedUnder = openedUnderRef.current;
      openerRef.current = null;
      openedUnderRef.current = [];

      event.preventDefault();
      if (opener === null) return;

      opener.focus();
      if (opener.ownerDocument.activeElement === opener) return;

      // The opener would not take focus — it was removed, disabled or hidden by
      // the action this modal confirmed.
      returnFocusToChain(
        opener.ownerDocument,
        opener.isConnected ? ancestorChain(opener) : openedUnder,
      );
    },
  };
}
