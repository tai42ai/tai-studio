/** The publish dialog opened on a path of the session's workspace. */
import { PublishDialog, usePublishCalls, type WriteLineEnds } from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export interface PublishFromSessionProps {
  readonly sessionId: string;
  /** The folder or the file the dialog opens on; the workspace's root is the empty path. */
  readonly path: string;
  /** Told every refused publish and go live. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function PublishFromSession({
  sessionId,
  path,
  onFailed,
  onClose,
}: PublishFromSessionProps): ReactNode {
  const calls = usePublishCalls(useQuery, useQueryClient());
  return (
    <PublishDialog
      title={path === '' ? 'Publish from this session' : `Publish ${path}`}
      source={{ kind: 'session', session: sessionId, path }}
      {...calls}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}
