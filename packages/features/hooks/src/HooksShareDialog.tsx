/**
 * The share dialog of a hook or a trigger link, over its share and unshare acts; a
 * landed write reloads that kind's lists.
 */
import type { SharedWith, ShareRefusal } from '@tai42/studio-sdk';
import { RecordShareDialog } from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { HOOKS_KEY_ROOT, TRIGGER_LINKS_KEY_ROOT } from './keys';

const LIST_KEY_ROOT = { hook: HOOKS_KEY_ROOT, trigger_link: TRIGGER_LINKS_KEY_ROOT } as const;

export interface HooksShareDialogProps {
  readonly kind: 'hook' | 'trigger_link';
  readonly name: string;
  readonly sharedWith: SharedWith;
  readonly onFailed: (refusal: ShareRefusal) => void;
  readonly onClose: () => void;
}

export function HooksShareDialog({
  kind,
  name,
  sharedWith,
  onFailed,
  onClose,
}: HooksShareDialogProps): ReactNode {
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      kind={kind}
      name={name}
      sharedWith={sharedWith}
      onLanded={() => queryClient.invalidateQueries({ queryKey: [LIST_KEY_ROOT[kind]] })}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}
