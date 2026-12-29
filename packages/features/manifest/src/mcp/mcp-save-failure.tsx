/** The failure of a write of a server's tool selection or of the config. */
import { errorMessage, ErrorState, HolderList, useApi, WriteFailure } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/**
 * A failed save. A refusal because the worker that answered holds no listing for a server
 * (its start still in progress, or the server not loaded there) says so on the warn
 * ground; a refusal naming the holders of the tools the edit would unpick shows the
 * message's first line and the holders under it, so the draft can be edited and saved
 * again; any other failure shows its whole message.
 */
export function SaveFailure({
  error,
  scope,
}: {
  readonly error: unknown;
  readonly scope: string;
}): ReactNode {
  const api = useApi();
  const holders = api.holdersFromError(error);
  if (holders === null) return <WriteFailure error={error} scope={scope} />;
  return (
    <div>
      <ErrorState message={errorMessage(error).split('\n')[0] ?? ''} />
      <HolderList
        holders={holders}
        label="Holders of the tools this change would unpick"
        lead="Remove those references first, or put those tools back in the selection."
      />
    </div>
  );
}
