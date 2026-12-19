/**
 * The close's confirm. A plain close refused for a running or waiting turn or for open work is
 * the dialog's line, over the button that closes with force; any other refusal is the line alone.
 * The line stands until the next answer, so the pressed button keeps its place and its focus.
 */
import { isCloseRefusal } from '@tai42/api-client';
import { Button, ConfirmDialog, useFocusReturnOnLeave, WriteFailure } from '@tai42/studio-sdk';
import { type ReactNode, useRef, useState } from 'react';

type CloseWay = 'plain' | 'force';

function ForceButton({
  writing,
  disabled,
  onClick,
}: {
  readonly writing: boolean;
  readonly disabled: boolean;
  readonly onClick: () => void;
}): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <div ref={root}>
      <Button
        type="button"
        variant="danger"
        disabled={disabled}
        pending={writing}
        pendingLabel="Closing"
        onClick={onClick}
      >
        Close with force
      </Button>
    </div>
  );
}

export interface CloseDialogProps {
  /** Rejects with its refusal; its caller closes the dialog once it is done. */
  readonly write: (force: boolean) => Promise<void>;
  /** A close's outcome is awaited: neither button sends another. */
  readonly closePending: boolean;
  readonly onClose: () => void;
}

export function CloseDialog({ write, closePending, onClose }: CloseDialogProps): ReactNode {
  const [writing, setWriting] = useState<CloseWay | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const held = closePending || writing !== null;

  const send = async (way: CloseWay): Promise<void> => {
    setWriting(way);
    try {
      await write(way === 'force');
    } catch (error) {
      setRefusal(error);
    } finally {
      setWriting(null);
    }
  };

  return (
    <ConfirmDialog
      title="Close session"
      confirmLabel="Close session"
      pendingLabel="Closing"
      cancelLabel="Keep it"
      isPending={writing === 'plain'}
      confirmDisabled={held}
      onConfirm={() => void send('plain')}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Close this session? Its workspace and files are removed. The history stays readable until
        the retention removes it.
      </p>
      {refusal === null ? null : <WriteFailure error={refusal} scope="close session" />}
      {isCloseRefusal(refusal) ? (
        <ForceButton
          writing={writing === 'force'}
          disabled={held}
          onClick={() => void send('force')}
        />
      ) : null}
    </ConfirmDialog>
  );
}
