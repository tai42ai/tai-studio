/**
 * `PrincipalActionMenu` — a principal's own acts on its row: one `ActionMenu` "Actions for
 * <name>" — "Rename…", "Disable" or "Enable" by the principal's status, "Change role…",
 * "Remove…" — each opening its dialog, each a principals route (`PUT`/`DELETE
 * /api/auth/principals/{user_id}`). It is PRESENTATIONAL over its one read: the host makes the
 * roles listing (`rolesQuery`) on its query client and hands it in; the writes are the
 * menu's own over the API client, their in-flight state and refusal in the dialog, which
 * stays open on a refusal. A landed act closes its dialog and is handed back; a `503` is an
 * act that landed whose completion is owed, handed back with the server's text.
 */
import { type ReactNode, useState } from 'react';

import { errorMessage, errorStatus } from '../errors';
import { useApi } from '../hooks/useApi';
import { useRouteUnauthorized } from '../hooks/useUnauthorized';
import { ActionMenu } from './action-menu';
import { ConfirmDialog } from './confirm-dialog';
import { Dialog } from './dialog';
import { Field } from './field';
import { TextInput } from './inputs';
import type { ListReadFlags } from './named-list-picker';
import { Button, ErrorState } from './primitives';
import { Select } from './select';
import { WriteFailure } from './write-failure';

/** The principal the menu acts on, as its row shows it. */
export interface PrincipalActionSubject {
  readonly userId: string;
  /** The row's name, as every dialog's title reads it. */
  readonly name: string;
  readonly disabled: boolean;
  readonly role: string | null;
  /** The principal is the caller's own. */
  readonly isOwn: boolean;
}

/** The roles listing as the menu and the create form read it; a TanStack query result satisfies it. */
export interface RolesRead extends ListReadFlags {
  readonly data: readonly { readonly name: string }[] | undefined;
}

export interface PrincipalActionMenuProps {
  readonly subject: PrincipalActionSubject;
  readonly roles: RolesRead;
  /** "Change role…" opened (`true`) or closed (`false`): the host reads the roles listing while it is open. */
  readonly onRolesNeeded: (needed: boolean) => void;
  /**
   * An act landed: `owed` is `null`, or the server's text where the act landed and its
   * completion is owed.
   */
  readonly onLanded: (owed: string | null) => void;
}

type PrincipalAct = 'rename' | 'disable' | 'enable' | 'role' | 'remove';

/** The one write each act makes. */
type PrincipalWrite =
  | { readonly display_name: string }
  | { readonly disabled: boolean }
  | { readonly role: string }
  | 'remove';

/** True where the route answered that the act landed and its completion is owed. */
function landedWithCompletionOwed(error: unknown): boolean {
  return errorStatus(error) === 503;
}

export const disablePrincipalLine = (name: string, isOwn: boolean): string =>
  isOwn
    ? 'Open sessions stop, personal connections are revoked, and API keys stop authenticating until another administrator enables you again; your shared connections and team things stay yours.'
    : `Open sessions stop, personal connections are revoked, shared connections and team things pass to you, and API keys stop authenticating until ${name} is enabled again.`;

export const enablePrincipalLine = (name: string): string =>
  `API keys authenticate again and new sessions may open. What passed to an administrator when ${name} was disabled stays where it went.`;

export const removePrincipalLine = (name: string, isOwn: boolean): string =>
  isOwn
    ? 'This cannot be undone. Every API key of yours is revoked, open sessions stop, and personal connections are revoked.'
    : `This cannot be undone. Every API key of ${name} is revoked, open sessions stop, personal connections are revoked, and shared connections and team things pass to you.`;

function SaveButtons({
  isPending,
  canSave,
  onClose,
}: {
  readonly isPending: boolean;
  readonly canSave: boolean;
  readonly onClose: () => void;
}): ReactNode {
  return (
    <div className="tai-dialog-actions">
      <Button type="button" onClick={onClose}>
        Cancel
      </Button>
      <Button
        type="submit"
        variant="primary"
        disabled={!canSave}
        pending={isPending}
        pendingLabel="Saving"
      >
        Save
      </Button>
    </div>
  );
}

function RenameDialog({
  subject,
  isPending,
  failure,
  onSave,
  onClose,
}: {
  readonly subject: PrincipalActionSubject;
  readonly isPending: boolean;
  readonly failure: unknown;
  readonly onSave: (displayName: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const [name, setName] = useState(subject.name);
  const next = name.trim();
  return (
    <Dialog
      title={`Rename ${subject.name}`}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(next);
        }}
      >
        <Field label="Display name">
          <TextInput
            value={name}
            autoComplete="off"
            disabled={isPending}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </Field>
        {failure === null ? null : (
          <WriteFailure error={failure} scope={`Rename ${subject.name}`} />
        )}
        <SaveButtons
          isPending={isPending}
          canSave={next.length > 0 && next !== subject.name}
          onClose={onClose}
        />
      </form>
    </Dialog>
  );
}

function ChangeRoleDialog({
  subject,
  roles,
  isPending,
  failure,
  onSave,
  onClose,
}: {
  readonly subject: PrincipalActionSubject;
  readonly roles: RolesRead;
  readonly isPending: boolean;
  readonly failure: unknown;
  readonly onSave: (role: string) => void;
  readonly onClose: () => void;
}): ReactNode {
  const [role, setRole] = useState(subject.role ?? '');
  return (
    <Dialog
      title={`Change role of ${subject.name}`}
      description={`What ${subject.name} and every key they hold may reach.`}
      refreshReads={[roles]}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(role);
        }}
      >
        {roles.isLoadingError ? (
          <Field label="Role" group>
            <ErrorState message={errorMessage(roles.error)} onRetry={() => void roles.refetch()} />
          </Field>
        ) : (
          <Field label="Role">
            <Select
              options={(roles.data ?? []).map((definition) => ({
                value: definition.name,
                label: definition.name,
              }))}
              value={roles.data === undefined ? '' : role}
              placeholder={roles.data === undefined ? 'Loading roles…' : 'Select a role'}
              disabled={isPending || roles.data === undefined}
              onValueChange={setRole}
            />
          </Field>
        )}
        {failure === null ? null : (
          <WriteFailure error={failure} scope={`Change role of ${subject.name}`} />
        )}
        <SaveButtons
          isPending={isPending}
          canSave={role !== '' && role !== subject.role}
          onClose={onClose}
        />
      </form>
    </Dialog>
  );
}

/**
 * The principal's write: in flight, refused, or landed, which `onLanded` is told with the
 * server's text where the completion is owed, else `null`.
 */
function usePrincipalWrite(
  userId: string,
  onLanded: (owed: string | null) => void,
): {
  readonly write: (change: PrincipalWrite) => Promise<void>;
  readonly isPending: boolean;
  readonly failure: unknown;
  readonly clearFailure: () => void;
} {
  const api = useApi();
  const routeUnauthorized = useRouteUnauthorized();
  const [isPending, setIsPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  const write = async (change: PrincipalWrite): Promise<void> => {
    setIsPending(true);
    setFailure(null);
    try {
      await routeUnauthorized<unknown>(() =>
        change === 'remove' ? api.deletePrincipal(userId) : api.updatePrincipal(userId, change),
      );
      onLanded(null);
    } catch (error) {
      if (landedWithCompletionOwed(error)) onLanded(errorMessage(error));
      else setFailure(error);
    } finally {
      setIsPending(false);
    }
  };

  const clearFailure = (): void => {
    setFailure(null);
  };

  return { write, isPending, failure, clearFailure };
}

export function PrincipalActionMenu({
  subject,
  roles,
  onRolesNeeded,
  onLanded,
}: PrincipalActionMenuProps): ReactNode {
  const [open, setOpen] = useState<PrincipalAct | null>(null);

  const show = (act: PrincipalAct | null): void => {
    setOpen(act);
    onRolesNeeded(act === 'role');
  };
  const close = (): void => {
    show(null);
  };
  const { write, isPending, failure, clearFailure } = usePrincipalWrite(subject.userId, (owed) => {
    show(null);
    onLanded(owed);
  });
  const start = (act: PrincipalAct): void => {
    clearFailure();
    show(act);
  };

  const { name } = subject;
  return (
    <>
      <ActionMenu
        label={`Actions for ${name}`}
        items={[
          {
            id: 'rename',
            label: 'Rename…',
            onSelect: () => {
              start('rename');
            },
          },
          subject.disabled
            ? {
                id: 'enable',
                label: 'Enable',
                onSelect: () => {
                  start('enable');
                },
              }
            : {
                id: 'disable',
                label: 'Disable',
                onSelect: () => {
                  start('disable');
                },
              },
          {
            id: 'role',
            label: 'Change role…',
            onSelect: () => {
              start('role');
            },
          },
          {
            id: 'remove',
            label: 'Remove…',
            danger: true,
            onSelect: () => {
              start('remove');
            },
          },
        ]}
      />
      {open === 'rename' ? (
        <RenameDialog
          subject={subject}
          isPending={isPending}
          failure={failure}
          onSave={(displayName) => void write({ display_name: displayName })}
          onClose={close}
        />
      ) : null}
      {open === 'role' ? (
        <ChangeRoleDialog
          subject={subject}
          roles={roles}
          isPending={isPending}
          failure={failure}
          onSave={(role) => void write({ role })}
          onClose={close}
        />
      ) : null}
      {open === 'disable' ? (
        <ConfirmDialog
          title={`Disable ${name}`}
          confirmLabel="Disable"
          pendingLabel="Disabling"
          confirmVariant="danger"
          isPending={isPending}
          failure={{ error: failure, scope: `Disable ${name}` }}
          onConfirm={() => void write({ disabled: true })}
          onClose={close}
        >
          <p>{disablePrincipalLine(name, subject.isOwn)}</p>
        </ConfirmDialog>
      ) : null}
      {open === 'enable' ? (
        <ConfirmDialog
          title={`Enable ${name}`}
          confirmLabel="Enable"
          pendingLabel="Enabling"
          confirmVariant="primary"
          isPending={isPending}
          failure={{ error: failure, scope: `Enable ${name}` }}
          onConfirm={() => void write({ disabled: false })}
          onClose={close}
        >
          <p>{enablePrincipalLine(name)}</p>
        </ConfirmDialog>
      ) : null}
      {open === 'remove' ? (
        <ConfirmDialog
          title={`Remove ${name}`}
          confirmLabel="Remove"
          pendingLabel="Removing"
          confirmVariant="danger"
          isPending={isPending}
          failure={{ error: failure, scope: `Remove ${name}` }}
          onConfirm={() => void write('remove')}
          onClose={close}
        >
          <p>{removePrincipalLine(name, subject.isOwn)}</p>
        </ConfirmDialog>
      ) : null}
    </>
  );
}
