/**
 * The Settings "Service principals" tab: the deployment's principals no person is behind,
 * one row per `kind: service` principal of the shared principals listing, in display-name
 * order. Each row opens its "Team things…" dialog and carries the principal's own acts; the
 * header creates one. A landed act or create reads the listing again.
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
  OwedCompletionLine,
  PrincipalActionMenu,
  principalsKey,
  principalsQuery,
  readAgainAfterPrincipalCreated,
  RoleBadge,
  rolesQuery,
  ScrollRegion,
  Skeleton,
  Table,
  TBody,
  TD,
  TeamThingsDialog,
  teamThingsQuery,
  TH,
  THead,
  TR,
  useApi,
  useOpenDialog,
} from '@tai42/studio-sdk';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { type CSSProperties, type ReactNode, useState } from 'react';

const cardHeaderStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 'var(--tai-space-3)',
};

const headingStyle: CSSProperties = { margin: 0, fontSize: 'var(--tai-text-lg)' };

const actionsStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--tai-space-2)',
};

const COLUMNS = ['Name', 'ID', 'Role', 'Status', 'Created', 'Actions'] as const;

/** The table's frame: its column headers over `children`. */
function PrincipalsFrame({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <ScrollRegion label="Service principals">
      <Table>
        <THead>
          <TR>
            {COLUMNS.map((column) => (
              <TH key={column}>{column}</TH>
            ))}
          </TR>
        </THead>
        <TBody>{children}</TBody>
      </Table>
    </ScrollRegion>
  );
}

/** The "Team things…" dialog over one service principal, with its two reads. */
function PrincipalTeamThings({
  principal,
  onClose,
}: {
  readonly principal: ListedPrincipal;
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
      onClose={onClose}
    />
  );
}

function PrincipalRow({
  principal,
  onLanded,
}: {
  readonly principal: ListedPrincipal;
  readonly onLanded: (owed: string | null) => void;
}): ReactNode {
  const api = useApi();
  const [teamThings, setTeamThings] = useState(false);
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
              setTeamThings(true);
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
          />
        </div>
        {teamThings ? (
          <PrincipalTeamThings
            principal={principal}
            onClose={() => {
              setTeamThings(false);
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
  onClose,
}: {
  readonly onCreated: (principal: Principal) => void;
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
      onClose={onClose}
    />
  );
}

export function ServicePrincipalsTab(): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const listing = useQuery(principalsQuery(api));
  const dialogs = useOpenDialog<{ readonly kind: 'create' }>();
  const { dialog } = dialogs;
  const [owed, setOwed] = useState<string | null>(null);

  const readAgain = (): Promise<void> => queryClient.invalidateQueries({ queryKey: principalsKey });
  const onLanded = async (text: string | null): Promise<void> => {
    await readAgain();
    setOwed(text);
  };

  let body: ReactNode;
  if (listing.data === undefined) {
    body = listing.isError ? (
      <ErrorState message={errorMessage(listing.error)} onRetry={() => void listing.refetch()} />
    ) : (
      <PrincipalsFrame>
        <TR>
          <TD colSpan={COLUMNS.length}>
            <Skeleton height={120} />
          </TD>
        </TR>
      </PrincipalsFrame>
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
        <PrincipalsFrame>
          {rows.map((principal) => (
            <PrincipalRow
              key={principal.user_id}
              principal={principal}
              onLanded={(text) => void onLanded(text)}
            />
          ))}
        </PrincipalsFrame>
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
      {owed === null ? null : (
        <OwedCompletionLine
          text={owed}
          onDismiss={() => {
            setOwed(null);
          }}
        />
      )}
      {dialog !== null ? (
        <CreateServicePrincipal
          key={dialogs.key}
          onCreated={(principal) => {
            dialogs.close(dialog);
            void readAgainAfterPrincipalCreated(queryClient, principal);
          }}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </Card>
  );
}
