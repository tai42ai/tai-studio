/**
 * The Settings "Service principals" tab: the deployment's principals no person is behind,
 * one row per `kind: service` principal of the shared principals listing, in display-name
 * order. Each row opens its "Team things…" dialog and carries the principal's own acts; the
 * header creates one. An act landed or refused, and a landed create, reads the listing again; a
 * completion owed is the page's to say, and a write refused once its dialog is gone is said on the page's line.
 */
import type { ListedPrincipal, Principal } from '@tai42/api-client';
import {
  Badge,
  Button,
  Card,
  CreatePrincipalDialog,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  formatInstant,
  membersQuery,
  type OwedEnd,
  PrincipalActionMenu,
  principalsKey,
  principalsQuery,
  readAgainAfterPrincipalCreated,
  RoleBadge,
  rolesQuery,
  Skeleton,
  TD,
  TeamThingsDialog,
  teamThingsQuery,
  TH,
  TR,
  useApi,
  useOpenDialog,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useState } from 'react';

import { headingStyle } from './card-styles';
import { TableFrame } from './TableFrame';

const cardHeaderStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-3)',
};

const actionsStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--tai-space-2)',
};

const COLUMNS = ['Name', 'ID', 'Role', 'Status', 'Created', 'Actions'] as const;

/** The "Team things…" dialog over one service principal, with its two reads. */
function PrincipalTeamThings({
  principal,
  onFailed,
  onClose,
}: {
  readonly principal: ListedPrincipal;
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const owners = [principal.user_id];
  const view = useInfiniteQuery(teamThingsQuery(api, owners));
  const directory = useQuery(membersQuery(api));
  return (
    <TeamThingsDialog
      subject={{ name: principal.display_name, owners, isOwn: false, told: 'administrators' }}
      view={view}
      directory={directory}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}

function PrincipalRow({
  principal,
  onLanded,
  onRefused,
  lineEnds,
}: {
  readonly principal: ListedPrincipal;
  readonly onLanded: (owed: string | null) => void;
  readonly onRefused: () => void;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const dialogs = useOpenDialog<{ readonly kind: 'team-things' }>();
  const { dialog } = dialogs;
  const [rolesNeeded, setRolesNeeded] = useState(false);
  const roles = useQuery({ ...rolesQuery(api), enabled: rolesNeeded });
  const name = principal.display_name;
  return (
    <TR>
      <TH scope="row">{name}</TH>
      <TD>
        <code>{principal.user_id}</code>
      </TD>
      <TD>
        <RoleBadge role={principal.role} />
      </TD>
      <TD>
        {principal.disabled ? (
          <Badge variant="warning">Disabled</Badge>
        ) : (
          <Badge variant="success">Active</Badge>
        )}
      </TD>
      <TD>{formatInstant(principal.created_at)}</TD>
      <TD>
        <div style={actionsStyle}>
          <Button
            type="button"
            onClick={() => {
              lineEnds.opened();
              dialogs.open({ kind: 'team-things' });
            }}
          >
            Team things…
          </Button>
          <PrincipalActionMenu
            subject={{
              userId: principal.user_id,
              name,
              disabled: principal.disabled,
              role: principal.role,
              isOwn: false,
            }}
            roles={roles}
            onRolesNeeded={setRolesNeeded}
            onLanded={onLanded}
            onRefused={onRefused}
            lineEnds={lineEnds}
          />
        </div>
        {dialog !== null ? (
          <PrincipalTeamThings
            key={dialogs.key}
            principal={principal}
            onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
            onClose={() => {
              dialogs.close(dialog);
            }}
          />
        ) : null}
      </TD>
    </TR>
  );
}

/** The header's create: the dialog over a `service`, with its roles read. */
function CreateServicePrincipal({
  onCreated,
  onOwed,
  onFailed,
  onClose,
}: {
  readonly onCreated: (principal: Principal) => void;
  readonly onOwed: (text: string) => void;
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const roles = useQuery(rolesQuery(api));
  return (
    <CreatePrincipalDialog
      title="Create a service principal"
      description="A service principal holds API keys and never signs in; its things are the deployment's."
      kind="service"
      roles={roles}
      onCreated={onCreated}
      onOwed={onOwed}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}

export interface ServicePrincipalsTabProps {
  /** The page's line of a write refused once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
  /** Told the server's text of an act that landed with its completion owed, and its row's reread. */
  readonly onOwed: OwedEnd;
}

export function ServicePrincipalsTab({ lineEnds, onOwed }: ServicePrincipalsTabProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const listing = useQuery(principalsQuery(api));
  const dialogs = useOpenDialog<{ readonly kind: 'create' }>();
  const { dialog } = dialogs;

  const readAgain = (): Promise<void> => queryClient.invalidateQueries({ queryKey: principalsKey });
  const onLanded = async (text: string | null): Promise<void> => {
    const fresh = readAgain();
    if (text !== null) onOwed(text, fresh);
    await fresh;
  };

  let body: ReactNode;
  if (listing.data === undefined) {
    body = listing.isError ? (
      <ErrorState message={errorMessage(listing.error)} onRetry={() => void listing.refetch()} />
    ) : (
      <TableFrame label="Service principals" columns={COLUMNS}>
        <TR>
          <TD colSpan={COLUMNS.length}>
            <Skeleton height={120} />
          </TD>
        </TR>
      </TableFrame>
    );
  } else {
    const rows = listing.data
      .filter((principal) => principal.kind === 'service')
      .sort((a, b) => a.display_name.localeCompare(b.display_name));
    body =
      rows.length === 0 ? (
        <EmptyState
          title="No service principals"
          description="Create one here, or when minting a key on the API keys tab."
        />
      ) : (
        <TableFrame label="Service principals" columns={COLUMNS}>
          {rows.map((principal) => (
            <PrincipalRow
              key={principal.user_id}
              principal={principal}
              onLanded={(text) => void onLanded(text)}
              onRefused={() => void readAgain()}
              lineEnds={lineEnds}
            />
          ))}
        </TableFrame>
      );
  }

  return (
    <Card>
      <div style={cardHeaderStyle}>
        <h3 style={headingStyle}>Service principals</h3>
        <Button
          type="button"
          variant="primary"
          onClick={() => {
            lineEnds.opened();
            dialogs.open({ kind: 'create' });
          }}
        >
          Create a service principal
        </Button>
      </div>
      <p className="tai-muted">
        A service principal holds API keys and never signs in; its things are the deployment&apos;s,
        and its notices reach every administrator on the Notifications page.
      </p>
      <FailedRefreshBoundary noun="service principals" reads={[listing]}>
        {body}
      </FailedRefreshBoundary>
      {dialog !== null ? (
        <CreateServicePrincipal
          key={dialogs.key}
          onCreated={(principal) => {
            dialogs.close(dialog);
            void readAgainAfterPrincipalCreated(queryClient, principal);
          }}
          onOwed={(text) => {
            dialogs.close(dialog);
            onOwed(text, readAgainAfterPrincipalCreated(queryClient, { kind: 'service' }));
          }}
          onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </Card>
  );
}
