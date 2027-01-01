/**
 * The share dialog of a publication, over its share and unshare acts; a landed write reads again what
 * it changes.
 */
import {
  readAgainAfterPublicationWrite,
  RecordShareDialog,
  type SharedWith,
  shareRefusalLine,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export interface SharePublicationDialogProps {
  readonly name: string;
  readonly sharedWith: SharedWith;
  /** Told every refused share and unshare. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function SharePublicationDialog({
  name,
  sharedWith,
  onFailed,
  onClose,
}: SharePublicationDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      name={name}
      sharedWith={sharedWith}
      share={(audience) => api.sharePublication(name, { with: audience })}
      unshare={() => api.unsharePublication(name)}
      onLanded={() => readAgainAfterPublicationWrite(queryClient, name)}
      onFailed={(refusal) => {
        onFailed(shareRefusalLine(refusal, `publication ${name}`));
      }}
      onClose={onClose}
    />
  );
}
