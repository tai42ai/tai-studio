/**
 * `TeamThingActDialog` — the confirm of one act on a team thing: "Transfer <name>" with the
 * {@link PersonPicker}, "Disable <name>" or "Enable <name>", each with its line. The host
 * runs the act and shows its outcome under the table; the confirm holds the act's pending
 * state and closes once it has ended.
 */
import type { TeamThing } from '@tai42/api-client';
import { type ReactNode, useState } from 'react';

import { ConfirmDialog } from './confirm-dialog';
import { type DirectoryRead, PersonPicker } from './person-picker';
import {
  disableLine,
  enableLine,
  type TeamThingAct,
  type TeamThingsSubject,
  transferLine,
} from './team-things';

export interface TeamThingActDialogProps {
  readonly act: TeamThingAct;
  readonly row: TeamThing;
  /** Who is told of a transfer. */
  readonly told: TeamThingsSubject['told'];
  /** The directory the transfer's picker shows. */
  readonly directory: DirectoryRead;
  /** Runs the act, resolving once it has landed or been refused; a transfer names the person's
   *  principal it goes to. */
  readonly onConfirm: (to: string) => Promise<void>;
  readonly onClose: () => void;
}

const ACT_WORDS: Record<TeamThingAct, { readonly verb: string; readonly pending: string }> = {
  transfer: { verb: 'Transfer', pending: 'Transferring' },
  disable: { verb: 'Disable', pending: 'Disabling' },
  enable: { verb: 'Enable', pending: 'Enabling' },
};

export function TeamThingActDialog({
  act,
  row,
  told,
  directory,
  onConfirm,
  onClose,
}: TeamThingActDialogProps): ReactNode {
  const [to, setTo] = useState('');
  const [isPending, setIsPending] = useState(false);
  const words = ACT_WORDS[act];
  return (
    <ConfirmDialog
      title={`${words.verb} ${row.name}`}
      refreshNoun="people"
      refreshReads={act === 'transfer' ? [directory] : undefined}
      confirmLabel={words.verb}
      pendingLabel={words.pending}
      confirmVariant={act === 'disable' ? 'danger' : 'primary'}
      confirmDisabled={act === 'transfer' && to === ''}
      isPending={isPending}
      onConfirm={() => {
        setIsPending(true);
        void onConfirm(to).then(onClose);
      }}
      onClose={onClose}
    >
      {act === 'transfer' ? (
        <>
          <PersonPicker directory={directory} value={to} onChange={setTo} disabled={isPending} />
          <p>{transferLine(row.kind, told)}</p>
        </>
      ) : (
        <p>{act === 'disable' ? disableLine(row.name) : enableLine(row.name)}</p>
      )}
    </ConfirmDialog>
  );
}
