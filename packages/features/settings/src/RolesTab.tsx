/**
 * The Roles tab: the definition surface for editable per-tag RBAC roles.
 *
 * A role is two layers. Layer 1 — the base-tier ceiling (`base_tier` + its seeded
 * jq `condition`, or `allow_all` for the reserved admin) — is READ-ONLY here: it is
 * shown as a security-tier badge, never an editable jq field. Layer 2 — the editable
 * per-tag `grants` map — is edited as a per-feature-GROUP TRI-STATE
 * (`none`/`read`/`write`), one selector per grantable feature tag. The feature groups
 * are derived from the route catalog (`listAuthRoutes`): a route's `tags` name its
 * feature group and its `role_reach` — the server's decision of what opens it for a
 * non-admin role — classifies it. A group with at least one `level` route is
 * GRANTABLE; every other group (its routes all admin-only, self-service or public) is
 * listed read-only with NO grant control, mirroring the server, which rejects a grant
 * on such a tag.
 *
 * The reserved `admin` role (`allow_all`) is shown but its grant editor is disabled
 * and it cannot be deleted — mirroring the server guard so the UI never sends a
 * request the gate would reject.
 *
 * This tab reads `GET /api/auth/roles` (an admin-only `secret` route), so it renders
 * only for a caller whose projection reaches it. Every server-supplied string renders
 * as escaped text through the design system; every failure surfaces loudly.
 */
import type { RoleBody } from '@tai42/api-client';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  errorMessage,
  ErrorState,
  rolesQuery,
  Spinner,
  useApi,
  useOpenDialog,
  useRegisterRefreshableRead,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useState } from 'react';

import { CreateRoleDialog } from './CreateRoleDialog';
import { authRoutesKey, rolesKey } from './keys';
import { baseTierLabel, featureGroupsOf, RESERVED_ADMIN_ROLE } from './role-grants';
import { RoleDetailPanel } from './RoleDetailPanel';
import { RoleVersionsDialog } from './RoleVersionsDialog';

const stackStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-4)',
};

const cardHeaderStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-3)',
  marginBottom: 'var(--tai-space-4)',
};

const headingStyle: CSSProperties = {
  margin: 0,
  fontSize: 'var(--tai-text-lg)',
  color: 'var(--tai-color-text)',
};

const layoutStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 'var(--tai-space-4)',
  alignItems: 'flex-start',
};

const roleListStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-1)',
  minWidth: '12rem',
  flex: '0 0 auto',
};

const roleButtonStyle = (selected: boolean): CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-2)',
  padding: 'var(--tai-space-2) var(--tai-space-3)',
  borderRadius: 'var(--tai-radius-md)',
  // An unselected row has a transparent ground, so this edge is the control's
  // ONLY boundary and takes the contrast-safe control token.
  border: '1px solid var(--tai-color-control-border)',
  background: selected ? 'var(--tai-color-surface-raised)' : 'transparent',
  color: 'var(--tai-color-text)',
  cursor: 'pointer',
  textAlign: 'left',
  width: '100%',
});

/** The dialog the tab holds open. */
type RoleDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'versions'; readonly role: RoleBody }
  | { readonly kind: 'delete'; readonly name: string };

function DeleteRoleDialog({
  name,
  onDeleted,
  onFailed,
  onClose,
}: {
  readonly name: string;
  readonly onDeleted: (name: string) => void;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api.deleteRole(name),
    onSuccess: () => {
      onDeleted(name);
      onClose();
      void queryClient.invalidateQueries({ queryKey: rolesKey });
    },
    onError: (error) => {
      onFailed({ error, scope: 'delete role', about: `delete role ${name}` });
    },
  });
  return (
    <ConfirmDialog
      title="Delete role"
      confirmLabel="Delete role"
      pendingLabel="Deleting"
      isPending={remove.isPending}
      failure={{ error: remove.error, scope: 'delete role' }}
      onConfirm={() => {
        remove.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Delete the role <strong>{name}</strong>? A role still assigned to any principal cannot be
        deleted — reassign its holders first.
      </p>
    </ConfirmDialog>
  );
}

/** The create, version-history or delete dialog the tab holds open. */
function OpenRoleDialog({
  dialogs,
  readOnly,
  onCreated,
  onDeleted,
  lineEnds,
}: {
  readonly dialogs: ReturnType<typeof useOpenDialog<RoleDialog>>;
  readonly readOnly: boolean;
  /** A role was created from a dialog still open. */
  readonly onCreated: (name: string) => void;
  readonly onDeleted: (name: string) => void;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const { dialog, key } = dialogs;
  if (dialog === null) return null;
  const close = (): void => {
    dialogs.close(dialog);
  };
  const onFailed = dialogs.failureOfDialogAct(dialog, lineEnds.failed);
  switch (dialog.kind) {
    case 'create':
      return (
        <CreateRoleDialog
          key={key}
          onCreated={(name) => {
            if (dialogs.close(dialog)) onCreated(name);
          }}
          onFailed={onFailed}
          onClose={close}
        />
      );
    case 'versions': {
      const { role } = dialog;
      return (
        <RoleVersionsDialog
          key={key}
          name={role.name}
          // The reserved admin role has no editable history; keep rollback hidden.
          readOnly={readOnly || role.allow_all || role.name === RESERVED_ADMIN_ROLE}
          onFailed={onFailed}
          onClose={close}
        />
      );
    }
    case 'delete':
      return (
        <DeleteRoleDialog
          key={key}
          name={dialog.name}
          onDeleted={onDeleted}
          onFailed={onFailed}
          onClose={close}
        />
      );
  }
}

export interface RolesTabProps {
  readonly readOnly: boolean;
  /** The page's line of a write refused once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}

export function RolesTab({ readOnly, lineEnds }: RolesTabProps): ReactNode {
  const api = useApi();

  const rolesListing = useQuery(rolesQuery(api));
  const routesQuery = useQuery({
    queryKey: authRoutesKey,
    queryFn: ({ signal }) => api.listAuthRoutes(signal),
  });

  const [selectedName, setSelectedName] = useState<string | null>(null);
  const dialogs = useOpenDialog<RoleDialog>();
  const open = (dialog: RoleDialog): void => {
    lineEnds.opened();
    dialogs.open(dialog);
  };
  useRegisterRefreshableRead(rolesListing);
  useRegisterRefreshableRead(routesQuery);

  // A failed re-read keeps the tab, its open dialogs and their drafts; the screen's line says it.
  if (rolesListing.isLoadingError || routesQuery.isLoadingError) {
    const error = rolesListing.isLoadingError ? rolesListing.error : routesQuery.error;
    return (
      <ErrorState
        message={errorMessage(error)}
        onRetry={() => {
          void rolesListing.refetch();
          void routesQuery.refetch();
        }}
      />
    );
  }
  if (rolesListing.isPending || routesQuery.isPending) {
    return <Spinner label="Loading roles" />;
  }

  const roles = [...rolesListing.data].sort((a, b) => a.name.localeCompare(b.name));
  const groups = featureGroupsOf(routesQuery.data);
  const grantableGroups = groups.filter((group) => group.grantable);
  const levelFreeGroups = groups.filter((group) => !group.grantable);

  const selected: RoleBody | null =
    roles.find((role) => role.name === selectedName) ?? roles[0] ?? null;
  const selectedIsAdmin = selected?.allow_all === true || selected?.name === RESERVED_ADMIN_ROLE;

  return (
    <div style={stackStyle}>
      <Card>
        <div style={cardHeaderStyle}>
          <h3 style={headingStyle}>Roles</h3>
          {readOnly ? null : (
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                open({ kind: 'create' });
              }}
            >
              Create role
            </Button>
          )}
        </div>

        {roles.length === 0 ? (
          <EmptyState
            title="No roles"
            description={readOnly ? undefined : 'Create a role to grant per-feature access.'}
          />
        ) : (
          <div style={layoutStyle}>
            <div style={roleListStyle} role="listbox" aria-label="Roles">
              {roles.map((role) => {
                const isSelected = selected?.name === role.name;
                return (
                  <button
                    key={role.name}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    style={roleButtonStyle(isSelected)}
                    onClick={() => {
                      setSelectedName(role.name);
                    }}
                  >
                    <span>{role.name}</span>
                    <Badge variant={role.allow_all ? 'warning' : 'neutral'}>
                      {baseTierLabel(role)}
                    </Badge>
                  </button>
                );
              })}
            </div>

            {selected !== null ? (
              <RoleDetailPanel
                role={selected}
                readOnly={readOnly}
                isAdmin={selectedIsAdmin}
                grantableGroups={grantableGroups}
                levelFreeGroups={levelFreeGroups}
                onHistory={(role) => {
                  open({ kind: 'versions', role });
                }}
                onDelete={(name) => {
                  open({ kind: 'delete', name });
                }}
                lineEnds={lineEnds}
              />
            ) : null}
          </div>
        )}
      </Card>

      <OpenRoleDialog
        dialogs={dialogs}
        readOnly={readOnly}
        onCreated={setSelectedName}
        onDeleted={(name) => {
          setSelectedName((current) => (current === name ? null : current));
        }}
        lineEnds={lineEnds}
      />
    </div>
  );
}
