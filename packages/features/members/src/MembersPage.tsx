/**
 * The `/members` feature page: a generic view of every person — the people every accounts
 * provider owns, then the persons added by hand, whose accounts the platform holds — and
 * the invitations the providers hold, aggregated and platform-joined server-side by
 * `GET /api/auth/members` into one directory, plus the member-admin actions each provider
 * DECLARES (`GET /api/auth/member-actions`).
 *
 * Everything action-related is driven by the opaque declarations: page-scoped actions
 * render as header buttons, member-/invite-row actions render per row by joining the
 * row's `action_keys` to the catalog by key, and an action's input form and result
 * view come from its declared JSON schemas. The page hard-codes no provider, no route,
 * and no action — only opaque keys and handles, generic scopes, and the platform-joined
 * principal state. The provider name it shows — beside each page action, and in each
 * people and invitation row's Source column — is the display name the owning provider
 * declares, or "Platform" on a row the platform holds, which carries the principal's own acts.
 *
 * The view's opening reads are a state machine — loading → `<Skeleton>`, error →
 * `<ErrorState>` (loud, always visible; a 401/403 is not special-cased), empty →
 * `<EmptyState>` — over BOTH reads, so a failed request is never a silent empty render and a
 * missing catalog never silently drops the actions; a failed re-read keeps the rows shown
 * under the screen's refresh notice. A person's status is the platform-joined `disabled`
 * (True only when every principal is disabled); a row with a mix of enabled and
 * disabled principals reads active and shows that it is partially disabled. A person's
 * role is the one role every principal holds; principals holding different roles read
 * `Mixed roles` with each principal's own role. A write refused once its dialog is gone is
 * said under the page's header.
 */
import type { InviteRow, MemberActionDescriptor, MemberRow, Principal } from '@tai42/api-client';
import {
  Badge,
  badgeTriggerStyle,
  Button,
  Card,
  CreatePrincipalDialog,
  EmptyState,
  errorMessage,
  ErrorState,
  FailedRefreshBoundary,
  formatInstant,
  membersKey,
  membersQuery,
  NO_ROLE_LABEL,
  OwedCompletionLine,
  PageHeader,
  type PageProps,
  readAgainAfterPrincipalCreated,
  RoleBadge,
  rolesQuery,
  ScrollRegion,
  Skeleton,
  Stack,
  Table,
  TBody,
  TD,
  TH,
  THead,
  Tooltip,
  TR,
  useApi,
  useOpenDialog,
  useWriteLine,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CSSProperties, ReactNode } from 'react';
import { useState } from 'react';

import { ActionDialog } from './ActionDialog';
import { memberActionsKey } from './keys';
import { catalogByKey, pageActions, rowActions } from './member-actions';
import { personName } from './person-name';
import { PersonAdminActions } from './PersonAdminActions';

/** An action the operator picked to run, with the row it targets (`null` for a page action). */
interface ActiveAction {
  readonly descriptor: MemberActionDescriptor;
  readonly targetHandle: string | null;
}

/** A row's applicable actions resolved from the catalog, each wired to run on click. */
type OnInvoke = (descriptor: MemberActionDescriptor, targetHandle: string | null) => void;

const sectionHeadingStyle: CSSProperties = {
  margin: 0,
  fontSize: 'var(--tai-text-lg)',
};

const sectionBodyStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-4)',
};

const actionsCellStyle: CSSProperties = {
  display: 'flex',
  gap: 'var(--tai-space-2)',
  justifyContent: 'flex-end',
  flexWrap: 'wrap',
};

const statusCellStyle: CSSProperties = {
  display: 'inline-flex',
  gap: 'var(--tai-space-2)',
  alignItems: 'center',
  flexWrap: 'wrap',
};

const pageActionsStyle: CSSProperties = {
  display: 'flex',
  gap: 'var(--tai-space-2)',
  flexWrap: 'wrap',
};

const MIXED_ROLES_LABEL = 'Mixed roles';
const MIXED_ROLES_REPAIR = 'Give every login of this person the same role.';

/** The Source column of a row the platform holds: no accounts provider names it. */
const PLATFORM_SOURCE = 'Platform';

const tooltipLinesStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-1)',
};

/**
 * A member's role from the platform-joined principals. Logins holding different roles
 * (a name and another name, or a name and none) read `Mixed roles` as a warning, with a
 * tooltip listing each login's own role and the repair; otherwise the row's one role
 * renders as {@link RoleBadge}. A person with no principal holds no role at all: a dash.
 */
function MemberRoleBadge({ row }: { readonly row: MemberRow }): ReactNode {
  if (row.principals.length === 0) return '—';
  const distinct = new Set(row.principals.map((principal) => principal.role));
  if (distinct.size <= 1) {
    return <RoleBadge role={row.role} />;
  }
  const content = (
    <span style={tooltipLinesStyle}>
      {row.principals.map((principal) => (
        <span
          key={principal.user_id}
        >{`${principal.user_id} — ${principal.role ?? NO_ROLE_LABEL}`}</span>
      ))}
      <span>{MIXED_ROLES_REPAIR}</span>
    </span>
  );
  return (
    <Tooltip content={content}>
      <button type="button" style={badgeTriggerStyle} data-testid="mixed-roles-badge">
        <Badge variant="warning">{MIXED_ROLES_LABEL}</Badge>
      </button>
    </Tooltip>
  );
}

/**
 * A member's status: `disabled` is the platform-joined truth (True only when EVERY
 * principal the person holds is disabled). A person with some-but-not-all principals
 * disabled still reads active — they can still sign in — and shows that it is partially
 * disabled, so the per-principal truth is never collapsed away. A person with no principal
 * was not disabled by anyone: they read as one who cannot sign in.
 */
function StatusCell({ row }: { readonly row: MemberRow }): ReactNode {
  if (row.principals.length === 0) {
    return <Badge variant="warning">Cannot sign in</Badge>;
  }
  if (row.disabled) {
    return <Badge variant="warning">Disabled</Badge>;
  }
  const partiallyDisabled = row.principals.some((principal) => principal.disabled);
  return (
    <span style={statusCellStyle}>
      <Badge variant="success">Active</Badge>
      {partiallyDisabled ? <Badge variant="warning">Partially disabled</Badge> : null}
    </span>
  );
}

/** One row's applicable actions as a button group, each running on click, after the row's own `leading` actions. */
function RowActionButtons({
  label,
  actions,
  targetHandle,
  onInvoke,
  leading,
}: {
  readonly label: string;
  readonly actions: readonly MemberActionDescriptor[];
  readonly targetHandle: string | null;
  readonly onInvoke: OnInvoke;
  readonly leading?: ReactNode;
}): ReactNode {
  return (
    <div style={actionsCellStyle} role="group" aria-label={label}>
      {leading}
      {actions.map((descriptor) => (
        <Button
          key={descriptor.key}
          type="button"
          variant={descriptor.destructive ? 'ghost' : 'secondary'}
          onClick={() => {
            onInvoke(descriptor, targetHandle);
          }}
        >
          {descriptor.label}
        </Button>
      ))}
    </div>
  );
}

/**
 * The people table: one row per person of the directory, with the owning provider's
 * declared name, or "Platform", in the Source column. Each row leads its actions with the
 * person's "Limits…" and "Team things…"; a member's row then carries its provider's
 * actions, a row the platform holds the principal's own acts.
 */
function PeopleTable({
  members,
  byKey,
  onInvoke,
  onPrincipalActLanded,
  lineEnds,
}: {
  readonly members: readonly MemberRow[];
  readonly byKey: ReadonlyMap<string, MemberActionDescriptor>;
  readonly onInvoke: OnInvoke;
  readonly onPrincipalActLanded: (owed: string | null) => void;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  if (members.length === 0) {
    return <EmptyState title="No people yet" description="No person has been added yet." />;
  }
  const rows = members.map((member) => ({
    member,
    actions: rowActions(byKey, member.action_keys, 'member_row'),
  }));
  return (
    <ScrollRegion label="People">
      <Table data-testid="members-table">
        <THead>
          <TR>
            <TH>Person</TH>
            <TH>Source</TH>
            <TH>Role</TH>
            <TH>Status</TH>
            <TH>Created</TH>
            <TH>Actions</TH>
          </TR>
        </THead>
        <TBody>
          {rows.map(({ member, actions }) => (
            <TR key={member.id} data-testid="member-row">
              {member.email === null ? (
                <TH scope="row" title={member.id}>
                  {personName(member)}
                </TH>
              ) : (
                <TH scope="row">{member.email}</TH>
              )}
              <TD>{member.provider_name ?? PLATFORM_SOURCE}</TD>
              <TD>
                <MemberRoleBadge row={member} />
              </TD>
              <TD>
                <StatusCell row={member} />
              </TD>
              <TD>{formatInstant(member.created_at)}</TD>
              <TD>
                <RowActionButtons
                  label={`Actions for ${personName(member)}`}
                  actions={actions}
                  targetHandle={member.handle}
                  onInvoke={onInvoke}
                  leading={
                    <PersonAdminActions
                      member={member}
                      onPrincipalActLanded={onPrincipalActLanded}
                      lineEnds={lineEnds}
                    />
                  }
                />
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}

/**
 * The invitations table: one row per outstanding invitation a provider holds, with
 * the owning provider's declared name in the Source column.
 */
function InvitesTable({
  invites,
  byKey,
  onInvoke,
}: {
  readonly invites: readonly InviteRow[];
  readonly byKey: ReadonlyMap<string, MemberActionDescriptor>;
  readonly onInvoke: OnInvoke;
}): ReactNode {
  if (invites.length === 0) {
    return (
      <EmptyState
        title="No pending invitations"
        description="Outstanding invitations appear here until they are accepted or cancelled."
      />
    );
  }
  const rows = invites.map((invite) => ({
    invite,
    actions: rowActions(byKey, invite.action_keys, 'invite_row'),
  }));
  const showActions = rows.some((row) => row.actions.length > 0);
  return (
    <ScrollRegion label="Pending invitations">
      <Table data-testid="invites-table">
        <THead>
          <TR>
            <TH>Email</TH>
            <TH>Source</TH>
            <TH>Role</TH>
            <TH>Invited</TH>
            <TH>Expires</TH>
            {showActions ? <TH>Actions</TH> : null}
          </TR>
        </THead>
        <TBody>
          {rows.map(({ invite, actions }) => (
            <TR key={invite.id} data-testid="invite-row">
              <TH scope="row">{invite.email}</TH>
              <TD>{invite.provider_name}</TD>
              <TD>
                <RoleBadge role={invite.role} />
              </TD>
              <TD>{formatInstant(invite.created_at)}</TD>
              <TD>{formatInstant(invite.expires_at)}</TD>
              {showActions ? (
                <TD>
                  <RowActionButtons
                    label={`Actions for ${invite.email}`}
                    actions={actions}
                    targetHandle={invite.handle}
                    onInvoke={onInvoke}
                  />
                </TD>
              ) : null}
            </TR>
          ))}
        </TBody>
      </Table>
    </ScrollRegion>
  );
}

/** The header's actions: "Add a person", then, once the catalog is read, each page-scoped action. */
function PageActionButtons({
  descriptors,
  onAddPerson,
  onInvoke,
}: {
  readonly descriptors: readonly MemberActionDescriptor[] | undefined;
  readonly onAddPerson: () => void;
  readonly onInvoke: OnInvoke;
}): ReactNode {
  const addPerson = (
    <Button type="button" variant="primary" onClick={onAddPerson}>
      Add a person
    </Button>
  );
  if (descriptors === undefined) return addPerson;
  return (
    <div style={pageActionsStyle} role="group" aria-label="Member actions">
      {addPerson}
      {descriptors.map((descriptor) => (
        <Button
          key={descriptor.key}
          type="button"
          variant={descriptor.destructive ? 'danger' : 'primary'}
          onClick={() => {
            onInvoke(descriptor, null);
          }}
        >
          {descriptor.label} <Badge variant="neutral">{descriptor.provider_name}</Badge>
        </Button>
      ))}
    </div>
  );
}

/** The header's "Add a person": the create dialog over a `human`, with its roles read. */
function AddPersonDialog({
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
      title="Add a person"
      description="A person added here has a principal and a role before any sign-in: how they sign in is their accounts provider's; their API keys are minted on the API keys tab."
      kind="human"
      roles={roles}
      onCreated={onCreated}
      onOwed={onOwed}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}

/**
 * The members page. The `members` route carries no search parameters
 * ({@link PageProps}'s `search` is the empty object here), so the component declares
 * the shell's `PageProps<'members'>` contract for its call site but reads nothing from it.
 */
export const MembersPage: (props: PageProps<'members'>) => ReactNode = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  const listing = useQuery(membersQuery(api));
  const catalog = useQuery({
    queryKey: memberActionsKey,
    queryFn: ({ signal }) => api.listMemberActions(signal),
  });
  const [active, setActive] = useState<ActiveAction | null>(null);
  const adding = useOpenDialog<{ readonly kind: 'add' }>();
  const { dialog: addDialog } = adding;
  const [owed, setOwed] = useState<string | null>(null);
  const { ends: lineEnds, line: refusalLine } = useWriteLine(null);

  const onInvoke: OnInvoke = (descriptor, targetHandle) => {
    lineEnds.opened();
    setActive({ descriptor, targetHandle });
  };
  const onCompleted = (): void => {
    void queryClient.invalidateQueries({ queryKey: membersKey });
    void queryClient.invalidateQueries({ queryKey: memberActionsKey });
  };
  const onPrincipalActLanded = async (text: string | null): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: membersKey });
    // An act that owes nothing leaves an earlier act's owed text standing.
    if (text !== null) setOwed(text);
  };
  const retry = (): void => {
    void listing.refetch();
    void catalog.refetch();
  };

  const onAddPerson = (): void => {
    lineEnds.opened();
    adding.open({ kind: 'add' });
  };
  const owedLine = (
    <OwedCompletionLine
      text={owed}
      onDismiss={() => {
        setOwed(null);
      }}
    />
  );
  let pageDescriptors: readonly MemberActionDescriptor[] | undefined;
  let body: ReactNode;
  // Both reads gate the page together: the directory carries the rows, the catalog
  // carries the actions those rows reference — a failure of either is loud, never a
  // page that renders rows with its actions silently missing.
  if (listing.data === undefined || catalog.data === undefined) {
    body =
      listing.isError || catalog.isError ? (
        <Card>
          <ErrorState message={errorMessage(listing.error ?? catalog.error)} onRetry={retry} />
        </Card>
      ) : (
        <Card>
          <Skeleton height={160} />
        </Card>
      );
  } else {
    const byKey = catalogByKey(catalog.data);
    pageDescriptors = pageActions(catalog.data);

    if (listing.data.members.length === 0 && listing.data.invites.length === 0) {
      body = (
        <Card>
          <div style={sectionBodyStyle}>
            <EmptyState
              title="No people yet"
              description="People — an accounts provider's members and the persons added by hand — and outstanding invitations appear here."
            />
            {owedLine}
          </div>
        </Card>
      );
    } else {
      body = (
        <Stack gap={6}>
          <Card>
            <div style={sectionBodyStyle}>
              <h2 style={sectionHeadingStyle}>People</h2>
              <PeopleTable
                members={listing.data.members}
                byKey={byKey}
                onInvoke={onInvoke}
                onPrincipalActLanded={(text) => void onPrincipalActLanded(text)}
                lineEnds={lineEnds}
              />
              {owedLine}
            </div>
          </Card>
          <Card>
            <div style={sectionBodyStyle}>
              <h2 style={sectionHeadingStyle}>Pending invitations</h2>
              <InvitesTable invites={listing.data.invites} byKey={byKey} onInvoke={onInvoke} />
            </div>
          </Card>
        </Stack>
      );
    }
  }

  return (
    <Stack gap={6}>
      <PageHeader
        eyebrow="Administration"
        title="Members"
        actions={
          <PageActionButtons
            descriptors={pageDescriptors}
            onAddPerson={onAddPerson}
            onInvoke={onInvoke}
          />
        }
      />
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      <FailedRefreshBoundary noun="members" reads={[listing, catalog]}>
        {body}
      </FailedRefreshBoundary>
      {active !== null ? (
        <ActionDialog
          descriptor={active.descriptor}
          targetHandle={active.targetHandle}
          onClose={() => {
            setActive(null);
          }}
          onCompleted={onCompleted}
          onOwed={(text) => {
            setActive(null);
            void queryClient.invalidateQueries({ queryKey: memberActionsKey });
            void onPrincipalActLanded(text);
          }}
        />
      ) : null}
      {addDialog !== null ? (
        <AddPersonDialog
          key={adding.key}
          onCreated={(principal) => {
            adding.close(addDialog);
            void readAgainAfterPrincipalCreated(queryClient, principal);
          }}
          onOwed={(text) => {
            adding.close(addDialog);
            void readAgainAfterPrincipalCreated(queryClient, { kind: 'human' }).then(() => {
              setOwed(text);
            });
          }}
          onFailed={adding.failureOfDialogAct(addDialog, lineEnds.failed)}
          onClose={() => {
            adding.close(addDialog);
          }}
        />
      ) : null}
    </Stack>
  );
};
