/**
 * `RecordShareDialog` — the share dialog of an owned record, run over its kind's share
 * and unshare acts and the deployment's principals; the host names the record and what
 * to reload when a write lands. The dialog keeps each write's in-flight state and
 * refusal, closes once a landed write's reload ends, and keeps a refused write's text in
 * the dialog. Mount it only while open.
 */
import type { ShareableKind } from '@tai42/api-client';
import { type ReactNode, useState } from 'react';

import { useApi } from '../hooks/useApi';
import { usePrincipalsRead } from '../hooks/usePrincipalsRead';
import type { SharedWith } from './ownership-badges';
import { ShareDialog, type ShareWriteState } from './share-dialog';

export interface RecordShareDialogProps {
  readonly kind: ShareableKind;
  readonly name: string;
  readonly sharedWith: SharedWith;
  /** The kind's own first sentence of the copy, where it has one. */
  readonly lead?: string;
  /** The reads a landed write changes, reloaded before the dialog closes. */
  readonly onLanded: () => Promise<unknown>;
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
  onClose,
}: RecordShareDialogProps): ReactNode {
  const api = useApi();
  const principals = usePrincipalsRead();
  const [shareWrite, setShareWrite] = useState<ShareWriteState>(IDLE);
  const [unshareWrite, setUnshareWrite] = useState<ShareWriteState>(IDLE);

  const run = (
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
        run(() => api.shareRecord(kind, name, audience), setShareWrite, setUnshareWrite);
      }}
      onUnshare={() => {
        run(() => api.unshareRecord(kind, name), setUnshareWrite, setShareWrite);
      }}
      onClose={onClose}
    />
  );
}
