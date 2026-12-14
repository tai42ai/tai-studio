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
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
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
 * on a quoted value or on a word written in capitals.
 */
export function refreshNounOfTitle(title: string): string {
  if (title === '' || /^["'“‘`]/.test(title) || opensOnCapitalsWord(title)) return title;
  return title.charAt(0).toLowerCase() + title.slice(1);
}

/**
 * The opening word is the title's leading run of letters and digits; it is written in capitals when
 * its first two letters are, so a plural or a hyphen-joined part after them keeps it one. A lone
 * capital is the sentence-case opening every title has.
 */
function opensOnCapitalsWord(title: string): boolean {
  const word = /^[\p{L}\p{N}]+/u.exec(title)?.[0] ?? '';
  const letters = (word.match(/\p{L}/gu) ?? []).slice(0, 2);
  return letters.length === 2 && letters.every((letter) => /\p{Lu}/u.test(letter));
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

/**
 * Identity on `error` and `refetch` is enough: a query result keeps both until the read itself
 * changes, so two reports with equal flags describe the same read.
 */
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

type Registrations = ReadonlyMap<string, readonly RefreshableRead[]>;

/** One boundary's registrations, published to its line only when a registration changes. */
interface RefreshStore extends RefreshRegistry {
  readonly subscribe: (onChange: () => void) => () => void;
  readonly getSnapshot: () => Registrations;
}

function createRefreshStore(): RefreshStore {
  let snapshot: Registrations = new Map();
  const listeners = new Set<() => void>();
  return {
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
    getSnapshot: () => snapshot,
    setReads: (id, next) => {
      const held = snapshot.get(id);
      if (next !== null && held !== undefined && sameReads(held, next)) return;
      const updated = new Map(snapshot);
      if (next === null) updated.delete(id);
      else updated.set(id, next);
      snapshot = updated;
      for (const listener of listeners) listener();
    },
  };
}

export function FailedRefreshBoundary({
  noun,
  reads = [],
  children,
}: FailedRefreshBoundaryProps): ReactNode {
  const [store] = useState(createRefreshStore);
  const registered = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return (
    <RefreshRegistryContext.Provider value={store}>
      <FailedRefreshLine noun={noun} reads={[...reads, ...[...registered.values()].flat()]} />
      {children}
    </RefreshRegistryContext.Provider>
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
  useEffect(() => {
    registry.setReads(id, reads);
  });
  useEffect(
    () => () => {
      registry.setReads(id, null);
    },
    [registry, id],
  );
}

/**
 * Report one read to the nearest enclosing {@link FailedRefreshBoundary}, dropped on unmount.
 * Throws outside a boundary: a read whose failed re-read no line says is a screen that hides it.
 */
export function useRegisterRefreshableRead(read: RefreshableRead): void {
  useRegisterRefreshableReads([read]);
}
