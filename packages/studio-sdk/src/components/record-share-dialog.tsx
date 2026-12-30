/**
 * `RecordShareDialog` — the share dialog of an owned record, run over the share and
 * unshare acts its host hands it and the deployment's principals; the host names the record
 * and what to reload after a write. The choice of everyone is refused where the session may
 * not share with everyone. A write that answered an error may still have landed, so
 * the reload follows every write. The dialog keeps each write's in-flight state and refusal,
 * closes once a landed write's reload ends, and keeps a refused write's text in the dialog
 * while it is open; the host's `onFailed` is told every refusal, for its own seat once the
 * dialog is gone. Mount it only while open.
 */
import type { ShareAudience } from '@tai42/api-client';
import { type ReactNode, useState } from 'react';

import { useEveryoneRefusal } from '../hooks/useEveryoneRefusal';
import { usePrincipalsRead } from '../hooks/usePrincipalsRead';
import type { SharedWith } from './ownership-badges';
import { ShareDialog, type ShareWriteState } from './share-dialog';
import type { WriteFailureProps } from './write-failure';

/** A share or unshare the server refused, `error` its rejected value. */
export interface ShareRefusal {
  readonly write: 'share' | 'unshare';
  readonly error: unknown;
}

/** The page line of `refusal`, naming the write and `record` (its kind and name). */
export function shareRefusalLine(
  refusal: ShareRefusal,
  record: string,
): Required<WriteFailureProps> {
  return { error: refusal.error, scope: refusal.write, about: `${refusal.write} ${record}` };
}

export interface RecordShareDialogProps {
  readonly name: string;
  readonly sharedWith: SharedWith;
  /** The kind's own first sentence of the copy, where it has one. */
  readonly lead?: string;
  /** The record's share act, sharing it with `audience`. */
  readonly share: (audience: ShareAudience) => Promise<unknown>;
  /** The record's unshare act. */
  readonly unshare: () => Promise<unknown>;
  /** Reloads the reads a landed write changes; run after every write, one that answered an error included. */
  readonly onLanded: () => Promise<unknown>;
  readonly onFailed: (refusal: ShareRefusal) => void;
  readonly onClose: () => void;
}

const IDLE: ShareWriteState = { isPending: false, failure: null };
const PENDING: ShareWriteState = { isPending: true, failure: null };

export function RecordShareDialog({
  name,
  sharedWith,
  lead,
  share,
  unshare,
  onLanded,
  onFailed,
  onClose,
}: RecordShareDialogProps): ReactNode {
  const principals = usePrincipalsRead();
  const everyoneRefusal = useEveryoneRefusal();
  const [shareWrite, setShareWrite] = useState<ShareWriteState>(IDLE);
  const [unshareWrite, setUnshareWrite] = useState<ShareWriteState>(IDLE);

  const run = async (
    which: 'share' | 'unshare',
    write: () => Promise<unknown>,
    setOwn: (state: ShareWriteState) => void,
    setOther: (state: ShareWriteState) => void,
  ): Promise<void> => {
    setOther(IDLE);
    setOwn(PENDING);
    try {
      try {
        await write();
      } finally {
        await onLanded();
      }
    } catch (failure) {
      setOwn({ isPending: false, failure });
      onFailed({ write: which, error: failure });
      return;
    }
    onClose();
  };

  return (
    <ShareDialog
      name={name}
      sharedWith={sharedWith}
      {...(lead === undefined ? {} : { lead })}
      {...(everyoneRefusal === undefined ? {} : { everyoneRefusal })}
      principals={principals}
      shareWrite={shareWrite}
      unshareWrite={unshareWrite}
      onShare={(audience) => {
        void run('share', () => share(audience), setShareWrite, setUnshareWrite);
      }}
      onUnshare={() => {
        void run('unshare', unshare, setUnshareWrite, setShareWrite);
      }}
      onClose={onClose}
    />
  );
}
