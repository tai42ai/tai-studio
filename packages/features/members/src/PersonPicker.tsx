/**
 * The person picker of a transfer: a `Select` over the persons' principals — every
 * member's principals, each by email (a member of several principals one option per
 * principal, "<email> · <display name>"), then the `human` principals no member holds,
 * each by display name — the caller's own first, marked "(you)". Never a service
 * principal or the deployment's own.
 */
import type { MemberDirectory, Principal } from '@tai42/api-client';
import {
  errorMessage,
  ErrorState,
  Field,
  ownsRecord,
  principalsQuery,
  Select,
  type SelectOption,
  useApi,
  useCapabilities,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';

import { membersKey } from './keys';

/** The picker's options, the caller's own first, and the caller's own option's value. */
export interface PersonOptions {
  readonly options: SelectOption[];
  readonly own: string | undefined;
}

/** The picker's options; `ownsPrincipal` tells the caller's principal. */
export function personOptions(
  directory: MemberDirectory,
  principals: readonly Principal[],
  ownsPrincipal: (userId: string) => boolean,
): PersonOptions {
  const byId = new Map(principals.map((principal) => [principal.user_id, principal]));
  const held = new Set<string>();
  const options: SelectOption[] = [];
  for (const member of directory.members) {
    for (const { user_id: userId } of member.principals) {
      held.add(userId);
      const label =
        member.principals.length === 1
          ? member.email
          : `${member.email} · ${byId.get(userId)?.display_name ?? userId}`;
      options.push({ value: userId, label });
    }
  }
  for (const principal of principals) {
    if (principal.kind === 'human' && !held.has(principal.user_id)) {
      options.push({ value: principal.user_id, label: principal.display_name });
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
  readonly value: string;
  readonly onChange: (userId: string) => void;
  readonly disabled?: boolean;
}

export function PersonPicker({ value, onChange, disabled = false }: PersonPickerProps): ReactNode {
  const api = useApi();
  const { state } = useCapabilities();
  const members = useQuery({
    queryKey: membersKey,
    queryFn: ({ signal }) => api.listMembers(signal),
  });
  const principals = useQuery(principalsQuery(api));
  const people =
    members.data === undefined || principals.data === undefined
      ? undefined
      : personOptions(members.data, principals.data, (userId) => ownsRecord(state, userId));
  const options = people?.options;
  const preselected = people?.own;

  useEffect(() => {
    if (value === '' && preselected !== undefined) onChange(preselected);
  }, [value, preselected, onChange]);

  useRegisterRefreshableRead(members);
  useRegisterRefreshableRead(principals);

  if (members.isLoadingError || principals.isLoadingError) {
    return (
      <Field label="New owner" group>
        <ErrorState
          message={errorMessage(members.isLoadingError ? members.error : principals.error)}
          onRetry={() => {
            void members.refetch();
            void principals.refetch();
          }}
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
