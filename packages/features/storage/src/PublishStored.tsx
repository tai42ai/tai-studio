/** The publish dialog over one stored file or folder. */
import { PublishDialog, usePublishCalls, type WriteLineEnds } from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export function PublishStoredDialog({
  stored,
  onFailed,
  onClose,
}: {
  /** The stored file's id, or the folder. */
  readonly stored: string;
  /** Told every refused publish and go live. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const calls = usePublishCalls(useQuery, useQueryClient());
  return (
    <PublishDialog
      title={`Publish ${stored}`}
      source={{ kind: 'stored', stored }}
      {...calls}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}
