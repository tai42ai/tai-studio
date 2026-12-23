/**
 * The thread list's bulk reset: forget every SELECTED thread in one gesture.
 *
 * It fans the existing per-thread delete (`deleteConversationThread`) out over the
 * ticked thread ids — one door, called once per thread, sequentially — so each
 * thread goes through the same in-flight/FIFO guard the single delete does. There
 * is no new server door: "reset all matching a filter across every page" would be
 * a distinct unbounded capability and is deliberately NOT this.
 *
 * Every failure is surfaced LOUDLY and never swallowed: while the list is on screen, a
 * thread whose delete rejects stays in the selection and shows as a failed row with its
 * reason and a Retry, so a partial failure is visible and recoverable thread by thread; on
 * the page's line once the list is not. A thread
 * whose delete answered a refused close also offers "Close with force…", the single
 * delete's confirm opened on that line. The threads that reset
 * cleanly drop from the selection and their cached reads are invalidated, so the
 * gone rows leave the list.
 *
 * Guarded by the house `ConfirmDialog`, whose copy and confirm label both name the
 * count. Mounted whenever the reader may delete on this route; it renders nothing
 * until there is a selection to act on or a result to report.
 */
import { ApiUnauthorizedError, isCloseRefusal } from '@tai42/api-client';
import {
  Button,
  ConfirmDialog,
  errorMessage,
  useApi,
  useLandedOn,
  useOpenDialog,
} from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { DeleteThreadDialog } from './DeleteThreadDialog';
import type { WriteLine, WriteLineEnds } from './write-line';

/** A thread whose reset did not go through, kept with the reason to show and retry. */
export interface ResetFailure {
  readonly threadId: string;
  readonly error: unknown;
}

function plural(count: number): string {
  return count === 1 ? '' : 's';
}

/**
 * A failed thread's row: its reason, its Retry, and — where the plain delete was refused
 * with code `close_refused` — "Close with force…", the single delete's confirm opened on
 * that line. A forced close that fails once its confirm is gone becomes the row's reason while
 * the list is on screen; on the page's line once it is not.
 */
function FailedResetRow({
  route,
  failure,
  running,
  retrying,
  onRetry,
  onRecovered,
  onFailedAgain,
}: {
  readonly route: string;
  readonly failure: ResetFailure;
  readonly running: boolean;
  /** This row's own Retry is in flight. */
  readonly retrying: boolean;
  readonly onRetry: () => void;
  /** The forced close forgot the thread. */
  readonly onRecovered: () => void;
  /** The forced close failed after its confirm closed. */
  readonly onFailedAgain: (error: unknown) => void;
}): ReactNode {
  const dialogs = useOpenDialog<{ readonly kind: 'force' }>();
  const { dialog } = dialogs;
  return (
    <div className="tai-row">
      {/* Inserted again when a retry ends, so the same refusal twice is announced twice. */}
      <span
        key={retrying ? 'retrying' : 'refused'}
        role={retrying ? undefined : 'alert'}
        style={{ color: 'var(--tai-color-err-text)' }}
      >
        Thread {failure.threadId}: {errorMessage(failure.error)}
      </span>
      <Button
        type="button"
        onClick={onRetry}
        disabled={running}
        pending={retrying}
        pendingLabel="Retrying"
      >
        Retry
      </Button>
      {isCloseRefusal(failure.error) ? (
        <Button
          aria-label={`Close thread ${failure.threadId} with force`}
          onClick={() => {
            dialogs.open({ kind: 'force' });
          }}
          disabled={running}
        >
          Close with force…
        </Button>
      ) : null}
      {dialog !== null ? (
        <DeleteThreadDialog
          key={dialogs.key}
          route={route}
          threadId={failure.threadId}
          refusal={errorMessage(failure.error)}
          onDeleted={() => {
            dialogs.close(dialog);
            onRecovered();
          }}
          onFailed={dialogs.failureOfDialogAct(dialog, onFailedAgain)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </div>
  );
}

/** A bulk reset's result: the counts and the threads it could not reset. */
export interface BulkResetResult {
  readonly summary: { readonly succeeded: number; readonly failed: number };
  readonly failures: readonly ResetFailure[];
}

/** The page's ends of a route's bulk reset, which outlive the route's list. */
export interface BulkResetEnds {
  /** The last reset's result, while the person is on the route it landed on. */
  readonly result: BulkResetResult | null;
  readonly opened: () => void;
  readonly ended: (route: string, succeeded: readonly string[], failed: ResetFailure[]) => void;
  readonly recovered: (route: string, threadId: string) => void;
  readonly failedAgain: (
    route: string,
    threadId: string,
    act: 'reset' | 'force',
    error: unknown,
  ) => void;
}

/** The page's line of a reset run whose list is gone. */
function bulkFailure(failed: readonly ResetFailure[]): WriteLine {
  const [only] = failed;
  if (failed.length === 1 && only !== undefined) {
    return {
      seat: null,
      scope: 'reset threads',
      about: `reset thread ${only.threadId}`,
      error: only.error,
    };
  }
  return {
    seat: null,
    scope: 'reset threads',
    about: `reset ${String(failed.length)} threads`,
    error: failed
      .map((failure) => `Thread ${failure.threadId}: ${errorMessage(failure.error)}`)
      .join('; '),
  };
}

/**
 * The page's hold on a route's bulk reset: its result stands while the person is on the route
 * it landed on and leaves with that route; a refusal that lands where the result is not shown
 * goes to the page's write line.
 */
export function useBulkResetResult(route: string | undefined, line: WriteLineEnds): BulkResetEnds {
  const queryClient = useQueryClient();
  const { on, land, isOn } = useLandedOn<string | undefined, BulkResetResult>(route);
  const held = useRef(on);
  useEffect(() => {
    held.current = on;
  }, [on]);

  // The route's thread listing and the failed-delivery listing both lose a row when any
  // thread is forgotten, and a forgotten thread's transcript no longer exists.
  const invalidateForgotten = (at: string, threadIds: readonly string[]): void => {
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'threads', at] });
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'failed-messages'] });
    for (const threadId of threadIds) {
      void queryClient.invalidateQueries({
        queryKey: ['conversations', 'transcript', at, threadId],
      });
    }
  };

  return {
    result: on,
    opened: () => {
      land(null);
      line.started();
    },
    ended: (at, succeeded, failed) => {
      if (succeeded.length > 0) invalidateForgotten(at, succeeded);
      if (isOn(at)) {
        land({ summary: { succeeded: succeeded.length, failed: failed.length }, failures: failed });
      } else if (failed.length > 0) {
        line.failed(bulkFailure(failed));
      }
    },
    recovered: (at, threadId) => {
      invalidateForgotten(at, [threadId]);
      const current = held.current;
      if (!isOn(at) || current === null) return;
      land({
        summary: {
          succeeded: current.summary.succeeded + 1,
          failed: current.summary.failed - 1,
        },
        failures: current.failures.filter((failure) => failure.threadId !== threadId),
      });
    },
    failedAgain: (at, threadId, act, error) => {
      const current = held.current;
      if (isOn(at) && current?.failures.some((failure) => failure.threadId === threadId)) {
        land({
          summary: current.summary,
          failures: current.failures.map((failure) =>
            failure.threadId === threadId ? { threadId, error } : failure,
          ),
        });
        return;
      }
      line.failed({
        seat: null,
        scope: act === 'force' ? 'delete thread' : 'reset threads',
        about: act === 'force' ? `close thread ${threadId} with force` : `reset thread ${threadId}`,
        error,
      });
    },
  };
}

export function BulkThreadReset({
  route,
  selectedIds,
  onReset,
  ends,
}: {
  readonly route: string;
  /** The ticked, currently-loaded thread ids the reset fans out over. */
  readonly selectedIds: readonly string[];
  /** Drop the threads that reset cleanly from the selection — they are gone. */
  readonly onReset: (succeeded: readonly string[]) => void;
  /** The page's ends of the reset, which outlive this list. */
  readonly ends: BulkResetEnds;
}): ReactNode {
  const api = useApi();

  const [confirming, setConfirming] = useState(false);
  const [running, setRunning] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const { result } = ends;

  const open = (): void => {
    // A fresh run starts with a clean slate — no result from an earlier batch lingers.
    ends.opened();
    setConfirming(true);
  };

  const confirm = (): void => {
    const ids = selectedIds;
    void (async () => {
      setRunning(true);
      const succeeded: string[] = [];
      const failed: ResetFailure[] = [];
      for (const threadId of ids) {
        try {
          await api.deleteConversationThread(route, threadId);
          succeeded.push(threadId);
        } catch (error) {
          failed.push({ threadId, error });
          // Every further call would meet the same dead credential.
          if (error instanceof ApiUnauthorizedError) break;
        }
      }
      setRunning(false);
      setConfirming(false);
      ends.ended(route, succeeded, failed);
      onReset(succeeded);
    })();
  };

  // A failed thread a later try forgot: it leaves the failures and counts as reset.
  const recovered = (threadId: string): void => {
    ends.recovered(route, threadId);
    onReset([threadId]);
  };

  const retry = (threadId: string): void => {
    void (async () => {
      setRunning(true);
      setRetryingId(threadId);
      try {
        await api.deleteConversationThread(route, threadId);
        recovered(threadId);
      } catch (error) {
        ends.failedAgain(route, threadId, 'reset', error);
      } finally {
        setRunning(false);
        setRetryingId(null);
      }
    })();
  };

  if (selectedIds.length === 0 && result === null) return null;

  return (
    <div className="tai-stack tai-stack-3" data-testid="conversation-bulk-reset">
      {selectedIds.length > 0 ? (
        <Button variant="danger" onClick={open} disabled={running}>
          Reset selected ({selectedIds.length})
        </Button>
      ) : null}

      {result !== null ? (
        <div className="tai-stack tai-stack-3" data-testid="conversation-bulk-reset-result">
          <p role={result.failures.length > 0 ? 'alert' : 'status'} style={{ margin: 0 }}>
            {result.summary.succeeded > 0
              ? `${String(result.summary.succeeded)} thread${plural(result.summary.succeeded)} reset.`
              : null}
            {result.summary.failed > 0
              ? ` ${String(result.summary.failed)} thread${plural(result.summary.failed)} could not be reset:`
              : null}
          </p>
          {result.failures.map((failure) => (
            <FailedResetRow
              key={failure.threadId}
              route={route}
              failure={failure}
              running={running}
              retrying={retryingId === failure.threadId}
              onRetry={() => {
                retry(failure.threadId);
              }}
              onRecovered={() => {
                recovered(failure.threadId);
              }}
              onFailedAgain={(error) => {
                ends.failedAgain(route, failure.threadId, 'force', error);
              }}
            />
          ))}
        </div>
      ) : null}

      {confirming ? (
        <ConfirmDialog
          title="Reset selected threads"
          confirmLabel={`Reset ${String(selectedIds.length)} thread${plural(selectedIds.length)}`}
          pendingLabel="Resetting"
          isPending={running}
          onConfirm={confirm}
          onClose={() => {
            setConfirming(false);
          }}
        >
          <p style={{ margin: 0 }}>
            Reset {selectedIds.length} selected thread{plural(selectedIds.length)}? This forgets
            each thread&rsquo;s transcript on every route it spans. Where a route targets an agent,
            each thread&rsquo;s current session there is closed. Other sessions are not touched, and
            any other memory of the conversations may stay. It cannot be undone.
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
