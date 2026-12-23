/**
 * The share dialog of a hook or a trigger link, over its share and unshare acts; a
 * landed write reloads that kind's lists.
 */
import type { ShareAudience } from '@tai42/api-client';
import type { SharedWith, WriteLineEnds } from '@tai42/studio-sdk';
import { RecordShareDialog, shareRefusalLine, useApi } from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { HOOKS_KEY_ROOT, TRIGGER_LINKS_KEY_ROOT } from './keys';

const LIST_KEY_ROOT = { hook: HOOKS_KEY_ROOT, trigger_link: TRIGGER_LINKS_KEY_ROOT } as const;

/** Each kind as a sentence names it. */
const NOUN = { hook: 'hook', trigger_link: 'trigger link' } as const;

export interface HooksShareDialogProps {
  readonly kind: 'hook' | 'trigger_link';
  readonly name: string;
  readonly sharedWith: SharedWith;
  /** Told every refused share and unshare. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function HooksShareDialog({
  kind,
  name,
  sharedWith,
  onFailed,
  onClose,
}: HooksShareDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  const acts = {
    hook: {
      share: (audience: ShareAudience) => api.shareHook(name, { with: audience }),
      unshare: () => api.unshareHook(name),
    },
    trigger_link: {
      share: (audience: ShareAudience) => api.shareTriggerLink(name, { with: audience }),
      unshare: () => api.unshareTriggerLink(name),
    },
  }[kind];
  return (
    <RecordShareDialog
      name={name}
      sharedWith={sharedWith}
      share={acts.share}
      unshare={acts.unshare}
      onLanded={() => queryClient.invalidateQueries({ queryKey: [LIST_KEY_ROOT[kind]] })}
      onFailed={(refusal) => {
        onFailed(shareRefusalLine(refusal, `${NOUN[kind]} ${name}`));
      }}
      onClose={onClose}
    />
  );
}
