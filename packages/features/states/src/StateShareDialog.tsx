/**
 * The share dialog of a state or a state template, over its share and unshare acts; a landed
 * write reloads the reads that carry whom it is shared with.
 */
import type { ShareAudience } from '@tai42/api-client';
import {
  RecordShareDialog,
  type SharedWith,
  shareRefusalLine,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { stateDetailKey, statesListKey, stateTemplatesKey } from './keys';

export interface StateShareDialogProps {
  readonly kind: 'state' | 'state template';
  readonly name: string;
  readonly sharedWith: SharedWith;
  /** Told every refused share and unshare. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function StateShareDialog({
  kind,
  name,
  sharedWith,
  onFailed,
  onClose,
}: StateShareDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const { lead, share, unshare, shown } = {
    state: {
      lead: 'Sharing a state lets others read it and read and write its records.',
      share: (audience: ShareAudience) => api.shareState(name, { with: audience }),
      unshare: () => api.unshareState(name),
      shown: [statesListKey, stateDetailKey(name)],
    },
    'state template': {
      lead: 'Sharing a state template lets others attach it on their states; it cannot be deleted while one holds it.',
      share: (audience: ShareAudience) => api.shareStateTemplate(name, { with: audience }),
      unshare: () => api.unshareStateTemplate(name),
      shown: [stateTemplatesKey],
    },
  }[kind];
  return (
    <RecordShareDialog
      name={name}
      sharedWith={sharedWith}
      lead={lead}
      share={share}
      unshare={unshare}
      onLanded={() =>
        Promise.all(shown.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
      }
      onFailed={(refusal) => {
        onFailed(shareRefusalLine(refusal, `${kind} ${name}`));
      }}
      onClose={onClose}
    />
  );
}
