/** The one open dialog of a session's acts. */
import type { AgentTemplateVersion, schemas } from '@tai42/api-client';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { CloseDialog } from './CloseDialog';
import { ConfirmAct } from './ConfirmAct';
import { forkWindowLine } from './fork-window';
import { MoveDialog } from './MoveDialog';
import type { OpenActDialog, SessionActs } from './use-session-acts';

export interface ActDialogsProps {
  readonly session: schemas.Session;
  readonly versions: UseQueryResult<AgentTemplateVersion[]>;
  readonly acts: SessionActs;
}

function forkBody(session: schemas.Session, turn: number | undefined): string {
  const question =
    turn === undefined
      ? `Open a new session of ${session.agent} from this conversation as it stands? ` +
        'It starts with the whole conversation and a copy of this workspace.'
      : `Open a new session of ${session.agent} from before turn ${String(turn)}? ` +
        'It starts with this conversation up to that point and a copy of this workspace.';
  const body = `${question} This session is not changed.`;
  const window = forkWindowLine(session);
  return window === null ? body : `${body} ${window}`;
}

function ActDialogView({
  session,
  versions,
  acts,
  open: { dialog, writes, onClose },
}: ActDialogsProps & { readonly open: OpenActDialog }): ReactNode {
  switch (dialog.kind) {
    case 'fork':
      return (
        <ConfirmAct
          title="Fork session"
          confirmLabel="Fork"
          pendingLabel="Forking"
          confirmVariant="primary"
          scope="fork session"
          write={() => writes.fork(dialog.turn)}
          onClose={onClose}
        >
          {forkBody(session, dialog.turn)}
        </ConfirmAct>
      );
    case 'rewind':
      return (
        <ConfirmAct
          title="Rewind session"
          confirmLabel="Rewind"
          pendingLabel="Rewinding"
          cancelLabel="Keep going"
          scope="rewind session"
          write={() => writes.rewind(dialog.turn)}
          onClose={onClose}
        >
          Rewind to before turn {dialog.turn}? The turns from it on leave the conversation and stay
          in the history. The files go back to that point where the agent&apos;s checkpointing is
          on; otherwise they stay as they are.
        </ConfirmAct>
      );
    case 'close':
      return (
        <CloseDialog
          write={writes.close}
          closePending={acts.pending.close !== undefined}
          onClose={onClose}
        />
      );
    case 'move':
      return (
        <MoveDialog
          sessionOn={session.agent_version}
          versions={versions.data ?? []}
          read={versions}
          write={writes.move}
          onClose={onClose}
        />
      );
  }
}

export function ActDialogs(props: ActDialogsProps): ReactNode {
  const { open } = props.acts;
  return open === null ? null : <ActDialogView key={open.key} {...props} open={open} />;
}
