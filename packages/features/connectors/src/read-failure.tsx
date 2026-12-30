/** The failure of one of the screen's reads, said where what it reads would stand. */
import { errorMessage, ErrorState } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { ReadState } from './use-connections-reads';

/** A read's failure with its fixed lead and its own Retry; nothing otherwise. */
export function ReadFailure({
  lead,
  state,
}: {
  readonly lead: string;
  readonly state: ReadState<unknown>;
}): ReactNode {
  return state.status === 'failed' ? (
    <ErrorState message={`${lead}: ${errorMessage(state.error)}`} onRetry={state.retry} />
  ) : null;
}
