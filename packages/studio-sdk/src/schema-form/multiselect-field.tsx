/**
 * The multi-select field renderer: an array of a fixed set of strings drawn
 * as a checkbox group, one checkbox per option, emitting a `string[]`. Classification
 * lands an array here only when its items carry a choice list, so there is always a definite set of boxes to draw; an array of
 * free strings stays the add/remove `array` field. The design system has no dropdown that
 * takes several choices, so `control: dropdown` keeps the checkbox group. One that may be left
 * unset offers "Not set" first, apart from the empty selection.
 */
import type { ReactNode } from 'react';

import { Checkbox } from '../components/checkbox';
import { ChipGroup } from '../components/chip-group';
import { Field } from '../components/field';
import type { FieldModel } from './field-model';
import { isNotSet, NOT_SET_OPTION, NotSetCheckbox } from './not-set';
import { choiceText } from './resolve';

export function MultiSelectField({
  heading,
  description,
  error,
  model,
  mayBeUnset,
  value,
  onChange,
}: {
  heading: string;
  description: string | undefined;
  error: string | undefined;
  model: Extract<FieldModel, { kind: 'multiselect' }>;
  mayBeUnset: boolean;
  value: unknown;
  onChange: (value: unknown) => void;
}): ReactNode {
  const selected = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];
  // The emitted array holds each picked choice once, in the OPTIONS' declared order: it reads
  // the way the form lists the choices, and a choice the list repeats is one answer.
  const emit = (picked: readonly string[]): void => {
    const choices = new Set(model.options.map((option) => String(option.value)));
    onChange([...choices].filter((choice) => picked.includes(choice)));
  };
  const toggle = (optionValue: string, checked: boolean): void => {
    emit(checked ? [...selected, optionValue] : selected.filter((v) => v !== optionValue));
  };

  // `control: chips` draws the multi-select as a toggle-chip grid in place of the
  // checkbox group. Chips of one repeated choice are pressed and released together.
  if (model.control === 'chips') {
    const chips = model.options.map((option, index) => ({
      value: String(index),
      label: choiceText(option),
    }));
    const notSet = mayBeUnset && isNotSet(value);
    const pressed = chips
      .map((chip) => chip.value)
      .filter((_, index) => selected.includes(String(model.options[index]?.value)));
    return (
      <Field label={heading} description={description} error={error} group>
        <ChipGroup
          mode="multi"
          options={mayBeUnset ? [NOT_SET_OPTION, ...chips] : chips}
          value={notSet ? [NOT_SET_OPTION.value] : pressed}
          onValueChange={(next) => {
            if (!notSet && next.includes(NOT_SET_OPTION.value)) {
              onChange(undefined);
              return;
            }
            const valueOf = (key: string): string => String(model.options[Number(key)]?.value);
            const released = pressed.filter((key) => !next.includes(key)).map(valueOf);
            emit(
              next
                .filter((key) => key !== NOT_SET_OPTION.value)
                .map(valueOf)
                .filter((choice) => !released.includes(choice)),
            );
          }}
        />
      </Field>
    );
  }
  return (
    <Field label={heading} description={description} error={error} group>
      {mayBeUnset ? <NotSetCheckbox value={value} empty={[]} onChange={onChange} /> : null}
      {model.options.map((option, index) => {
        const optionValue = String(option.value);
        return (
          <Checkbox
            key={index}
            label={choiceText(option)}
            checked={selected.includes(optionValue)}
            onCheckedChange={(checked) => {
              toggle(optionValue, checked);
            }}
          />
        );
      })}
    </Field>
  );
}
