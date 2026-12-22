/**
 * The admin's picker of a minted key's owner: a `Select` of the caller's own
 * principal (first, marked "you") then every service principal, plus a "Create a
 * service principal…" entry that reveals the inline create sub-form. The chosen
 * principal is lifted to the caller as a {@link PrincipalRef} — the owner the mint
 * body names. The list is admin-only and fetched with {@link principalsQuery}; an inline
 * create reads it again. A create refused after its form was left is said under the picker, and
 * told to the dialog's host, which says it once the dialog is gone. The text of a create that
 * landed and did not finish is said the same way, the new owner then to be picked from the list.
 */
import type { Principal, PrincipalRef } from '@tai42/api-client';
import {
  CreatePrincipalForm,
  errorMessage,
  ErrorState,
  OwedCompletionLine,
  principalsQuery,
  readAgainAfterPrincipalCreated,
  rolesQuery,
  Select,
  type SelectOption,
  useApi,
  useOpenDialog,
  useRegisterRefreshableRead,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useState } from 'react';

import { useNestedWriteLine } from './use-nested-write-line';
import { useToldOnceGone } from './use-told-once-gone';

/** The sentinel option value that opens the inline create sub-form. */
const CREATE_VALUE = '__create-service-principal__';

const stackStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-2)',
};

/** Narrow a listed principal to the compact reference the owner line and mint body use. */
function toRef(principal: Principal | PrincipalRef): PrincipalRef {
  return {
    user_id: principal.user_id,
    kind: principal.kind,
    display_name: principal.display_name,
  };
}

export function KeyOwnerPicker({
  selfPrincipal,
  value,
  describedBy,
  onChange,
  onOwed,
  onFailed,
}: {
  readonly selfPrincipal: PrincipalRef | null;
  readonly value: PrincipalRef | null;
  /** The id of the hint that describes the picker, wired as its `aria-describedby`. */
  readonly describedBy?: string;
  readonly onChange: (principal: PrincipalRef | null) => void;
  /** Told the server's text of a create that landed and did not finish, once the picker is gone. */
  readonly onOwed: (text: string) => void;
  /** Told a refused create whose form is gone. */
  readonly onFailed: WriteLineEnds['failed'];
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const principals = useQuery(principalsQuery(api));
  const creates = useOpenDialog<{ readonly kind: 'create' }>();
  const { dialog: creating } = creates;
  const { ends: lineEnds, line: refusalLine } = useNestedWriteLine(onFailed);
  const [owed, setOwed] = useState<string | null>(null);
  const owedOnceGone = useToldOnceGone(onOwed);
  useRegisterRefreshableRead(principals);
  const roles = useQuery({ ...rolesQuery(api), enabled: creating !== null });

  if (principals.isLoadingError) {
    return (
      <ErrorState
        message={errorMessage(principals.error)}
        onRetry={() => void principals.refetch()}
      />
    );
  }

  // Everything the picker can resolve a chosen id back to: the caller's own principal,
  // every service principal, and the current value (a just-created principal the list
  // has not refetched yet), de-duplicated by id and preserving that order.
  const known = new Map<string, { ref: PrincipalRef; label: string }>();
  if (selfPrincipal !== null) {
    known.set(selfPrincipal.user_id, {
      ref: selfPrincipal,
      label: `${selfPrincipal.display_name} (you)`,
    });
  }
  for (const principal of principals.data ?? []) {
    if (principal.kind !== 'service' || known.has(principal.user_id)) continue;
    known.set(principal.user_id, { ref: toRef(principal), label: principal.display_name });
  }
  if (value !== null && !known.has(value.user_id)) {
    known.set(value.user_id, { ref: value, label: value.display_name });
  }

  const options: SelectOption[] = [
    ...[...known.values()].map((entry) => ({ value: entry.ref.user_id, label: entry.label })),
    { value: CREATE_VALUE, label: 'Create a service principal…' },
  ];

  return (
    <div style={stackStyle}>
      <Select
        aria-label="Principal"
        aria-describedby={describedBy}
        options={options}
        value={value?.user_id ?? ''}
        disabled={principals.isPending}
        placeholder={principals.isPending ? 'Loading principals…' : 'Select a principal'}
        onValueChange={(next) => {
          if (next === CREATE_VALUE) {
            lineEnds.opened();
            creates.open({ kind: 'create' });
            return;
          }
          if (creating !== null) creates.close(creating);
          onChange(known.get(next)?.ref ?? null);
        }}
      />
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      {owed === null ? null : (
        <OwedCompletionLine
          text={owed}
          onDismiss={() => {
            setOwed(null);
          }}
        />
      )}
      {creating !== null ? (
        <CreatePrincipalForm
          key={creates.key}
          kind="service"
          label="Create a service principal"
          roles={roles}
          onCreated={(principal) => {
            // A person who left the form before the answer keeps the owner they chose.
            if (creates.close(creating)) onChange(toRef(principal));
            void readAgainAfterPrincipalCreated(queryClient, principal);
          }}
          onOwed={(text) => {
            creates.close(creating);
            void readAgainAfterPrincipalCreated(queryClient, { kind: 'service' }).then(() => {
              setOwed(text);
              owedOnceGone(text);
            });
          }}
          onFailed={creates.failureOfDialogAct(creating, lineEnds.failed)}
          onCancel={() => {
            creates.close(creating);
          }}
        />
      ) : null}
    </div>
  );
}
