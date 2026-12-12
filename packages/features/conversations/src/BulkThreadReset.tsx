/**
 * The thread list's bulk reset: forget every SELECTED thread in one gesture.
 *
 * It fans the existing per-thread delete (`deleteConversationThread`) out over the
 * ticked thread ids — one door, called once per thread, sequentially — so each
 * thread goes through the same in-flight/FIFO guard the single delete does. There
 * is no new server door: "reset all matching a filter across every page" would be
 * a distinct unbounded capability and is deliberately NOT this.
 *
 * Every failure is surfaced LOUDLY and never swallowed: a thread whose delete
 * rejects stays in the selection and shows as a failed row with its reason and a
 * Retry, so a partial failure is visible and recoverable thread by thread. A thread
 * whose delete answered a refused close also offers "Close with force…", the single
 * delete's confirm opened on that line. The threads that reset
 * cleanly drop from the selection and their cached reads are invalidated, so the
 * gone rows leave the list.
 *
 * Guarded by the house `ConfirmDialog`, whose copy and confirm label both name the
 * count. Mounted whenever the reader may delete on this route; it renders nothing
 * until there is a selection to act on or a result to report.
 */
import { isCloseRefusal } from '@tai42/api-client';
import { Button, ConfirmDialog, errorMessage, useApi, useOpenDialog } from '@tai42/studio-sdk';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';

import { DeleteThreadDialog } from './DeleteThreadDialog';

/** A thread whose reset did not go through, kept with the reason to show and retry. */
interface ResetFailure {
  readonly threadId: string;
  readonly error: unknown;
}

function plural(count: number): string {
  return count === 1 ? '' : 's';
}

/**
 * A failed thread's row: its reason, its Retry, and — where the plain delete was refused
 * with code `close_refused` — "Close with force…", the single delete's confirm opened on
 * that line. A forced close that fails once its confirm is gone becomes the row's reason.
 */
function FailedResetRow({
  route,
  failure,
  running,
  onRetry,
  onRecovered,
  onFailedAgain,
}: {
  readonly route: string;
  readonly failure: ResetFailure;
  readonly running: boolean;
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
      <span style={{ color: 'var(--tai-color-err-text)' }}>
        Thread {failure.threadId}: {errorMessage(failure.error)}
      </span>
      <Button onClick={onRetry} disabled={running}>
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

export function BulkThreadReset({
  route,
  selectedIds,
  onReset,
}: {
  readonly route: string;
  /** The ticked, currently-loaded thread ids the reset fans out over. */
  readonly selectedIds: readonly string[];
  /** Drop the threads that reset cleanly from the selection — they are gone. */
  readonly onReset: (succeeded: readonly string[]) => void;
}): ReactNode {
  const api = useApi();
  const queryClient = useQueryClient();

  const [confirming, setConfirming] = useState(false);
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<{ succeeded: number; failed: number } | null>(null);
  const [failures, setFailures] = useState<readonly ResetFailure[]>([]);

  // The route's thread listing and the admin failed-delivery audit both lose a row
  // when any thread is forgotten; refreshed once per batch.
  const invalidateRouteListings = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'threads', route] });
    void queryClient.invalidateQueries({ queryKey: ['conversations', 'failed-messages'] });
  };

  // A forgotten thread's transcript no longer exists; drop its cached reads so no
  // stale transcript outlives it.
  const invalidateTranscript = (threadId: string): void => {
    void queryClient.invalidateQueries({
      queryKey: ['conversations', 'transcript', route, threadId],
    });
  };

  const open = (): void => {
    // A fresh run starts with a clean slate — no result from an earlier batch lingers.
    setSummary(null);
    setFailures([]);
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
          await api.deleteConversationThread(route, threadId, false);
          succeeded.push(threadId);
        } catch (error) {
          failed.push({ threadId, error });
        }
      }
      if (succeeded.length > 0) {
        invalidateRouteListings();
        for (const threadId of succeeded) invalidateTranscript(threadId);
      }
      setRunning(false);
      setConfirming(false);
      setFailures(failed);
      setSummary({ succeeded: succeeded.length, failed: failed.length });
      onReset(succeeded);
    })();
  };

  // A failed thread a later try forgot: it leaves the failures and counts as reset.
  const recovered = (threadId: string): void => {
    invalidateRouteListings();
    invalidateTranscript(threadId);
    setFailures((current) => current.filter((failure) => failure.threadId !== threadId));
    setSummary((current) =>
      current === null ? current : { succeeded: current.succeeded + 1, failed: current.failed - 1 },
    );
    onReset([threadId]);
  };

  // A failed thread a later try did not forget: its row shows the newer reason.
  const failedAgain = (threadId: string, error: unknown): void => {
    setFailures((current) =>
      current.map((failure) => (failure.threadId === threadId ? { threadId, error } : failure)),
    );
  };

  const retry = (threadId: string): void => {
    void (async () => {
      setRunning(true);
      try {
        await api.deleteConversationThread(route, threadId, false);
        recovered(threadId);
      } catch (error) {
        failedAgain(threadId, error);
      } finally {
        setRunning(false);
      }
    })();
  };

  if (selectedIds.length === 0 && summary === null) return null;

  return (
    <div className="tai-stack tai-stack-3" data-testid="conversation-bulk-reset">
      {selectedIds.length > 0 ? (
        <Button variant="danger" onClick={open} disabled={running}>
          Reset selected ({selectedIds.length})
        </Button>
      ) : null}

      {summary !== null ? (
        <div
          role={failures.length > 0 ? 'alert' : 'status'}
          className="tai-stack tai-stack-3"
          data-testid="conversation-bulk-reset-result"
        >
          <p style={{ margin: 0 }}>
            {summary.succeeded > 0
              ? `${String(summary.succeeded)} thread${plural(summary.succeeded)} reset.`
              : null}
            {summary.failed > 0
              ? ` ${String(summary.failed)} thread${plural(summary.failed)} could not be reset:`
              : null}
          </p>
          {failures.map((failure) => (
            <FailedResetRow
              key={failure.threadId}
              route={route}
              failure={failure}
              running={running}
              onRetry={() => {
                retry(failure.threadId);
              }}
              onRecovered={() => {
                recovered(failure.threadId);
              }}
              onFailedAgain={(error) => {
                failedAgain(failure.threadId, error);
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
            each thread&rsquo;s transcript and the agent&rsquo;s memory of the conversation, so a
            later message on the same address starts fresh. It cannot be undone.
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
