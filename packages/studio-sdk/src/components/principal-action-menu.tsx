/**
 * `PrincipalActionMenu` — a principal's own acts on its row: one `ActionMenu` "Actions for
 * <name>" — "Rename…", "Disable" or "Enable" by the principal's status, "Change role…",
 * "Remove…" — each opening its dialog, each a principals route (`PUT`/`DELETE
 * /api/auth/principals/{user_id}`). The host makes the roles listing (`rolesQuery`) on its query
 * client and hands it in; "Remove…" reads what the principal's end would do as it opens; the
 * writes are the menu's own over the API client, their in-flight state and refusal in the
 * dialog, which stays open on a refusal; a refusal whose dialog is no longer open stands on the
 * page's line. A refusal does not prove the stored values unchanged (the answer may be lost after the
 * write landed): the host is told to read the principal again, and the dialog then saves any
 * value, the one shown before included. A landed act closes its dialog and is handed back; one
 * the server answers as landed with its completion owed is handed back with the server's text.
 */
import { type ReactNode, useMemo, useState } from 'react';

import { errorMessage } from '../errors';
import { useAccountEnd } from '../hooks/useAccountEnd';
import { useApi } from '../hooks/useApi';
import { useOpenDialog } from '../hooks/useOpenDialog';
import type { WriteLineEnds } from '../hooks/useWriteLine';
import { AccountEndChoice, accountEndSettled, type OwnedChoice } from './account-end-choice';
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
  /** An act was refused, its dialog open or not: the host reads the principal again. */
  readonly onRefused: () => void;
  /** The page's line: a dialog's opening ends it, and an act refused once its dialog is no
   *  longer open stands on it. */
  readonly lineEnds: WriteLineEnds;
}

type PrincipalAct = 'rename' | 'disable' | 'enable' | 'role' | 'remove';

/** Each act before the principal's name: as its dialog's title reads it, and as a sentence does. */
const ACT_WORDS: Record<PrincipalAct, { readonly title: string; readonly about: string }> = {
  rename: { title: 'Rename', about: 'rename' },
  disable: { title: 'Disable', about: 'disable' },
  enable: { title: 'Enable', about: 'enable' },
  role: { title: 'Change role of', about: 'change role of' },
  remove: { title: 'Remove', about: 'remove' },
};

/** The one write each act makes. */
type PrincipalWrite =
  | { readonly display_name: string }
  | { readonly disabled: boolean }
  | { readonly role: string }
  | { readonly remove: { readonly owned: OwnedChoice | null } };

export const disablePrincipalLine = (name: string, isOwn: boolean): string =>
  isOwn
    ? 'Open sessions stop, personal connections are revoked, and API keys stop authenticating until another administrator enables you again; your shared connections and team things stay yours.'
    : `Open sessions stop, personal connections are revoked, shared connections and team things pass to you, and API keys stop authenticating until ${name} is enabled again.`;

export const enablePrincipalLine = (name: string): string =>
  `API keys authenticate again and new sessions may open. What passed to an administrator when ${name} was disabled stays where it went.`;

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
  title,
  subject,
  isPending,
  failure,
  onSave,
  onClose,
}: {
  readonly title: string;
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
      title={title}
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
            readOnly={isPending}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </Field>
        {failure === null ? null : <WriteFailure error={failure} scope={title} />}
        <SaveButtons
          isPending={isPending}
          canSave={next.length > 0 && (next !== subject.name || failure !== null)}
          onClose={onClose}
        />
      </form>
    </Dialog>
  );
}

function ChangeRoleDialog({
  title,
  subject,
  roles,
  isPending,
  failure,
  onSave,
  onClose,
}: {
  readonly title: string;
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
      title={title}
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
        {failure === null ? null : <WriteFailure error={failure} scope={title} />}
        <SaveButtons
          isPending={isPending}
          canSave={role !== '' && (role !== subject.role || failure !== null)}
          onClose={onClose}
        />
      </form>
    </Dialog>
  );
}

function RemoveDialog({
  title,
  userId,
  isPending,
  failure,
  onRemove,
  onClose,
}: {
  readonly title: string;
  readonly userId: string;
  readonly isPending: boolean;
  readonly failure: unknown;
  readonly onRemove: (owned: OwnedChoice | null) => void;
  readonly onClose: () => void;
}): ReactNode {
  const end = useAccountEnd(useMemo(() => [userId], [userId]));
  const [choice, setChoice] = useState<OwnedChoice | null>(null);
  return (
    <ConfirmDialog
      title={`${title}?`}
      confirmLabel="Remove"
      pendingLabel="Removing"
      confirmVariant="danger"
      confirmDisabled={!accountEndSettled(end, choice)}
      isPending={isPending}
      failure={{ error: failure, scope: title }}
      onConfirm={() => {
        onRemove(choice);
      }}
      onClose={onClose}
    >
      <AccountEndChoice end={end} choice={choice} onChoose={setChoice} disabled={isPending} />
    </ConfirmDialog>
  );
}

/**
 * The principal's write: in flight, refused, or landed, which `onLanded` is told with the
 * server's text where the completion is owed, else `null`. `onFailed` is told every refusal.
 */
function usePrincipalWrite(
  userId: string,
  onLanded: (owed: string | null) => void,
  onFailed: (failure: unknown) => void,
): {
  readonly write: (change: PrincipalWrite) => Promise<void>;
  readonly isPending: boolean;
  readonly failure: unknown;
} {
  const api = useApi();
  const [isPending, setIsPending] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  const write = async (change: PrincipalWrite): Promise<void> => {
    setIsPending(true);
    setFailure(null);
    try {
      if ('remove' in change) await api.deletePrincipal(userId, change.remove);
      else await api.updatePrincipal(userId, change);
      onLanded(null);
    } catch (error) {
      if (api.isCompletionOwedError(error)) onLanded(errorMessage(error));
      else {
        setFailure(error);
        onFailed(error);
      }
    } finally {
      setIsPending(false);
    }
  };

  return { write, isPending, failure };
}

/** The dialog of one act, running its write; its in-flight state and refusal leave with it. */
function PrincipalActDialog({
  act,
  subject,
  roles,
  onLanded,
  onRefused,
  onFailed,
  onClose,
}: Pick<PrincipalActionMenuProps, 'subject' | 'roles' | 'onLanded' | 'onRefused'> & {
  readonly act: PrincipalAct;
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const { name } = subject;
  const words = ACT_WORDS[act];
  const title = `${words.title} ${name}`;
  const { write, isPending, failure } = usePrincipalWrite(subject.userId, onLanded, (error) => {
    onRefused();
    onFailed({ error, scope: title, about: `${words.about} ${name}` });
  });
  switch (act) {
    case 'rename':
      return (
        <RenameDialog
          title={title}
          subject={subject}
          isPending={isPending}
          failure={failure}
          onSave={(displayName) => void write({ display_name: displayName })}
          onClose={onClose}
        />
      );
    case 'role':
      return (
        <ChangeRoleDialog
          title={title}
          subject={subject}
          roles={roles}
          isPending={isPending}
          failure={failure}
          onSave={(role) => void write({ role })}
          onClose={onClose}
        />
      );
    case 'disable':
      return (
        <ConfirmDialog
          title={title}
          confirmLabel="Disable"
          pendingLabel="Disabling"
          confirmVariant="danger"
          isPending={isPending}
          failure={{ error: failure, scope: title }}
          onConfirm={() => void write({ disabled: true })}
          onClose={onClose}
        >
          <p>{disablePrincipalLine(name, subject.isOwn)}</p>
        </ConfirmDialog>
      );
    case 'enable':
      return (
        <ConfirmDialog
          title={title}
          confirmLabel="Enable"
          pendingLabel="Enabling"
          confirmVariant="primary"
          isPending={isPending}
          failure={{ error: failure, scope: title }}
          onConfirm={() => void write({ disabled: false })}
          onClose={onClose}
        >
          <p>{enablePrincipalLine(name)}</p>
        </ConfirmDialog>
      );
    case 'remove':
      return (
        <RemoveDialog
          title={title}
          userId={subject.userId}
          isPending={isPending}
          failure={failure}
          onRemove={(owned) => void write({ remove: { owned } })}
          onClose={onClose}
        />
      );
  }
}

export function PrincipalActionMenu({
  subject,
  roles,
  onRolesNeeded,
  onLanded,
  onRefused,
  lineEnds,
}: PrincipalActionMenuProps): ReactNode {
  const dialogs = useOpenDialog<{ readonly act: PrincipalAct }>();
  const { dialog } = dialogs;

  const open = (act: PrincipalAct): void => {
    lineEnds.opened();
    dialogs.open({ act });
    onRolesNeeded(act === 'role');
  };
  const close = (): void => {
    if (dialog !== null && dialogs.close(dialog)) onRolesNeeded(false);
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
              open('rename');
            },
          },
          subject.disabled
            ? {
                id: 'enable',
                label: 'Enable',
                onSelect: () => {
                  open('enable');
                },
              }
            : {
                id: 'disable',
                label: 'Disable',
                onSelect: () => {
                  open('disable');
                },
              },
          {
            id: 'role',
            label: 'Change role…',
            onSelect: () => {
              open('role');
            },
          },
          {
            id: 'remove',
            label: 'Remove…',
            danger: true,
            onSelect: () => {
              open('remove');
            },
          },
        ]}
      />
      {dialog !== null ? (
        <PrincipalActDialog
          key={dialogs.key}
          act={dialog.act}
          subject={subject}
          roles={roles}
          onLanded={(owed) => {
            close();
            onLanded(owed);
          }}
          onRefused={onRefused}
          onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
          onClose={close}
        />
      ) : null}
    </>
  );
}
