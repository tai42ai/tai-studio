/**
 * Text-like form controls: `TextInput`, `Textarea`, `NumberInput`. Each is a
 * thin wrapper over the native element wearing the shared control class, and
 * each auto-wires to an enclosing `Field` (id + `aria-describedby` +
 * `aria-invalid`) via `useFieldControl`.
 *
 * The wiring is composed with the caller's own attributes rather than spread
 * before them, because a plain spread let one caller prop silently delete part of
 * it — see {@link wireToField}.
 *
 * A consumer `ref` is FORWARDED to the native control by that same spread, so a
 * caller that has to focus or measure its own input is not pushed out of the
 * design system to get at the element.
 *
 * WHERE A CALLER'S `aria-label` GOES, stated once for the whole SDK because the
 * two families answer differently and only one of them said so:
 *
 * - NATIVE-ATTRIBUTE PASS-THROUGH — `TextInput`, `Textarea`, `NumberInput`,
 *   `RevealInput`, `TagsInput`. Their props ARE the native element's attributes,
 *   so a caller's `aria-label` reaches the element and WINS over the `Field`'s
 *   `<label for>`, exactly as it does in plain HTML. Nothing intercepts it,
 *   because an explicit prop is a decision (see {@link wireToField}) — a `Field`
 *   that hosts two controls needs the second one nameable.
 * - NAMED PROP WITH A DOCUMENTED FALLBACK — `Select` and `Checkbox`. Their
 *   `aria-label` is a prop the component reads, and they DROP it when a `Field`
 *   or an inline `label` already names the control from visible text. Their own
 *   docblocks state that, and it is the behaviour their call sites depend on.
 *
 * The rule that binds BOTH families, and the reason the pass-through one is not a
 * hole: whatever name reaches the control must CONTAIN the `Field`'s visible
 * label (WCAG 2.5.3, Label in Name) — "Fixed kwargs" wrapping a control named
 * "Fixed kwargs JSON" is fine, a control named "Add a tag" under a label reading
 * "Tags" is not, because a voice-control user can only say what they can see.
 * `components/field-group.test.ts` asserts that containment across every call
 * site in the repository. It is deliberately NOT a "the Field always wins" rule:
 * that would delete the per-row disambiguation `ScopesMapper.tsx` gives each of
 * its route inputs, where several identical fields sit in one form and only the
 * caller knows which scope a row belongs to.
 */
import { useComposedRefs } from '@radix-ui/react-compose-refs';
import type {
  AriaAttributes,
  ChangeEvent,
  CSSProperties,
  InputHTMLAttributes,
  Ref,
  TextareaHTMLAttributes,
} from 'react';

import type { FieldWords } from '../schema-form/types';
import { useUnfinishedInput } from '../schema-form/unfinished-input';
import {
  controlClassName,
  GROWING_TEXTAREA_CLASS,
  INPUT_CLASS,
  TEXTAREA_CLASS,
} from './control-styles';
import { type FieldControlProps, useFieldControl, useOwnFault } from './field';

/** The three attributes a `Field` and its control can both want to own. */
interface WiredControlAttributes {
  readonly id: string | undefined;
  readonly 'aria-describedby': string | undefined;
  readonly 'aria-invalid': AriaAttributes['aria-invalid'];
}

/**
 * The enclosing `Field`'s wiring composed with the caller's own attributes, to be
 * written after the caller's prop spread.
 *
 * `id` and `aria-invalid` are the caller's where the caller states them — an
 * explicit prop is a decision, and a Field that hosts more than one control has
 * to be able to give the second one an id of its own. `aria-describedby` is
 * different: it is a LIST, both sides own entries in it legitimately, and the
 * plain spread order made a caller's hint silently delete the field's description
 * and error IDREFs. So the two lists are CONCATENATED, caller's first.
 */
function wireToField(
  field: FieldControlProps,
  own: AriaAttributes & { readonly id?: string },
): WiredControlAttributes {
  const describedBy = [own['aria-describedby'], field['aria-describedby']].filter(
    (id): id is string => id !== undefined,
  );
  return {
    id: own.id ?? field.id,
    'aria-describedby': describedBy.length > 0 ? describedBy.join(' ') : undefined,
    'aria-invalid': own['aria-invalid'] ?? field['aria-invalid'],
  };
}

/** A consumer ref for the native control; the prop spread forwards it. */
export interface ControlRefProps<T> {
  readonly ref?: Ref<T>;
}

export type TextInputProps = InputHTMLAttributes<HTMLInputElement> &
  ControlRefProps<HTMLInputElement>;

// The types whose value sets the direction under `dir="auto"`; every other type would be
// forced left to right by it instead of following the page around it.
const TEXT_TYPES: ReadonlySet<string> = new Set([
  'text',
  'search',
  'tel',
  'url',
  'email',
  'password',
]);

export function TextInput({ className, type = 'text', ...props }: TextInputProps) {
  const field = useFieldControl();
  return (
    <input
      dir={TEXT_TYPES.has(type) ? 'auto' : undefined}
      {...props}
      {...wireToField(field, props)}
      type={type}
      className={controlClassName(INPUT_CLASS, className)}
    />
  );
}

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> &
  ControlRefProps<HTMLTextAreaElement>;

/** The growing form of `Textarea`: its height follows the text, so it takes the text as `value`. */
export interface GrowingTextareaProps extends TextareaProps {
  /** The most lines it grows to from `rows`, wrapped lines counted; past them it scrolls. */
  readonly maxRows: number;
  readonly value: string;
}

export function Textarea({
  className,
  rows = 4,
  ...props
}: (TextareaProps & { readonly maxRows?: undefined }) | GrowingTextareaProps) {
  const field = useFieldControl();
  if (props.maxRows !== undefined) {
    return <GrowingTextarea {...props} rows={rows} className={className} field={field} />;
  }
  const { maxRows: _maxRows, ...attributes } = props;
  return (
    <textarea
      dir="auto"
      {...attributes}
      {...wireToField(field, attributes)}
      rows={rows}
      className={controlClassName(TEXTAREA_CLASS, className)}
    />
  );
}

/** An unseen copy of the text in the control's class and grid cell gives both their height. */
function GrowingTextarea({
  className,
  rows,
  maxRows,
  style,
  field,
  ...props
}: GrowingTextareaProps & { readonly rows: number; readonly field: FieldControlProps }) {
  const growingClass = controlClassName(GROWING_TEXTAREA_CLASS, className);
  const boxStyle: CSSProperties & Record<`--textarea-${string}`, number> = {
    ...style,
    gridArea: '1 / 1',
    minWidth: 0,
    '--textarea-rows': rows,
    '--textarea-max-rows': maxRows,
  };
  return (
    <div style={{ display: 'grid' }}>
      <div aria-hidden="true" className={growingClass} style={{ ...boxStyle, ...copyStyle }}>
        {/* A last line break draws no line of its own without one after it. */}
        {`${props.value}\n`}
      </div>
      <textarea
        dir="auto"
        {...props}
        {...wireToField(field, props)}
        rows={rows}
        className={growingClass}
        style={boxStyle}
      />
    </div>
  );
}

const copyStyle: CSSProperties = {
  visibility: 'hidden',
  overflow: 'hidden',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'break-word',
};

export type NumberInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> &
  ControlRefProps<HTMLInputElement>;

/**
 * A number box. A text that is no number yet (`1e`, `-`) is handed on to nobody: the value stands
 * and the Field says what is missing. The box is drawn inside a `FormReadyScope`, which that text
 * holds not ready, and whose host saves only while it reads ready. A value set from outside, the
 * empty one too, replaces the text; a host that sets the value the box already holds, and wants
 * the text gone, draws the box anew (a `key`).
 */
export function NumberInput(props: NumberInputProps) {
  return <WordedNumberInput {...props} words={undefined} />;
}

/** The number box, its field's own words in place of the control's. */
export function WordedNumberInput({
  words,
  className,
  ref,
  value,
  onChange,
  onInput,
  onBlur,
  onKeyDown,
  onKeyUp,
  ...props
}: NumberInputProps & { readonly words: FieldWords | undefined }) {
  const { error, unfinished, watch } = useUnfinishedInput('number', value, words, undefined);
  const setBox = useComposedRefs(watch.ref, ref);
  useOwnFault(error);
  const field = useFieldControl();
  return (
    <input
      {...props}
      {...wireToField(field, props)}
      ref={setBox}
      type="number"
      className={controlClassName(INPUT_CLASS, className)}
      value={unfinished && value !== undefined ? '' : value}
      onChange={(event) => {
        if (!event.target.validity.badInput) onChange?.(event);
      }}
      onInput={(event) => {
        watch.onInput(event);
        onInput?.(event);
        // Emptied again: the browser read the text before as empty too, so no change is told.
        const { validity, value: text } = event.currentTarget;
        if (!unfinished || validity.badInput || text !== '') return;
        onChange?.(event as unknown as ChangeEvent<HTMLInputElement>);
      }}
      onBlur={(event) => {
        watch.onBlur(event);
        onBlur?.(event);
      }}
      onKeyDown={(event) => {
        watch.onKeyDown(event);
        onKeyDown?.(event);
      }}
      onKeyUp={(event) => {
        watch.onKeyUp(event);
        onKeyUp?.(event);
      }}
    />
  );
}
