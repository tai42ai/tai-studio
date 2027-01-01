/** The publish dialog opened on the Publishing screen, its source chosen in it. */
import { PublishDialog, usePublishCalls, type WriteLineEnds } from '@tai42/studio-sdk';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

export interface PublishHereProps {
  /** The publication to publish into; absent, the dialog chooses one or makes one. */
  readonly publication?: string;
  /** Told every refused publish and go live. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function PublishHere({ publication, onFailed, onClose }: PublishHereProps): ReactNode {
  const calls = usePublishCalls(useQuery, useQueryClient());
  return (
    <PublishDialog
      title="Publish"
      source={{ kind: 'choose' }}
      {...(publication === undefined ? {} : { publication })}
      {...calls}
      onFailed={onFailed}
      onClose={onClose}
    />
  );
}
