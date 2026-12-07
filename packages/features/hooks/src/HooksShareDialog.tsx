/**
 * The share dialog of a hook or a trigger link, over its share and unshare acts; a
 * landed write reloads that kind's lists.
 */
import type { SharedWith } from '@tai42/studio-sdk';
import { principalsQuery, RecordShareDialog, useApi } from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { HOOKS_KEY_ROOT, TRIGGER_LINKS_KEY_ROOT } from './keys';

const LIST_KEY_ROOT = { hook: HOOKS_KEY_ROOT, trigger_link: TRIGGER_LINKS_KEY_ROOT } as const;

export interface HooksShareDialogProps {
  readonly kind: 'hook' | 'trigger_link';
  readonly name: string;
  readonly sharedWith: SharedWith;
  readonly onClose: () => void;
}

export function HooksShareDialog({
  kind,
  name,
  sharedWith,
  onClose,
}: HooksShareDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const principals = useQuery(principalsQuery(api));
  return (
    <RecordShareDialog
      name={name}
      sharedWith={sharedWith}
      principals={principals}
      share={(audience) => api.shareRecord(kind, name, audience)}
      unshare={() => api.unshareRecord(kind, name)}
      onLanded={() => queryClient.invalidateQueries({ queryKey: [LIST_KEY_ROOT[kind]] })}
      onClose={onClose}
    />
  );
}
