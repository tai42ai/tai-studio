/**
 * The Settings "Sandbox profiles" tab: the sandbox profiles in the caller's reach, one row each
 * with its limits and how it is shared. Adding and editing are offered to a caller whose access
 * reaches their routes, whoever owns the profile; the share and the delete to its owner. A write
 * refused once its dialog is gone is said on the page's line.
 */
import { apiRoutes, type SandboxProfile } from '@tai42/api-client';
import {
  ActionMenu,
  type ActionMenuItem,
  Button,
  Card,
  ConfirmDialog,
  coversOwnerAct,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  OutsideAccessNote,
  OwnershipBadges,
  readAgain,
  RecordShareDialog,
  sandboxNetworkLabel,
  sandboxProfilesKey,
  sandboxProfilesQuery,
  shareRefusalLine,
  Skeleton,
  TD,
  TH,
  TR,
  useApi,
  useCanWrite,
  useCapabilities,
  useOpenDialog,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { cardHeaderStyle, headingStyle } from './card-styles';
import { SandboxProfileDialog } from './SandboxProfileDialog';
import { TableFrame } from './TableFrame';

const COLUMNS = [
  'Name',
  'Network',
  'CPU',
  'Memory',
  'Disk class',
  'Idle',
  'Visibility',
  'Actions',
] as const;

/** The profile a record that names none runs under: the deployment's, no person's to share or delete. */
const DEPLOYMENT_PROFILE = 'default';

/** The dialog the tab holds open. */
type ProfileDialog =
  | { readonly kind: 'add' }
  | { readonly kind: 'edit' | 'share' | 'delete'; readonly profile: SandboxProfile };

function ProfileRow({
  profile,
  onOpen,
}: {
  readonly profile: SandboxProfile;
  readonly onOpen: (dialog: ProfileDialog) => void;
}): ReactNode {
  const { state } = useCapabilities();
  const canEdit = useCanWrite(apiRoutes.put_api_sandbox_profiles_name.path, 'PUT');
  const mayAct = (act: Parameters<typeof coversOwnerAct>[2]): boolean =>
    profile.name !== DEPLOYMENT_PROFILE && coversOwnerAct(state, profile.owner, act);
  const { name, network, cpu, memory_mb: memory, disk_class: diskClass } = profile;

  const items: ActionMenuItem[] = [];
  const offer = (
    kind: 'edit' | 'share' | 'delete',
    item: Pick<ActionMenuItem, 'label' | 'danger'>,
  ): void => {
    items.push({
      ...item,
      id: kind,
      onSelect: () => {
        onOpen({ kind, profile });
      },
    });
  };
  if (canEdit) offer('edit', { label: 'Edit…' });
  if (mayAct(apiRoutes.post_api_sandbox_profiles_name_share)) offer('share', { label: 'Share…' });
  if (mayAct(apiRoutes.delete_api_sandbox_profiles_name)) {
    offer('delete', { label: 'Delete', danger: true });
  }

  return (
    <TR>
      <TH scope="row" className="tai-table-id">
        {name}
      </TH>
      <TD>{sandboxNetworkLabel(network)}</TD>
      <TD>{cpu ?? 'Default'}</TD>
      <TD>{memory === null ? 'Default' : `${String(memory)} MiB`}</TD>
      <TD>{diskClass ?? 'Default'}</TD>
      <TD>{`${String(profile.idle_seconds)} s`}</TD>
      <TD>
        <OwnershipBadges sharedWith={profile.shared_with} enabled={profile.enabled} />
      </TD>
      <TD>
        <ActionMenu label={`Actions for ${name}`} items={items} />
      </TD>
    </TR>
  );
}

interface ProfileActDialogProps {
  readonly profile: SandboxProfile;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

function ShareProfileDialog({ profile, onFailed, onClose }: ProfileActDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const { name } = profile;
  return (
    <RecordShareDialog
      name={name}
      sharedWith={profile.shared_with}
      share={(audience) => api.shareSandboxProfile(name, { with: audience })}
      unshare={() => api.unshareSandboxProfile(name)}
      onLanded={() => readAgain(queryClient, sandboxProfilesKey)}
      onFailed={(refusal) => {
        onFailed(shareRefusalLine(refusal, `sandbox profile ${name}`));
      }}
      onClose={onClose}
    />
  );
}

function DeleteProfileDialog({ profile, onFailed, onClose }: ProfileActDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const { name } = profile;
  const scope = 'delete sandbox profile';
  const remove = useMutation({
    mutationFn: () => api.deleteSandboxProfile(name),
    onSuccess: onClose,
    onError: (error) => {
      onFailed({ error, scope, about: `${scope} ${name}` });
    },
    onSettled: () => {
      void readAgain(queryClient, sandboxProfilesKey);
    },
  });
  return (
    <ConfirmDialog
      title={`Delete ${name}?`}
      confirmLabel="Delete"
      pendingLabel="Deleting"
      isPending={remove.isPending}
      failure={{ error: remove.error, scope }}
      onConfirm={() => {
        remove.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Agents, code tools, servers by command and published apps under this profile fail at their
        next open or start.
      </p>
    </ConfirmDialog>
  );
}

/** The table as its read stands: loading, failed, empty, or its rows. */
function ProfilesBody({
  canAdd,
  onOpen,
}: {
  /** Whether the empty list invites to add a profile. */
  readonly canAdd: boolean;
  readonly onOpen: (dialog: ProfileDialog) => void;
}): ReactNode {
  const listing = useQuery(sandboxProfilesQuery(useApi()));
  let body: ReactNode;
  if (listing.isPending) {
    body = (
      <TableFrame label="Sandbox profiles" columns={COLUMNS}>
        <TR>
          <TD colSpan={COLUMNS.length}>
            <Skeleton height={120} />
          </TD>
        </TR>
      </TableFrame>
    );
  } else if (listing.isLoadingError) {
    body = (
      <ErrorState message={errorMessage(listing.error)} onRetry={() => void listing.refetch()} />
    );
  } else if (listing.data.items.length === 0) {
    body = (
      <EmptyState
        title="No sandbox profiles"
        description={canAdd ? 'Add one to set the limits a sandbox runs with.' : undefined}
      />
    );
  } else {
    body = (
      <TableFrame label="Sandbox profiles" columns={COLUMNS}>
        {listing.data.items.map((profile) => (
          <ProfileRow key={profile.name} profile={profile} onOpen={onOpen} />
        ))}
      </TableFrame>
    );
  }
  return (
    <FailedRefreshBoundary noun="sandbox profiles" reads={[listing]}>
      {body}
    </FailedRefreshBoundary>
  );
}

export interface SandboxProfilesTabProps {
  /** The page's line of a write refused once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}

export function SandboxProfilesTab({ lineEnds }: SandboxProfilesTabProps): ReactNode {
  const canAdd = useCanWrite(apiRoutes.post_api_sandbox_profiles.path);
  const dialogs = useOpenDialog<ProfileDialog>();
  const { dialog } = dialogs;
  const [edited, setEdited] = useState(false);
  const open = (next: ProfileDialog): void => {
    lineEnds.opened();
    setEdited(false);
    dialogs.open(next);
  };

  let shown: ReactNode = null;
  if (dialog !== null) {
    const ends = {
      onFailed: dialogs.failureOfDialogAct(dialog, lineEnds.failed),
      onClose: () => {
        dialogs.close(dialog);
      },
    };
    if (dialog.kind === 'share') {
      shown = <ShareProfileDialog key={dialogs.key} profile={dialog.profile} {...ends} />;
    } else if (dialog.kind === 'delete') {
      shown = <DeleteProfileDialog key={dialogs.key} profile={dialog.profile} {...ends} />;
    } else {
      shown = (
        <SandboxProfileDialog
          key={dialogs.key}
          {...(dialog.kind === 'edit' ? { profile: dialog.profile } : {})}
          onSaved={() => {
            // A save that lands after its dialog left says nothing over what was opened since.
            if (dialogs.close(dialog)) setEdited(dialog.kind === 'edit');
          }}
          {...ends}
        />
      );
    }
  }

  return (
    <Card>
      <div style={cardHeaderStyle}>
        <h3 style={headingStyle}>Sandbox profiles</h3>
        {canAdd ? (
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              open({ kind: 'add' });
            }}
          >
            Add profile…
          </Button>
        ) : null}
      </div>
      <div className="tai-stack tai-stack-3">
        {canAdd ? null : (
          <OutsideAccessNote>
            Adding a sandbox profile is outside your access — it needs an administrator.
          </OutsideAccessNote>
        )}
        {edited ? (
          <p role="status" style={{ margin: 0 }}>
            Saved.
          </p>
        ) : null}
        <ProfilesBody canAdd={canAdd} onOpen={open} />
      </div>
      {shown}
    </Card>
  );
}
