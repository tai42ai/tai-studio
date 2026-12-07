/**
 * `RecordShareDialog` — the share dialog run over a record's two acts: the host hands in
 * the share and the unshare as calls, and what to reload when one lands; the dialog
 * keeps each write's in-flight state and refusal, closes once a landed write's reload
 * ends, and keeps a refused write's text in the dialog. Mount it only while open.
 */
import type { ShareAudience } from '@tai42/api-client';
import { type ReactNode, useState } from 'react';

import type { SharedWith } from './ownership-badges';
import type { PrincipalListQuery } from './principal-picker';
import { ShareDialog, type ShareWriteState } from './share-dialog';

export interface RecordShareDialogProps {
  readonly name: string;
  readonly sharedWith: SharedWith;
  /** The kind's own first sentence of the copy, where it has one. */
  readonly lead?: string;
  readonly principals: PrincipalListQuery;
  readonly share: (audience: ShareAudience) => Promise<unknown>;
  readonly unshare: () => Promise<unknown>;
  /** The reads a landed write changes, reloaded before the dialog closes. */
  readonly onLanded: () => Promise<unknown>;
  readonly onClose: () => void;
}

const IDLE: ShareWriteState = { isPending: false, failure: null };
const PENDING: ShareWriteState = { isPending: true, failure: null };

export function RecordShareDialog({
  name,
  sharedWith,
  lead,
  principals,
  share,
  unshare,
  onLanded,
  onClose,
}: RecordShareDialogProps): ReactNode {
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
        run(() => share(audience), setShareWrite, setUnshareWrite);
      }}
      onUnshare={() => {
        run(unshare, setUnshareWrite, setShareWrite);
      }}
      onClose={onClose}
    />
  );
}
