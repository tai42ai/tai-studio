/**
 * `RecordShareDialog` — the share dialog of an owned record, run over its kind's share
 * and unshare acts and the deployment's principals; the host names the record and what
 * to reload when a write lands. The dialog keeps each write's in-flight state and
 * refusal, closes once a landed write's reload ends, and keeps a refused write's text in
 * the dialog while it is open; the host's `onFailed` is told every refusal, for its own seat
 * once the dialog is gone. Mount it only while open.
 */
import type { ShareableKind } from '@tai42/api-client';
import { type ReactNode, useState } from 'react';

import { useApi } from '../hooks/useApi';
import { usePrincipalsRead } from '../hooks/usePrincipalsRead';
import type { SharedWith } from './ownership-badges';
import { ShareDialog, type ShareWriteState } from './share-dialog';
import type { WriteFailureProps } from './write-failure';

/** A share or unshare the server refused, `error` its rejected value. */
export interface ShareRefusal {
  readonly write: 'share' | 'unshare';
  readonly error: unknown;
}

/** A page's ends of a share dialog it hosts: its opening, and a refusal's line for its seat. */
export interface ShareEnds {
  readonly opened: () => void;
  readonly failed: (line: WriteFailureProps) => void;
}

/** The page line of `refusal`, naming the write and `record` (its kind and name). */
export function shareRefusalLine(
  refusal: ShareRefusal,
  record: string,
): Required<WriteFailureProps> {
  return { error: refusal.error, scope: refusal.write, about: `${refusal.write} ${record}` };
}

export interface RecordShareDialogProps {
  readonly kind: ShareableKind;
  readonly name: string;
  readonly sharedWith: SharedWith;
  /** The kind's own first sentence of the copy, where it has one. */
  readonly lead?: string;
  /** The reads a landed write changes, reloaded before the dialog closes. */
  readonly onLanded: () => Promise<unknown>;
  readonly onFailed: (refusal: ShareRefusal) => void;
  readonly onClose: () => void;
}

const IDLE: ShareWriteState = { isPending: false, failure: null };
const PENDING: ShareWriteState = { isPending: true, failure: null };

export function RecordShareDialog({
  kind,
  name,
  sharedWith,
  lead,
  onLanded,
  onFailed,
  onClose,
}: RecordShareDialogProps): ReactNode {
  const api = useApi();
  const principals = usePrincipalsRead();
  const [shareWrite, setShareWrite] = useState<ShareWriteState>(IDLE);
  const [unshareWrite, setUnshareWrite] = useState<ShareWriteState>(IDLE);

  const run = (
    which: 'share' | 'unshare',
    write: () => Promise<unknown>,
    setOwn: (state: ShareWriteState) => void,
    setOther: (state: ShareWriteState) => void,
  ): void => {
    setOther(IDLE);
    setOwn(PENDING);
    write()
      .then(onLanded)
      .then(onClose, (failure: unknown) => {
        setOwn({ isPending: false, failure });
        onFailed({ write: which, error: failure });
      });
  };

  return (
    <ShareDialog
      name={name}
      sharedWith={sharedWith}
      {...(lead === undefined ? {} : { lead })}
      principals={principals}
      shareWrite={shareWrite}
      unshareWrite={unshareWrite}
      onShare={(audience) => {
        run('share', () => api.shareRecord(kind, name, audience), setShareWrite, setUnshareWrite);
      }}
      onUnshare={() => {
        run('unshare', () => api.unshareRecord(kind, name), setUnshareWrite, setShareWrite);
      }}
      onClose={onClose}
    />
  );
}
