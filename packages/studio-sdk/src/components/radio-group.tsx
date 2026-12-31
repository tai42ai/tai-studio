/**
 * `RadioGroup` — a design-system wrapper over Radix RadioGroup (role `radiogroup`
 * with `radio` items), in two shapes.
 *
 * `list` (the default) renders one row per option: a dot indicator inside a
 * linked `<label>`, so the option text is the radio's accessible name.
 * `segmented` renders each option AS a segment — the Radix item itself is the
 * control, carrying its icon and its label with no dot — which is the shape a
 * compact single-choice control (a light / dark / system switcher) needs.
 *
 * The group takes its accessible name from a `label` it renders itself or from
 * `aria-label`. It does NOT read one from an enclosing `Field`: a group `Field`
 * renders its own named `role="group"` container around this component, so the
 * name lives one level up and this component would otherwise duplicate it. A
 * `Field` WITHOUT `group` around a RadioGroup is a mistake — the field's
 * `<label for>` dangles at an id no element carries and neither element ends up
 * named — and `field-group.test.ts` fails the build on it.
 *
 * Roving tabindex and arrow-key movement belong to Radix; this component only
 * tells it the direction the group is drawn in, chooses the layout that matches
 * `orientation` and passes the prop straight through, so a caller that names no
 * orientation keeps Radix's both-axes default rather than being pinned to one.
 */
import * as RadixRadioGroup from '@radix-ui/react-radio-group';
import type { ReactNode } from 'react';
import { Fragment, useId, useState } from 'react';
import { flushSync } from 'react-dom';

import { drawnDirection } from './drawn-direction';
import { useFieldControl } from './field';
import { refusePress } from './primitives';
import { Tooltip } from './tooltip';

export interface RadioOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
  /** What a `list` option is, under its label: every option of the group is then a card. */
  readonly description?: ReactNode;
  /**
   * Why a `list` option cannot be picked: it takes no press, says why in a tooltip and as its
   * description, and stays reachable by the arrow keys, where `disabled` would hide the reason.
   */
  readonly refusal?: string | undefined;
  /** Mark rendered alongside the label. Decorative — the label carries the name. */
  readonly icon?: ReactNode;
  /** Render the label for screen readers only; it stays the option's accessible name. */
  readonly visuallyHiddenLabel?: boolean;
}

export interface RadioGroupProps {
  readonly options: readonly RadioOption[];
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly disabled?: boolean;
  readonly name?: string;
  /** Visible group label, rendered above the options and wired as the group's name. */
  readonly label?: string;
  /**
   * Accessible group name when `label` supplies none. `label` wins where both are
   * given — it names the group from visible text, and emitting both would leave
   * this string computed by nothing.
   */
  readonly 'aria-label'?: string;
  /**
   * Layout, and — when given — the arrow-key axis. Omitted, the options stack
   * and BOTH axes move between them, which is what Radix does with no
   * orientation and what every caller that never passed one already had. Pass a
   * value only to pin the axis as well.
   */
  readonly orientation?: 'horizontal' | 'vertical';
  /** `list` is a stack of labelled radios; `segmented` is a compact segment strip. */
  readonly variant?: 'list' | 'segmented';
}

/** The option's name text, hidden from sight but not from assistive tech on request. */
function OptionLabel({ option }: { readonly option: RadioOption }): ReactNode {
  return (
    <span className={option.visuallyHiddenLabel === true ? 'tai-visually-hidden' : undefined}>
      {option.label}
    </span>
  );
}

export function RadioGroup({
  options,
  value,
  defaultValue,
  onValueChange,
  disabled,
  name,
  label,
  'aria-label': ariaLabel,
  orientation,
  variant = 'list',
}: RadioGroupProps) {
  const field = useFieldControl();
  const baseId = useId();
  const ownLabelId = `${baseId}-label`;
  // Read at each key press, before Radix moves by it: the words shown may decide it, and they change.
  const [direction, setDirection] = useState<'ltr' | 'rtl'>('ltr');
  // `label` is the STANDALONE fallback name. Inside a group `Field`, the Field
  // renders the named `role="group"` container itself, so this component neither
  // knows nor needs the field's label id — the group is named by construction.
  const labelledBy = label === undefined ? undefined : ownLabelId;

  const rootClassName =
    variant === 'segmented'
      ? 'tai-segmented'
      : orientation === 'horizontal'
        ? 'tai-row'
        : 'tai-stack tai-stack-2';

  const asCards = options.some((option) => option.description !== undefined);

  const group = (
    <RadixRadioGroup.Root
      className={rootClassName}
      aria-labelledby={labelledBy}
      // The accessible-name computation takes `aria-labelledby` over `aria-label`,
      // so emitting both would ship a caller string that nothing ever reads.
      aria-label={labelledBy === undefined ? ariaLabel : undefined}
      aria-describedby={field['aria-describedby']}
      aria-invalid={field['aria-invalid']}
      value={value}
      defaultValue={defaultValue}
      onValueChange={onValueChange}
      disabled={disabled}
      name={name}
      orientation={orientation}
      dir={direction}
      onKeyDownCapture={(event) => {
        const drawn = drawnDirection(event.currentTarget);
        flushSync(() => {
          setDirection(drawn);
        });
      }}
      asChild
    >
      {/* Radix writes its direction on the element; unset, it is inherited. */}
      <div dir={undefined}>
        {options.map((option) => {
          if (variant === 'segmented') {
            return (
              <RadixRadioGroup.Item
                key={option.value}
                className="tai-segment"
                value={option.value}
                disabled={option.disabled}
              >
                {option.icon}
                <OptionLabel option={option} />
              </RadixRadioGroup.Item>
            );
          }
          const itemId = `${baseId}-${option.value}`;
          const { refusal, description } = option;
          const refusalId = `${itemId}-refusal`;
          const descriptionId = `${itemId}-description`;
          const describedBy = [
            description === undefined ? undefined : descriptionId,
            refusal === undefined ? undefined : refusalId,
          ].filter((id) => id !== undefined);
          const choice = (
            <label key={option.value} htmlFor={itemId} className="tai-choice">
              <RadixRadioGroup.Item
                id={itemId}
                className="tai-radio"
                value={option.value}
                disabled={option.disabled}
                aria-disabled={refusal === undefined ? undefined : true}
                aria-describedby={describedBy.length === 0 ? undefined : describedBy.join(' ')}
                onClick={refusal === undefined ? undefined : refusePress}
              >
                <RadixRadioGroup.Indicator className="tai-radio-indicator" />
              </RadixRadioGroup.Item>
              {option.icon}
              <OptionLabel option={option} />
            </label>
          );
          const row = asCards ? (
            <div key={option.value} className="tai-card">
              {choice}
              {description === undefined ? null : (
                <div id={descriptionId} className="tai-field-hint">
                  {description}
                </div>
              )}
            </div>
          ) : (
            choice
          );
          if (refusal === undefined) return row;
          return (
            <Fragment key={option.value}>
              <Tooltip content={refusal}>{row}</Tooltip>
              <span id={refusalId} className="tai-visually-hidden">
                {refusal}
              </span>
            </Fragment>
          );
        })}
      </div>
    </RadixRadioGroup.Root>
  );

  if (label === undefined) return group;
  return (
    <div className="tai-stack tai-stack-2">
      <span id={ownLabelId} className="tai-field-label">
        {label}
      </span>
      {group}
    </div>
  );
}
