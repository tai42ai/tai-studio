/**
 * `FailedRefreshBoundary` — a screen's (or a modal's) failed re-reads of reads whose content
 * stays on screen, said once above its content: one `role="alert"` row in the error tone,
 * "Could not refresh <noun>: <each failed read's distinct server text, joined by "; ">", with
 * one Retry reading every failed read again. The host passes the reads it owns; a read owned
 * further down registers through {@link useRegisterRefreshableRead} with the nearest boundary.
 * It shows nothing while no read's last re-read failed; a failed opening read is its host's
 * wall, never this line.
 */
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import { errorMessage } from '../errors';
import { useFocusReturnOnLeave } from './focus-return';
import { Button } from './primitives';

/** The flags of a read the boundary says; a TanStack query result satisfies it. */
export interface RefreshableRead {
  /** The read holds data and its last re-read failed. */
  readonly isRefetchError: boolean;
  readonly error: unknown;
  readonly refetch: () => Promise<unknown>;
}

export interface FailedRefreshBoundaryProps {
  /** The noun of the content the line names, as the line reads it. */
  readonly noun: string;
  /** The reads the host itself owns. */
  readonly reads?: readonly RefreshableRead[];
  readonly children?: ReactNode;
}

interface RefreshRegistry {
  /** Set one registered read, keyed by a stable id; `null` drops it. */
  readonly setRead: (id: string, read: RefreshableRead | null) => void;
}

const RefreshRegistryContext = createContext<RefreshRegistry | null>(null);

/**
 * The noun a line takes from a title: its first letter in lower case, unless the title opens
 * on a quoted value.
 */
export function refreshNounOfTitle(title: string): string {
  if (title === '' || /^["'“‘`]/.test(title)) return title;
  return title.charAt(0).toLowerCase() + title.slice(1);
}

function FailedRefreshLine({
  noun,
  reads,
}: {
  readonly noun: string;
  readonly reads: readonly RefreshableRead[];
}): ReactNode {
  const failed = reads.filter((read) => read.isRefetchError);
  if (failed.length === 0) return null;
  return <FailedRefreshRow noun={noun} failed={failed} />;
}

function FailedRefreshRow({
  noun,
  failed,
}: {
  readonly noun: string;
  readonly failed: readonly RefreshableRead[];
}): ReactNode {
  const root = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(root);
  const texts = [...new Set(failed.map((read) => errorMessage(read.error)))];
  return (
    <div ref={root} role="alert" className="tai-row">
      <span className="tai-status tai-status-err">
        Could not refresh {noun}: {texts.join('; ')}
      </span>
      <Button onClick={() => void Promise.all(failed.map((read) => read.refetch()))}>Retry</Button>
    </div>
  );
}

export function FailedRefreshBoundary({
  noun,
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
      <FailedRefreshLine noun={noun} reads={[...reads, ...registered.values()]} />
      {children}
    </RefreshRegistryContext.Provider>
  );
}

/**
 * Report one read to the nearest enclosing {@link FailedRefreshBoundary}, dropped on unmount.
 * Throws outside a boundary: a read whose failed re-read no line says is a screen that hides it.
 */
export function useRegisterRefreshableRead(read: RefreshableRead): void {
  const registry = useContext(RefreshRegistryContext);
  if (registry === null) {
    throw new Error(
      'useRegisterRefreshableRead needs an enclosing FailedRefreshBoundary: a screen under its PageHeader, or a Dialog.',
    );
  }
  const id = useId();
  const { isRefetchError, error, refetch } = read;
  useEffect(() => {
    registry.setRead(id, { isRefetchError, error, refetch });
  }, [registry, id, isRefetchError, error, refetch]);
  useEffect(
    () => () => {
      registry.setRead(id, null);
    },
    [registry, id],
  );
}
