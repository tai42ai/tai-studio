/**
 * `PrincipalPicker` — a multi-select over the deployment's principals: the chosen ones as
 * removable chips, then an add control. It is PRESENTATIONAL: the host owns the principals
 * read and hands it in as `query`. The add control is a searchable select over the listed
 * principals not yet chosen, each labelled by its display name and its id. The principals
 * list is an administrator's read; on a 403 the session may not list them, so the add
 * control takes a typed principal id instead, with a note saying why — the server checks
 * each id when the share is made. Any other failed read shows its error with Retry in
 * place of the add control, the chosen ones still shown and removable.
 *
 * SAFETY: names and ids are server-supplied, rendered as escaped text.
 */
import { type ReactNode, useMemo } from 'react';

import { errorMessage, isForbiddenError } from '../errors';
import { useFocusAfterRemove } from '../hooks/useFocusAfterRemove';
import { useRegisterRefreshableRead } from './failed-refresh-notice';
import { CloseIcon } from './icons';
import type { ListReadFlags } from './named-list-picker';
import { ActionButton } from './primitives';
import { ErrorState } from './primitives';
import { SearchableSelect } from './searchable-select';
import { TagsInput } from './tags';

/** One principal as the picker offers it. */
export interface PrincipalOption {
  readonly user_id: string;
  readonly display_name: string;
}

/** The subset of the principals read this picker reads; a TanStack query result satisfies it. */
export interface PrincipalListQuery extends ListReadFlags {
  readonly data: readonly PrincipalOption[] | undefined;
}

export interface PrincipalPickerProps {
  readonly query: PrincipalListQuery;
  /** The chosen principal ids. */
  readonly value: readonly string[];
  readonly onChange: (next: string[]) => void;
  readonly disabled?: boolean;
}

/** The line under the typed entry: why there is no list. */
export const PRINCIPALS_REFUSED_NOTE =
  "Only an administrator can list people. Type each person's id.";

const MUTED_LINE = { margin: 0, color: 'var(--tai-color-text-muted)' } as const;

function ChosenChips({
  value,
  nameById,
  onChange,
  disabled,
}: {
  readonly value: readonly string[];
  readonly nameById: ReadonlyMap<string, string>;
  readonly onChange: (next: string[]) => void;
  readonly disabled: boolean;
}): ReactNode {
  const focus = useFocusAfterRemove(value.map((_, position) => position));
  if (value.length === 0) return null;
  return (
    <div className="tai-row" role="list" aria-label="People to share with">
      {value.map((id, position) => {
        const name = nameById.get(id);
        return (
          <span key={id} role="listitem" className="tai-chip tai-chip-static">
            <span className={name === undefined ? 'tai-mono' : undefined}>{name ?? id}</span>
            <ActionButton
              ref={focus.removeRef(position)}
              type="button"
              className="tai-icon-btn"
              aria-label={`Remove ${name ?? id}`}
              disabled={disabled}
              onClick={() => {
                focus.removed(position);
                onChange(value.filter((other) => other !== id));
              }}
            >
              <CloseIcon />
            </ActionButton>
          </span>
        );
      })}
    </div>
  );
}

/** The add control, or the error of a failed read in its place. */
function AddPerson({
  query,
  value,
  onChange,
  disabled,
}: Required<PrincipalPickerProps>): ReactNode {
  if (query.isLoadingError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  const options = (query.data ?? [])
    .filter((principal) => !value.includes(principal.user_id))
    .map((principal) => ({
      value: principal.user_id,
      label: `${principal.display_name} (${principal.user_id})`,
    }));
  return (
    <SearchableSelect
      options={options}
      value=""
      placeholder={query.isPending ? 'Loading people…' : 'Add a person…'}
      disabled={disabled || query.isPending}
      onValueChange={(id) => {
        if (!value.includes(id)) onChange([...value, id]);
      }}
      aria-label="Add a person"
      searchLabel="Search people"
    />
  );
}

export function PrincipalPicker({
  query,
  value,
  onChange,
  disabled = false,
}: PrincipalPickerProps): ReactNode {
  const listed = query.data;
  const nameById = useMemo(
    () => new Map((listed ?? []).map((principal) => [principal.user_id, principal.display_name])),
    [listed],
  );
  const refused = query.isError && isForbiddenError(query.error);
  useRegisterRefreshableRead({
    isRefetchError: query.isRefetchError && !refused,
    error: query.error,
    refetch: query.refetch,
  });

  if (refused) {
    return (
      <div className="tai-stack tai-stack-2">
        <TagsInput
          value={value}
          onChange={onChange}
          disabled={disabled}
          aria-label="Person id"
          itemNoun="person"
        />
        <p role="status" style={MUTED_LINE}>
          {PRINCIPALS_REFUSED_NOTE}
        </p>
      </div>
    );
  }
  return (
    <div className="tai-stack tai-stack-2">
      <ChosenChips value={value} nameById={nameById} onChange={onChange} disabled={disabled} />
      <AddPerson query={query} value={value} onChange={onChange} disabled={disabled} />
    </div>
  );
}
