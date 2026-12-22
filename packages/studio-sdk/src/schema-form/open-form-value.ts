/**
 * The value of an open form that two hands write: its controls, and the updates its
 * reactions return. The value held is written the moment a change lands, so a change that
 * lands before the next render is laid over it, and what a reaction is sent carries both.
 */
import { useRef, useState } from 'react';

import { changedTopLevelKeys, withFieldsOf } from './changed-fields';
import { type FormValueUpdate, withFoldedUpdate } from './offered-choices';
import type { JsonSchema } from './types';

/** What a control's change left. */
export interface FormValueChange {
  /** The whole value the form now holds. */
  readonly value: unknown;
  /** The top-level fields the change gave another value. */
  readonly changed: readonly string[];
}

/** An open form's value, and the two ways it changes. */
export interface OpenFormValue {
  /** The value to draw. */
  readonly value: unknown;
  /**
   * Take `next`, the value as a control hands it back. A control that draws some of the
   * form's fields gives their `names`, and those alone are taken.
   */
  readonly change: (next: unknown, names?: readonly string[]) => FormValueChange;
  /** Fold a reaction's update in. */
  readonly update: (update: FormValueUpdate) => void;
}

/** The value of one open form of `schema`, opening on what `initial` gives. */
export function useOpenFormValue(schema: JsonSchema, initial: () => unknown): OpenFormValue {
  const [value, setValue] = useState(initial);
  const held = useRef(value);
  const hold = (next: unknown): void => {
    held.current = next;
    setValue(next);
  };
  return {
    value,
    change: (next, names) => {
      const before = held.current;
      const after = names === undefined ? next : withFieldsOf(before, next, names);
      hold(after);
      return { value: after, changed: changedTopLevelKeys(before, after) };
    },
    update: (update) => {
      hold(withFoldedUpdate(schema, held.current, update));
    },
  };
}
