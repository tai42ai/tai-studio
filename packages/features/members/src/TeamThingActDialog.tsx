/**
 * The confirm of one act on a team thing: "Transfer <name>" with the person picker,
 * "Disable <name>" or "Enable <name>", each with its line. The host runs the act and
 * shows its outcome under the table.
 */
import type { TeamThing } from '@tai42/api-client';
import { ConfirmDialog } from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { PersonPicker } from './PersonPicker';
import { disableLine, enableLine, type TeamThingAct, transferLine } from './team-things';

export interface TeamThingActDialogProps {
  readonly act: TeamThingAct;
  readonly row: TeamThing;
  readonly isPending: boolean;
  /** Runs the act; a transfer names the person's principal it goes to. */
  readonly onConfirm: (to: string) => void;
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
  isPending,
  onConfirm,
  onClose,
}: TeamThingActDialogProps): ReactNode {
  const [to, setTo] = useState('');
  const words = ACT_WORDS[act];
  return (
    <ConfirmDialog
      title={`${words.verb} ${row.name}`}
      refreshNoun="people"
      confirmLabel={words.verb}
      pendingLabel={words.pending}
      confirmVariant={act === 'disable' ? 'danger' : 'primary'}
      confirmDisabled={act === 'transfer' && to === ''}
      isPending={isPending}
      onConfirm={() => {
        onConfirm(to);
      }}
      onClose={onClose}
    >
      {act === 'transfer' ? (
        <>
          <PersonPicker value={to} onChange={setTo} disabled={isPending} />
          <p>{transferLine(row.kind)}</p>
        </>
      ) : (
        <p>{act === 'disable' ? disableLine(row.name) : enableLine(row.name)}</p>
      )}
    </ConfirmDialog>
  );
}
