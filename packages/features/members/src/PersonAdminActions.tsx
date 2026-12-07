/**
 * A people row's two administrator actions, "Limits…" and "Team things…", each
 * opening its dialog over the person; a saved limits write shows "Limits saved" on
 * the row for three seconds.
 */
import type { MemberRow } from '@tai42/api-client';
import { Button, ownsRecord, useCapabilities } from '@tai42/studio-sdk';
import { type ReactNode, useEffect, useState } from 'react';

import { LimitsDialog } from './LimitsDialog';
import { TeamThingsDialog } from './TeamThingsDialog';

const SAVED_NOTE_MS = 3000;

export function PersonAdminActions({ member }: { readonly member: MemberRow }): ReactNode {
  const { state } = useCapabilities();
  const [open, setOpen] = useState<'limits' | 'team-things' | null>(null);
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

  const owners = member.principals.map((principal) => principal.user_id);
  const close = (): void => {
    setOpen(null);
  };
  return (
    <>
      <Button
        type="button"
        onClick={() => {
          setOpen('limits');
        }}
      >
        Limits…
      </Button>
      <Button
        type="button"
        onClick={() => {
          setOpen('team-things');
        }}
      >
        Team things…
      </Button>
      {saved ? (
        <span role="status" className="tai-muted">
          Limits saved
        </span>
      ) : null}
      {open === 'limits' ? (
        <LimitsDialog
          person={member.id}
          name={member.email}
          onSaved={() => {
            setOpen(null);
            setSaved(true);
          }}
          onClose={close}
        />
      ) : null}
      {open === 'team-things' ? (
        <TeamThingsDialog
          subject={{
            name: member.email,
            owners,
            isOwn: owners.some((owner) => ownsRecord(state, owner)),
          }}
          onClose={close}
        />
      ) : null}
    </>
  );
}
