/**
 * The profile dialog host: renders whichever profile dialog the tab has opened
 * (create / edit / diff / apply / revert / versions / delete), each write's refusal said on the
 * page's line once its dialog is gone. Revert re-applies the reserved `@previous` profile each
 * apply auto-saves.
 */
import { schemas } from '@tai42/api-client';
import { ConfirmDialog, useApi, type useOpenDialog, type WriteLineEnds } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { ApplyProfileDialog } from './ApplyProfileDialog';
import { settingsProfilesKey } from './keys';
import { DiffDialog } from './ProfileDiffDialog';
import { ProfileFormDialog } from './ProfileFormDialog';
import { ProfileVersionsDialog } from './ProfileVersionsDialog';
import type { OwnedSecrets } from './settings-secrets';

/** The reserved profile that every apply auto-saves the replaced env into. */
const PREVIOUS_PROFILE = schemas.previousProfileName.value;

export type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly name: string }
  | { readonly kind: 'delete'; readonly name: string }
  | { readonly kind: 'diff'; readonly name: string }
  | { readonly kind: 'apply'; readonly name: string }
  | { readonly kind: 'revert' }
  | { readonly kind: 'versions'; readonly name: string };

function DeleteProfileDialog({
  name,
  onFailed,
  onClose,
}: {
  readonly name: string;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.deleteSettingsProfile(name),
    onSuccess: () => {
      onClose();
      void queryClient.invalidateQueries({ queryKey: settingsProfilesKey });
    },
    onError: (error) => {
      onFailed({ error, scope: 'delete profile', about: `delete profile ${name}` });
    },
  });
  return (
    <ConfirmDialog
      title="Delete profile"
      confirmLabel="Delete profile"
      pendingLabel="Deleting"
      isPending={remove.isPending}
      failure={{ error: remove.error, scope: 'delete profile' }}
      onConfirm={() => {
        remove.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Delete the profile <strong>{name}</strong>? Its version history is removed too. The live
        environment is unchanged until another profile is applied.
      </p>
    </ConfirmDialog>
  );
}

export function ProfileDialogHost({
  dialogs,
  ownedSecret,
  readOnly,
  lineEnds,
}: {
  readonly dialogs: ReturnType<typeof useOpenDialog<OpenDialog>>;
  readonly ownedSecret: OwnedSecrets;
  readonly readOnly: boolean;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const { dialog: open, key } = dialogs;
  if (open === null) return null;
  const onClose = (): void => {
    dialogs.close(open);
  };
  const onFailed = dialogs.failureOfDialogAct(open, lineEnds.failed);

  switch (open.kind) {
    case 'create':
      return (
        <ProfileFormDialog
          key={key}
          name={null}
          ownedSecret={ownedSecret}
          onFailed={onFailed}
          onClose={onClose}
        />
      );
    case 'edit':
      return (
        <ProfileFormDialog
          key={key}
          name={open.name}
          ownedSecret={ownedSecret}
          onFailed={onFailed}
          onClose={onClose}
        />
      );
    case 'diff':
      return <DiffDialog key={key} name={open.name} onClose={onClose} />;
    case 'apply':
      return (
        <ApplyProfileDialog
          key={key}
          name={open.name}
          title={`Apply profile — ${open.name}`}
          intro="Review the change, then apply the profile to the fleet."
          onClose={onClose}
        />
      );
    case 'revert':
      return (
        <ApplyProfileDialog
          key={key}
          name={PREVIOUS_PROFILE}
          title="Revert last apply"
          intro="Re-applies the environment replaced by the most recent apply."
          onClose={onClose}
        />
      );
    case 'versions':
      return (
        <ProfileVersionsDialog
          key={key}
          name={open.name}
          ownedSecret={ownedSecret}
          readOnly={readOnly}
          onFailed={onFailed}
          onClose={onClose}
        />
      );
    case 'delete':
      return (
        <DeleteProfileDialog key={key} name={open.name} onFailed={onFailed} onClose={onClose} />
      );
  }
}
