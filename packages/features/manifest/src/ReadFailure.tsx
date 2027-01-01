import { errorMessage, ErrorState } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** The state of a section whose opening read failed, with Retry. */
export function ReadFailure({
  query,
}: {
  readonly query: { readonly error: unknown; readonly refetch: () => Promise<unknown> };
}): ReactNode {
  return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
}
