/** The share dialog of one of the caller's things, over the routes its row names. */
import type { MyThing } from '@tai42/api-client';
import {
  myThingsKey,
  RecordShareDialog,
  shareRefusalLine,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

/** A thing whose kind has share routes. */
export type ShareableThing = MyThing & {
  readonly share_path: string;
  readonly unshare_path: string;
};

export function isShareable(thing: MyThing): thing is ShareableThing {
  return thing.share_path !== null && thing.unshare_path !== null;
}

export interface MyThingShareDialogProps {
  readonly thing: ShareableThing;
  /** Told every refused share and unshare. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}

export function MyThingShareDialog({
  thing,
  onFailed,
  onClose,
}: MyThingShareDialogProps): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();
  return (
    <RecordShareDialog
      name={thing.label}
      sharedWith={thing.shared_with}
      share={(audience) => api.shareMyThing(thing.share_path, { with: audience })}
      unshare={() => api.unshareMyThing(thing.unshare_path)}
      onLanded={() => queryClient.invalidateQueries({ queryKey: myThingsKey })}
      onFailed={(refusal) => {
        onFailed(shareRefusalLine(refusal, `${thing.noun.one} ${thing.label}`));
      }}
      onClose={onClose}
    />
  );
}
