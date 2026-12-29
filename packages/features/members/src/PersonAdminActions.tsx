/**
 * A people row's administrator actions: "Limits…" and, for a person who holds a principal,
 * "Team things…", each opening its dialog over the person, and, on a row the platform holds (no
 * accounts provider), the principal's own acts in the design system's `PrincipalActionMenu`. A
 * saved limits write shows "Limits saved" on the row for three seconds, and is read again by a
 * limits dialog opened since. The Team things dialog's
 * two reads and the menu's roles listing are made here, on the Studio's one query client. A write
 * refused once its dialog is gone is said on the page's line.
 */
import type { MemberRow } from '@tai42/api-client';
import {
  Button,
  membersQuery,
  ownsRecord,
  PrincipalActionMenu,
  readAgain,
  rolesQuery,
  TeamThingsDialog,
  teamThingsQuery,
  useApi,
  useCapabilities,
  useOpenDialog,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';

import { personLimitsKey } from './keys';
import { LimitsDialog } from './LimitsDialog';
import { personName } from './person-name';

const SAVED_NOTE_MS = 3000;

/** The "Team things…" dialog over a person's principals, with its two reads. */
function PersonTeamThings({
  name,
  owners,
  isOwn,
  onFailed,
  onClose,
}: {
  readonly name: string;
  readonly owners: readonly string[];
  readonly isOwn: boolean;
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const view = useInfiniteQuery(teamThingsQuery(api, owners));
  const directory = useQuery(membersQuery(api));
  return (
    <TeamThingsDialog
      subject={{ name, owners, isOwn, told: 'owner' }}
      view={view}
      directory={directory}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}

/**
 * A platform-held person's own acts, with the roles listing its "Change role…" shows. The row's
 * `id` is its one principal's id.
 */
function PersonPrincipalActs({
  member,
  isOwn,
  onLanded,
  onRefused,
  lineEnds,
}: {
  readonly member: MemberRow;
  readonly isOwn: boolean;
  readonly onLanded: (owed: string | null) => void;
  readonly onRefused: () => void;
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const api = useApi();
  const [rolesNeeded, setRolesNeeded] = useState(false);
  const roles = useQuery({ ...rolesQuery(api), enabled: rolesNeeded });
  return (
    <PrincipalActionMenu
      subject={{
        userId: member.id,
        name: personName(member),
        disabled: member.disabled,
        role: member.role,
        isOwn,
      }}
      roles={roles}
      onRolesNeeded={setRolesNeeded}
      onLanded={onLanded}
      onRefused={onRefused}
      lineEnds={lineEnds}
    />
  );
}

export function PersonAdminActions({
  member,
  onPrincipalActLanded,
  onPrincipalActRefused,
  lineEnds,
}: {
  readonly member: MemberRow;
  /**
   * A principal's own act on this row landed; `owed` is the server's text where its completion
   * is owed.
   */
  readonly onPrincipalActLanded: (owed: string | null) => void;
  /** A principal's own act on this row was refused; it may have landed all the same. */
  readonly onPrincipalActRefused: () => void;
  /** The page's line of a write refused once its dialog is gone. */
  readonly lineEnds: WriteLineEnds;
}): ReactNode {
  const { state } = useCapabilities();
  const queryClient = useQueryClient();
  const dialogs = useOpenDialog<{ readonly kind: 'limits' | 'team-things' }>();
  const { dialog } = dialogs;
  const open = (kind: 'limits' | 'team-things'): void => {
    lineEnds.opened();
    dialogs.open({ kind });
  };
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!saved) return undefined;
    const timer = setTimeout(() => {
      setSaved(false);
    }, SAVED_NOTE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [saved]);

  const name = personName(member);
  const owners = member.principals.map((principal) => principal.user_id);
  const isOwn = owners.some((owner) => ownsRecord(state, owner));
  const close = (): void => {
    if (dialog !== null) dialogs.close(dialog);
  };
  return (
    <>
      <Button
        type="button"
        onClick={() => {
          open('limits');
        }}
      >
        Limits…
      </Button>
      {owners.length > 0 ? (
        <Button
          type="button"
          onClick={() => {
            open('team-things');
          }}
        >
          Team things…
        </Button>
      ) : null}
      {member.provider_name === null ? (
        <PersonPrincipalActs
          member={member}
          isOwn={isOwn}
          onLanded={onPrincipalActLanded}
          onRefused={onPrincipalActRefused}
          lineEnds={lineEnds}
        />
      ) : null}
      {saved ? (
        <span role="status" className="tai-muted">
          Limits saved
        </span>
      ) : null}
      {dialog?.kind === 'limits' ? (
        <LimitsDialog
          key={dialogs.key}
          person={member.id}
          name={name}
          onSaved={() => {
            if (!dialogs.close(dialog)) void readAgain(queryClient, personLimitsKey(member.id));
            setSaved(true);
          }}
          onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
          onClose={close}
        />
      ) : null}
      {dialog?.kind === 'team-things' ? (
        <PersonTeamThings
          key={dialogs.key}
          name={name}
          owners={owners}
          isOwn={isOwn}
          onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
          onClose={close}
        />
      ) : null}
    </>
  );
}
