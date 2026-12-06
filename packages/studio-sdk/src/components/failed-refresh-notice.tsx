/**
 * `FailedRefreshNotice` — the failed re-reads of reads whose data stays on screen, said once
 * above the content: one `ErrorState` with each failed read's distinct server text, its
 * Retry reading the failed reads again. It shows nothing while no read's last re-read
 * failed; a failed opening read is its screen's wall, never this notice.
 */
import type { ReactNode } from 'react';

import { errorMessage } from '../errors';
import { ErrorState } from './primitives';

const REFRESH_FAILED = 'Could not refresh; this screen shows its last read.';

/** The flags of a read this notice says; a TanStack query result satisfies it. */
export interface RefreshableRead {
  /** The read holds data and its last re-read failed. */
  readonly isRefetchError: boolean;
  readonly error: unknown;
  readonly refetch: () => Promise<unknown>;
}

export interface FailedRefreshNoticeProps {
  readonly reads: readonly RefreshableRead[];
}

export function FailedRefreshNotice({ reads }: FailedRefreshNoticeProps): ReactNode {
  const failed = reads.filter((read) => read.isRefetchError);
  if (failed.length === 0) return null;
  const texts = new Set(failed.map((read) => errorMessage(read.error)));
  return (
    <ErrorState
      message={[REFRESH_FAILED, ...texts].join('\n')}
      onRetry={() => void Promise.all(failed.map((read) => read.refetch()))}
    />
  );
}
