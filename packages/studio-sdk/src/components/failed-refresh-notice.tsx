/**
 * `FailedRefreshBoundary` — a screen's failed re-reads of reads whose data stays on screen,
 * said once above its content: one `ErrorState` with each failed read's distinct server text,
 * its Retry reading every failed read of the screen again. The screen passes the reads it
 * owns; a read owned further down registers through {@link useRegisterRefreshableRead}. It
 * shows nothing while no read's last re-read failed; a failed opening read is its screen's
 * wall, never this block.
 */
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';

import { errorMessage } from '../errors';
import { ErrorState } from './primitives';

const REFRESH_FAILED = 'Could not refresh; this screen shows its last read.';

/** The flags of a read the boundary says; a TanStack query result satisfies it. */
export interface RefreshableRead {
  /** The read holds data and its last re-read failed. */
  readonly isRefetchError: boolean;
  readonly error: unknown;
  readonly refetch: () => Promise<unknown>;
}

export interface FailedRefreshBoundaryProps {
  /** The reads the screen itself owns. */
  readonly reads?: readonly RefreshableRead[];
  readonly children: ReactNode;
}

interface RefreshRegistry {
  /** Set one registered read, keyed by a stable id; `null` drops it. */
  readonly setRead: (id: string, read: RefreshableRead | null) => void;
}

const RefreshRegistryContext = createContext<RefreshRegistry | null>(null);

function FailedRefreshNotice({ reads }: { readonly reads: readonly RefreshableRead[] }): ReactNode {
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

export function FailedRefreshBoundary({
  reads = [],
  children,
}: FailedRefreshBoundaryProps): ReactNode {
  const [registered, setRegistered] = useState<ReadonlyMap<string, RefreshableRead>>(
    () => new Map(),
  );
  const setRead = useCallback((id: string, read: RefreshableRead | null): void => {
    setRegistered((current) => {
      const next = new Map(current);
      if (read === null) next.delete(id);
      else next.set(id, read);
      return next;
    });
  }, []);
  const registry = useMemo(() => ({ setRead }), [setRead]);
  return (
    <RefreshRegistryContext.Provider value={registry}>
      <FailedRefreshNotice reads={[...reads, ...registered.values()]} />
      {children}
    </RefreshRegistryContext.Provider>
  );
}

/**
 * Report one read to the enclosing {@link FailedRefreshBoundary}, dropped on unmount. A no-op
 * outside a boundary.
 */
export function useRegisterRefreshableRead(read: RefreshableRead): void {
  const registry = useContext(RefreshRegistryContext);
  const id = useId();
  const { isRefetchError, error, refetch } = read;
  useEffect(() => {
    registry?.setRead(id, { isRefetchError, error, refetch });
  }, [registry, id, isRefetchError, error, refetch]);
  useEffect(() => () => registry?.setRead(id, null), [registry, id]);
}
