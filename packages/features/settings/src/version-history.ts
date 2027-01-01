/**
 * What a versions dialog shows of a record's history: its read, its failure, or its versions.
 */
import { errorMessage, type VersionHistoryEntry } from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';

export type VersionHistory =
  | { readonly status: 'pending' }
  | { readonly status: 'failed'; readonly message: string; readonly onRetry?: () => void }
  /** The versions, newest first. */
  | { readonly status: 'read'; readonly entries: readonly VersionHistoryEntry[] };

/** One version as the history routes serve it, its body included. */
type ServedVersion = Pick<VersionHistoryEntry, 'version' | 'body' | 'is_current' | 'created_at'>;

/** The history of a list read that serves each version with its body. */
export function historyOfRead<Data>(
  read: UseQueryResult<Data>,
  versionsOf: (data: Data) => readonly ServedVersion[],
): VersionHistory {
  if (read.isPending) return { status: 'pending' };
  if (read.isLoadingError) {
    return {
      status: 'failed',
      message: errorMessage(read.error),
      onRetry: () => void read.refetch(),
    };
  }
  const entries = versionsOf(read.data)
    .map(({ version, body, is_current, created_at }) => ({ version, body, is_current, created_at }))
    .sort((a, b) => b.version - a.version);
  return { status: 'read', entries };
}
