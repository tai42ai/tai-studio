/**
 * `ChipGroup` — a tap-to-select grid of pill chips (`.tai-chip`), in two modes.
 *
 * `single` is a `role="radiogroup"` of `role="radio"` chips carrying `aria-checked`:
 * exactly one value is selected, and the arrow keys move the selection. `multi` is a
 * group of toggle buttons carrying `aria-pressed`: any number are selected, the
 * arrow keys move focus, and Space/Enter (the native button activation) toggles the
 * focused chip.
 *
 * One chip sits in the tab order: the one holding the focus, else the first selected
 * one, else the first enabled one.
 *
 * Roving tabindex and arrow-key movement are owned here — there is no multi-select
 * primitive to borrow — so both modes share one keyboard model: ↑ to the previous
 * chip, ↓ to the next, ←/→ to the one drawn on that side (wrapping), Home/End to the
 * ends, skipping disabled chips.
 * The handler rides each chip (a button, an interactive element) rather than the
 * container, so no static element carries an interaction. Like `RadioGroup`, the
 * group takes its accessible name from an enclosing group `Field`, not a label of
 * its own.
 */
import type { KeyboardEvent, ReactNode } from 'react';
import { useRef, useState } from 'react';

import { toggledMember } from '../toggled-member';
import { drawnDirection } from './drawn-direction';
import { useFieldControl } from './field';

/** One selectable chip: its answer `value` and the visible `label`. */
export interface ChipOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export type ChipGroupProps =
  | {
      /** Exactly one value selected — a `radiogroup` of radios. */
      readonly mode: 'single';
      readonly options: readonly ChipOption[];
      readonly value: string;
      readonly onValueChange: (value: string) => void;
      readonly disabled?: boolean;
    }
  | {
      /** Any number selected — a group of `aria-pressed` toggle buttons. */
      readonly mode: 'multi';
      readonly options: readonly ChipOption[];
      readonly value: readonly string[];
      readonly onValueChange: (value: readonly string[]) => void;
      readonly disabled?: boolean;
    };

export function ChipGroup(props: ChipGroupProps): ReactNode {
  const { options, disabled = false } = props;
  const field = useFieldControl();
  const chipRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const isSelected = (option: ChipOption): boolean =>
    props.mode === 'single' ? props.value === option.value : props.value.includes(option.value);

  // The value of the chip holding the focus, `null` while the focus is outside the group.
  const [focusedValue, setFocusedValue] = useState<string | null>(null);
  const enabled = options.filter((option) => option.disabled !== true);
  const tabStop =
    enabled.find((option) => option.value === focusedValue) ??
    enabled.find(isSelected) ??
    enabled[0];

  const enabledIndices = options
    .map((option, index) => (option.disabled === true ? -1 : index))
    .filter((index) => index >= 0);

  const focusChip = (index: number): void => {
    chipRefs.current[index]?.focus();
  };

  const select = (option: ChipOption): void => {
    if (props.mode === 'single') {
      props.onValueChange(option.value);
      return;
    }
    const chosen = toggledMember(new Set(props.value), option.value, !isSelected(option));
    // Keep the OPTIONS' declared order, so the emitted array reads the way the form
    // lists the choices rather than the order the chips were pressed.
    props.onValueChange(options.map((candidate) => candidate.value).filter((v) => chosen.has(v)));
  };

  const onChipKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number): void => {
    if (disabled || enabledIndices.length === 0) return;
    const position = enabledIndices.indexOf(index);
    const nextIsLeft = drawnDirection(event.currentTarget) === 'rtl';
    let nextPosition: number;
    switch (event.key) {
      case nextIsLeft ? 'ArrowLeft' : 'ArrowRight':
      case 'ArrowDown':
        nextPosition = (position + 1) % enabledIndices.length;
        break;
      case nextIsLeft ? 'ArrowRight' : 'ArrowLeft':
      case 'ArrowUp':
        nextPosition = (position - 1 + enabledIndices.length) % enabledIndices.length;
        break;
      case 'Home':
        nextPosition = 0;
        break;
      case 'End':
        nextPosition = enabledIndices.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    const nextIndex = enabledIndices[nextPosition];
    if (nextIndex === undefined) return;
    const nextOption = options[nextIndex];
    if (nextOption === undefined) return;
    focusChip(nextIndex);
    // A radiogroup selects as it moves; a multi-select group only moves focus and
    // leaves Space/Enter to toggle.
    if (props.mode === 'single') props.onValueChange(nextOption.value);
  };

  return (
    <div
      role={props.mode === 'single' ? 'radiogroup' : 'group'}
      className="tai-row"
      aria-describedby={field['aria-describedby']}
    >
      {options.map((option, index) => {
        const selected = isSelected(option);
        return (
          <button
            key={option.value}
            ref={(element) => {
              chipRefs.current[index] = element;
            }}
            type="button"
            className="tai-chip"
            role={props.mode === 'single' ? 'radio' : undefined}
            aria-checked={props.mode === 'single' ? selected : undefined}
            aria-pressed={props.mode === 'multi' ? selected : undefined}
            // `role="group"` does not support `aria-invalid` (ARIA 1.2), so the
            // chips carry the enclosing errored Field's invalid state.
            aria-invalid={field['aria-invalid']}
            tabIndex={option === tabStop ? 0 : -1}
            disabled={disabled || option.disabled === true}
            onClick={() => {
              focusChip(index);
              select(option);
            }}
            onFocus={() => {
              setFocusedValue(option.value);
            }}
            onBlur={() => {
              setFocusedValue(null);
            }}
            onKeyDown={(event) => {
              onChipKeyDown(event, index);
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
