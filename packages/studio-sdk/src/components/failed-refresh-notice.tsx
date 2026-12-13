/**
 * `FailedRefreshBoundary` — a screen's (or a modal's) failed re-reads of reads whose content
 * stays on screen, said once above its content: one `role="alert"` row in the error tone,
 * "Could not refresh <noun>: <each failed read's distinct server text, joined by "; ">", with
 * one Retry reading every failed read again. The host passes the reads it owns; a read owned
 * further down registers through {@link useRegisterRefreshableRead} with the nearest boundary,
 * and a set of reads whose count varies through {@link useRegisterRefreshableReads}.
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
  /** Set one registration's reads, keyed by a stable id; `null` drops them. */
  readonly setReads: (id: string, reads: readonly RefreshableRead[] | null) => void;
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
  const [registered, setRegistered] = useState<ReadonlyMap<string, readonly RefreshableRead[]>>(
    () => new Map(),
  );
  const setReads = useCallback((id: string, next: readonly RefreshableRead[] | null): void => {
    setRegistered((current) => {
      const updated = new Map(current);
      if (next === null) updated.delete(id);
      else updated.set(id, next);
      return updated;
    });
  }, []);
  const registry = useMemo(() => ({ setReads }), [setReads]);
  return (
    <RefreshRegistryContext.Provider value={registry}>
      <FailedRefreshLine noun={noun} reads={[...reads, ...[...registered.values()].flat()]} />
      {children}
    </RefreshRegistryContext.Provider>
  );
}

/** The flags of each read as they stand, so a later change of a read is a new set. */
function heldReads(reads: readonly RefreshableRead[]): readonly RefreshableRead[] {
  return reads.map(({ isRefetchError, error, refetch }) => ({ isRefetchError, error, refetch }));
}

function sameReads(a: readonly RefreshableRead[], b: readonly RefreshableRead[]): boolean {
  return (
    a.length === b.length &&
    a.every((read, index) => {
      const other = b[index];
      return (
        read.isRefetchError === other?.isRefetchError &&
        read.error === other.error &&
        read.refetch === other.refetch
      );
    })
  );
}

/**
 * Report a set of reads, however many, to the nearest enclosing {@link FailedRefreshBoundary},
 * each said as its own read; dropped on unmount. Throws outside a boundary: a read whose failed
 * re-read no line says is a screen that hides it.
 */
export function useRegisterRefreshableReads(reads: readonly RefreshableRead[]): void {
  const registry = useContext(RefreshRegistryContext);
  if (registry === null) {
    throw new Error(
      'A refreshable read needs an enclosing FailedRefreshBoundary: a screen under its PageHeader, or a Dialog.',
    );
  }
  const id = useId();
  const [held, setHeld] = useState(() => heldReads(reads));
  if (!sameReads(held, reads)) setHeld(heldReads(reads));
  const latest = useRef(held);
  useEffect(() => {
    registry.setReads(id, latest.current);
    return () => {
      registry.setReads(id, null);
    };
  }, [registry, id]);
  useEffect(() => {
    latest.current = held;
    registry.setReads(id, held);
  }, [registry, id, held]);
}

/**
 * Report one read to the nearest enclosing {@link FailedRefreshBoundary}, dropped on unmount.
 * Throws outside a boundary: a read whose failed re-read no line says is a screen that hides it.
 */
export function useRegisterRefreshableRead(read: RefreshableRead): void {
  useRegisterRefreshableReads([read]);
}
