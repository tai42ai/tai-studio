/**
 * `Field` — the label + description + error wrapper every form control sits in.
 * It owns one generated id and publishes it (plus the description/error ids and
 * the invalid flag) through a context; a nested control reads them via
 * `useFieldControl` and spreads them, so the label's `htmlFor`, the control's
 * `aria-describedby`, and its `aria-invalid` stay wired without the caller
 * threading ids by hand. An error's arrival, departure or change is drawn only
 * while no press of the main button waits for its click, so a button being pressed
 * is not moved from under it.
 */
import type { CSSProperties, ReactNode } from 'react';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useReducer,
  useState,
} from 'react';

import { XCircleIcon } from './icons';

interface FieldContextValue {
  readonly controlId: string | undefined;
  /** The label element's id, published only while `controlId` is (a non-group Field). */
  readonly labelId: string | undefined;
  readonly describedBy: string | undefined;
  readonly invalid: boolean;
  /** Tells the Field what its control finds wrong with itself; `undefined` for nothing. */
  readonly tell: (fault: string | undefined) => void;
}

const FieldContext = createContext<FieldContextValue | null>(null);

/** The a11y wiring a form control spreads onto its element. */
export interface FieldControlProps {
  readonly id: string | undefined;
  readonly 'aria-describedby': string | undefined;
  readonly 'aria-invalid': true | undefined;
}

/** Read the enclosing Field's wiring; every member is `undefined` outside a Field. */
export function useFieldControl(): FieldControlProps {
  const ctx = useContext(FieldContext);
  if (ctx === null) {
    return { id: undefined, 'aria-describedby': undefined, 'aria-invalid': undefined };
  }
  return {
    id: ctx.controlId,
    'aria-describedby': ctx.describedBy,
    'aria-invalid': ctx.invalid ? true : undefined,
  };
}

/**
 * The id of the enclosing Field's label while it names one control, else `undefined`.
 * A control whose popup holds a second labelled surface (a listbox, a dialog) points
 * that surface's `aria-labelledby` at it, so the popup carries the field's name.
 */
export function useFieldLabelId(): string | undefined {
  return useContext(FieldContext)?.labelId;
}

/** Has the enclosing Field say what a control finds wrong with itself, before the Field's own error. */
export function useOwnFault(fault: string | undefined): void {
  const tell = useContext(FieldContext)?.tell;
  useLayoutEffect(() => {
    if (fault === undefined || tell === undefined) return undefined;
    tell(fault);
    return () => {
      tell(undefined);
    };
  }, [fault, tell]);
}

/**
 * A click may still come from a press of the main button, known while a Field is mounted. The
 * press ends at its release, at its cancel, or as the browser's own menu opens, which takes the
 * release. A touch's `pointerup` comes before the blur its tap causes, so a tap holds nothing.
 */
let clickPending = false;
/** What runs, once, as the press ends. */
const onEnd = new Set<() => void>();
let mountedFields = 0;

function notePress(event: PointerEvent): void {
  if (event.button === 0) clickPending = true;
}

function noteEnd(): void {
  clickPending = false;
  const waiting = [...onEnd];
  onEnd.clear();
  for (const run of waiting) run();
}

/** Follows the window's presses from the first mounted Field to the last. */
function trackPresses(): () => void {
  mountedFields += 1;
  if (mountedFields === 1) {
    globalThis.addEventListener('pointerdown', notePress, true);
    globalThis.addEventListener('pointerup', noteEnd, true);
    globalThis.addEventListener('pointercancel', noteEnd, true);
    globalThis.addEventListener('contextmenu', noteEnd, true);
  }
  return () => {
    mountedFields -= 1;
    if (mountedFields > 0) return;
    globalThis.removeEventListener('pointerdown', notePress, true);
    globalThis.removeEventListener('pointerup', noteEnd, true);
    globalThis.removeEventListener('pointercancel', noteEnd, true);
    globalThis.removeEventListener('contextmenu', noteEnd, true);
    clickPending = false;
    onEnd.clear();
  };
}

function onPressEnded(run: () => void): () => void {
  onEnd.add(run);
  return () => {
    onEnd.delete(run);
  };
}

/** The error last drawn, while a press waits for its click; the error itself otherwise. */
function useErrorHeldWhilePressed(error: string | undefined): string | undefined {
  const [drawn, setDrawn] = useState(error);
  const [, renderAgain] = useReducer((count: number) => count + 1, 0);
  const held = clickPending && error !== drawn;
  const shown = held ? drawn : error;
  if (shown !== drawn) setDrawn(shown);
  useEffect(trackPresses, []);
  useLayoutEffect(() => (held ? onPressEnded(renderAgain) : undefined), [held]);
  return shown;
}

export interface FieldProps {
  readonly label: string;
  readonly description?: ReactNode;
  readonly error?: string;
  readonly children: ReactNode;
  readonly style?: CSSProperties;
  /** APPENDED to `tai-field` rather than replacing it, so the field keeps its paint. */
  readonly className?: string;
  /**
   * Set when the wrapped control is a GROUP rather than one labelable element —
   * a `RadioGroup`, a set of checkboxes, any `role="radiogroup"`/`role="group"`
   * panel. `<label for>` names only a labelable element, so a group Field wraps
   * `children` in a `<div role="group">` that carries the name and the description,
   * and a child's {@link useFieldControl} reads neither `id` nor `aria-describedby`.
   */
  readonly group?: boolean;
  /**
   * Render the label for ASSISTIVE TECH ONLY — visually hidden, but still the
   * control's accessible name through the very same `<label for>` (or, in a group,
   * the same `aria-labelledby`). The label element stays in the DOM behind
   * `tai-visually-hidden`, so nothing about the accessible name changes; only its
   * paint is dropped. It is the standard idiom for a dense grid of otherwise
   * identical fields, where each row needs a UNIQUE, addressable name (a
   * voice-control user can only say a name that exists) but there is no room for a
   * visible label on every row — the same trade `RadioGroup`'s `visuallyHiddenLabel`
   * and `ViewToggle` make. The label text still governs WCAG 2.5.3 (Label in Name),
   * so a caller passes the real per-row name as `label`, not a decoration.
   */
  readonly hideLabel?: boolean;
}

/**
 * The wiring a Field publishes to the controls under it. `invalid` is inherited: an
 * errored Field marks every control under it invalid, through a nested Field too. A
 * group publishes `invalid` alone; `role="group"` does not support `aria-invalid`
 * (ARIA 1.2), so the group's controls carry it.
 */
function usePublishedWiring({
  group,
  controlId,
  labelId,
  describedBy,
  error,
  tell,
}: {
  readonly group: boolean;
  readonly controlId: string;
  readonly labelId: string;
  readonly describedBy: string | undefined;
  readonly error: string | undefined;
  readonly tell: FieldContextValue['tell'];
}): FieldContextValue {
  const enclosing = useContext(FieldContext);
  const invalid = error !== undefined || (enclosing?.invalid ?? false);
  return group
    ? { controlId: undefined, labelId: undefined, describedBy: undefined, invalid, tell }
    : { controlId, labelId, describedBy, invalid, tell };
}

export function Field({
  label,
  description,
  error: given,
  children,
  style,
  className,
  group = false,
  hideLabel = false,
}: FieldProps) {
  const [fault, setFault] = useState<string>();
  const error = useErrorHeldWhilePressed(fault ?? given);
  const controlId = useId();
  const labelId = `${controlId}-label`;
  const descriptionId = `${controlId}-desc`;
  const errorId = `${controlId}-err`;

  const describedByIds: string[] = [];
  if (description !== undefined) describedByIds.push(descriptionId);
  if (error !== undefined) describedByIds.push(errorId);
  const describedBy = describedByIds.length > 0 ? describedByIds.join(' ') : undefined;

  const value = usePublishedWiring({
    group,
    controlId,
    labelId,
    describedBy,
    error,
    tell: setFault,
  });

  // The label keeps its `htmlFor`/`id` wiring either way — `hideLabel` only drops
  // its PAINT, so the accessible name it gives the control is unchanged.
  const labelClassName = hideLabel ? 'tai-field-label tai-visually-hidden' : 'tai-field-label';

  return (
    <FieldContext.Provider value={value}>
      <div
        className={className === undefined ? 'tai-field' : `tai-field ${className}`}
        style={style}
      >
        {group ? (
          <span id={labelId} className={labelClassName}>
            {label}
          </span>
        ) : (
          <label id={labelId} htmlFor={controlId} className={labelClassName}>
            {label}
          </label>
        )}
        {/* The description sits BETWEEN the label and the control, so it stays
            adjacent to the label it glosses. After the control it drifts: a
            group Field can wrap an arbitrarily tall surface (a whole schema
            form), and a description below that surface reads as a footnote to
            nothing. */}
        {description !== undefined ? (
          <p id={descriptionId} className="tai-field-hint" style={{ margin: 0 }}>
            {description}
          </p>
        ) : null}
        {group ? (
          <div
            role="group"
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            className="tai-field-group"
          >
            {children}
          </div>
        ) : (
          children
        )}
        {/* The icon carries the invalid state alongside the color, never the color
            alone — and it is the ERROR mark: a rejected value is a definite
            negative, not the warning the triangle states. */}
        {error !== undefined ? (
          <p id={errorId} role="alert" className="tai-field-error" style={{ margin: 0 }}>
            <XCircleIcon />
            {error}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}
