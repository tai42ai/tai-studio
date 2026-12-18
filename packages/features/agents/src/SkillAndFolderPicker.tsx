/**
 * The add field of the agent editor's skill-and-folder picker, which offers installed skills,
 * stored folders or both: a searchable select over its groups, each drawn once
 * its read has loaded with an option left to add, and under the field one line per read not
 * loaded, in group order — its loading line, or the error state of its failure with Retry.
 */
import {
  errorMessage,
  ErrorState,
  Field,
  SearchableSelect,
  type SearchableSelectOption,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import {
  pickerFieldState,
  type PickerFieldWords,
  type PickerReadState,
} from './skill-and-folder-picker-state';

/** One group of the picker, over one read. */
export interface SkillAndFolderPickerGroup {
  readonly label: string;
  readonly read: PickerReadState;
  readonly error: unknown;
  readonly retry: () => void;
  /** The line under the field while its read loads. */
  readonly loadingLine: string;
  /** What a failed read's line says before the server's text. */
  readonly failedLine: string;
  /** The items its read gave, added or not. */
  readonly items: number;
  /** Its items not yet added. */
  readonly options: readonly SearchableSelectOption[];
  readonly onAdd: (value: string) => void;
}

export interface SkillAndFolderPickerWords extends PickerFieldWords {
  readonly label: string;
  readonly searchLabel: string;
}

export interface SkillAndFolderPickerProps {
  readonly words: SkillAndFolderPickerWords;
  readonly groups: readonly SkillAndFolderPickerGroup[];
  readonly disabled: boolean;
}

/** Two groups may offer one value, so an option's value carries its group's index. */
export function optionValue(group: number, value: string): string {
  return `${String(group)}:${value}`;
}

/** The group index exactly as `optionValue` writes it, then its `:`. */
const OPTION_GROUP = /^(0|[1-9][0-9]*):/;

/** Adds a chosen option through the group its value names; a value naming no group raises. */
export function addChosenOption(
  groups: readonly SkillAndFolderPickerGroup[],
  chosen: string,
): void {
  const index = OPTION_GROUP.exec(chosen);
  const group = index === null ? undefined : groups[Number(index[1])];
  if (index === null || group === undefined) {
    throw new Error(`The chosen option ${chosen} names no group of the picker.`);
  }
  group.onAdd(chosen.slice(index[0].length));
}

function PickerReadLine({ group }: { readonly group: SkillAndFolderPickerGroup }): ReactNode {
  if (group.read === 'loading') {
    return (
      <p role="status" className="tai-muted">
        {group.loadingLine}
      </p>
    );
  }
  return (
    <ErrorState
      message={`${group.failedLine}: ${errorMessage(group.error)}`}
      onRetry={group.retry}
    />
  );
}

export function SkillAndFolderPicker({
  words,
  groups,
  disabled,
}: SkillAndFolderPickerProps): ReactNode {
  const field = pickerFieldState(
    groups.map((group) => ({
      read: group.read,
      items: group.items,
      options: group.options.length,
    })),
    words,
  );
  const shown = groups.flatMap((group, index) =>
    group.options.length === 0
      ? []
      : [
          {
            label: group.label,
            options: group.options.map((option) => ({
              ...option,
              value: optionValue(index, option.value),
            })),
          },
        ],
  );
  return (
    <>
      <Field label={words.label}>
        <SearchableSelect
          groups={shown}
          value=""
          placeholder={field.text}
          disabled={disabled || !field.enabled}
          onValueChange={(chosen) => {
            addChosenOption(groups, chosen);
          }}
          searchLabel={words.searchLabel}
        />
      </Field>
      {groups.map((group) =>
        group.read === 'loaded' ? null : <PickerReadLine key={group.label} group={group} />,
      )}
    </>
  );
}
