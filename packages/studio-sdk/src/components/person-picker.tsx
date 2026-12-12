/**
 * `PersonPicker` — the person picker of a transfer: a `Select` over the persons' principals,
 * every row of the directory, one option per principal — a member's by email (a member of
 * several principals one option per principal, "<email> · <display name>"), a person the
 * platform holds by its display name — the caller's own first, marked "(you)" and
 * preselected. It is PRESENTATIONAL: the host owns the directory read and hands it in as
 * `directory`; the picker reads no principals listing, so a service principal and the
 * deployment's own, which the directory does not list, are never offered.
 */
import type { MemberDirectory } from '@tai42/api-client';
import { type ReactNode, useEffect } from 'react';

import { errorMessage } from '../errors';
import { ownsRecord, useCapabilities } from '../hooks/useCapabilities';
import type { RefreshableRead } from './failed-refresh-notice';
import { Field } from './field';
import { ErrorState } from './primitives';
import { Select, type SelectOption } from './select';

/** The subset of the directory read this picker reads; a TanStack query result satisfies it. */
export interface DirectoryRead extends RefreshableRead {
  readonly data: MemberDirectory | undefined;
  readonly isError: boolean;
}

/** The picker's options, the caller's own first, and the caller's own option's value. */
export interface PersonOptions {
  readonly options: SelectOption[];
  readonly own: string | undefined;
}

/** The picker's options; `ownsPrincipal` tells the caller's principal. */
export function personOptions(
  directory: MemberDirectory,
  ownsPrincipal: (userId: string) => boolean,
): PersonOptions {
  const options: SelectOption[] = [];
  for (const person of directory.members) {
    for (const state of person.principals) {
      const label =
        person.email === null
          ? state.display_name
          : person.principals.length === 1
            ? person.email
            : `${person.email} · ${state.display_name}`;
      options.push({ value: state.user_id, label });
    }
  }
  const own = options.filter((option) => ownsPrincipal(option.value));
  const others = options.filter((option) => !ownsPrincipal(option.value));
  return {
    options: [...own.map((option) => ({ ...option, label: `${option.label} (you)` })), ...others],
    own: own[0]?.value,
  };
}

export interface PersonPickerProps {
  readonly directory: DirectoryRead;
  readonly value: string;
  readonly onChange: (userId: string) => void;
  readonly disabled?: boolean;
}

export function PersonPicker({
  directory,
  value,
  onChange,
  disabled = false,
}: PersonPickerProps): ReactNode {
  const { state } = useCapabilities();
  const people =
    directory.data === undefined
      ? undefined
      : personOptions(directory.data, (userId) => ownsRecord(state, userId));
  const options = people?.options;
  const preselected = people?.own;

  useEffect(() => {
    if (value === '' && preselected !== undefined) onChange(preselected);
  }, [value, preselected, onChange]);

  if (directory.data === undefined && directory.isError) {
    return (
      <Field label="New owner" group>
        <ErrorState
          message={errorMessage(directory.error)}
          onRetry={() => void directory.refetch()}
        />
      </Field>
    );
  }
  return (
    <Field label="New owner">
      <Select
        options={options ?? []}
        value={value}
        placeholder={options === undefined ? 'Loading people…' : 'Select a person'}
        disabled={disabled || options === undefined}
        onValueChange={onChange}
      />
    </Field>
  );
}
