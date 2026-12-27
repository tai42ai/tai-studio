/**
 * `openTargetProps` — the ONE house pattern for a whole-row / whole-card "open"
 * affordance.
 *
 * A navigable list entry (a table `<TR>`, a card `<div role="listitem">`) has a
 * single natural destination: opening it. The industry-standard affordance is to
 * make the WHOLE entry the click target — not only the name link buried in its
 * first cell — while never HIJACKING the interactive elements nested inside it
 * (the name link itself, an actions kebab, a Run button, a field, an expandable preview).
 * This helper is that affordance, extracted once so every surface spreads the
 * same object rather than hand-rolling — and subtly diverging on — the yield
 * rules.
 *
 * The contract, spread onto the entry element:
 *  - `cursor: pointer`, so the whole entry reads as activatable.
 *  - a click handler that opens the entry, EXCEPT when the click
 *      • landed on (or inside) a nested interactive element — a `button`, an
 *        `a`, a field or its `label`, an inline menu or dialog — which owns its
 *        own activation, or
 *      • landed outside the entry's own DOM, in a window, menu or list the entry
 *        draws through a portal: React passes that click up to the entry, or
 *      • is the tail of a press-drag that SELECTED text (a non-collapsed
 *        selection), which is a read gesture, not an open intent.
 *
 * The whole-entry click is a pointer convenience alone: the entry holds a real nested
 * interactive element (the name `AppLink`), which the helper yields to and which is
 * the one keyboard/AT target.
 *
 * Dependency-free: it reads only the DOM `event.target`, `window.getSelection()`,
 * and returns plain React attributes — nothing to bundle, nothing to mock.
 */
import type { MouseEvent } from 'react';

/** The nested interactive elements a whole-target open always yields to: a click
 *  that originates on one of these (or a descendant, e.g. an icon `<svg>`
 *  inside a button) is that element's own activation, never an open of the entry. */
const NESTED_INTERACTIVE = [
  'button, a, [role="menu"], [role="menuitem"]',
  'input, select, textarea, label, [contenteditable]',
  'dialog, [role="dialog"], [role="alertdialog"]',
].join(', ');

export interface OpenTargetOptions {
  /** Open the entry. `undefined` disables the affordance entirely — the helper
   *  returns empty props so the element stays inert (no cursor, no handlers),
   *  which lets a caller wire the whole thing behind an optional prop. */
  readonly onOpen: (() => void) | undefined;
  /** Extra selector(s) that also count as "nested interactive" for THIS surface,
   *  merged with the built-in set. Use it for a marked non-`button`/`a` subtree
   *  that owns its own clicks (e.g. an expandable preview keyed by a data
   *  attribute). Standard CSS selector syntax, comma-separated. */
  readonly ignoreWithin?: string;
}

/** The React attributes {@link openTargetProps} yields — spread onto the entry
 *  element (`<TR>`, card `<div>`). Every field is optional so the disabled case
 *  is the empty object. */
export interface OpenTargetProps {
  readonly onClick?: (event: MouseEvent<HTMLElement>) => void;
  readonly style?: { readonly cursor: 'pointer' };
}

/** True when the click originated on, or inside, an element the entry must yield to — a
 *  built-in nested-interactive element or a caller `ignoreWithin` match — or in what the
 *  entry draws through a portal. */
function belongsToNested(
  { target, currentTarget }: MouseEvent<HTMLElement>,
  selector: string,
): boolean {
  if (!(target instanceof Element)) return false;
  return !currentTarget.contains(target) || target.closest(selector) !== null;
}

/**
 * Build the whole-target open props for one entry. See the module doc for the
 * contract; pass `onOpen: undefined` to get an inert entry (empty props).
 */
export function openTargetProps({ onOpen, ignoreWithin }: OpenTargetOptions): OpenTargetProps {
  if (onOpen === undefined) return {};

  const selector =
    ignoreWithin === undefined ? NESTED_INTERACTIVE : `${NESTED_INTERACTIVE}, ${ignoreWithin}`;

  return {
    onClick: (event) => {
      // A press-drag that selects the entry's text also fires a click; that is a
      // read gesture, not an open intent, so an active (non-collapsed) selection
      // suppresses the open.
      if (window.getSelection()?.isCollapsed === false) return;
      if (belongsToNested(event, selector)) return;
      onOpen();
    },
    style: { cursor: 'pointer' },
  };
}
