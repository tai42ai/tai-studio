/**
 * The interactions inbox page: the live list of human-in-the-loop questions, answer
 * submission, and per-question withdrawal.
 *
 * STATE comes from `useInbox` — the paged base from `GET /api/interactions` overlaid
 * by the tail-only SSE stream. This page renders that state (loading → skeleton,
 * settled with no question, readable or not, and no page left → EmptyState, otherwise the grouped list). The two writes:
 *
 *   - ANSWER: each pending card's own `useAnswerInteraction` (`InboxCard`); a refusal shows
 *     the server's text on that card.
 *   - WITHDRAW: each pending or unreadable card's quiet "Cancel question" ghost opens the house
 *     `ConfirmDialog`; on confirm `cancelInteraction(id)` withdraws the ask without
 *     answering it and refetches the paged base. A failed cancel keeps the dialog
 *     open with its specific, non-retryable copy, said under the page's header once
 *     the dialog is gone.
 */
import type { PageProps } from '@tai42/studio-sdk';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FailedRefreshBoundary,
  FeatureDisabled,
  featureDisabledMessage,
  PageHeader,
  Stack,
  useApi,
  useOpenDialog,
  useWriteLine,
  WriteFailure,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { ChannelsCard } from './ChannelsCard';
import { resolveCancelError, resolveErrorMessage } from './inbox-messages';
import { InboxList, InboxLoading } from './InboxList';
import { useInbox } from './use-inbox';

const WITHDRAW_SCOPE = 'withdraw question';

/** The confirm that withdraws one pending ask. The withdrawn card leaves the list on the
 *  re-read of the paged base or on the server's `interaction.removed`, whichever lands first. */
function WithdrawQuestionDialog({
  interactionId,
  onWithdrawn,
  onFailed,
  onClose,
}: {
  readonly interactionId: string;
  readonly onWithdrawn: () => void;
  /** Told a refused write. */
  readonly onFailed: WriteLineEnds['failed'];
  readonly onClose: () => void;
}): ReactNode {
  const api = useApi();
  const withdraw = useMutation({
    mutationFn: () => api.cancelInteraction(interactionId),
    onSuccess: () => {
      onClose();
      onWithdrawn();
    },
    onError: (error) => {
      onFailed({
        error: resolveCancelError(error),
        scope: WITHDRAW_SCOPE,
        about: 'withdraw the question',
      });
    },
  });
  return (
    <ConfirmDialog
      title="Cancel question"
      confirmLabel="Withdraw question"
      pendingLabel="Cancelling"
      isPending={withdraw.isPending}
      failure={{ error: resolveCancelError(withdraw.error), scope: WITHDRAW_SCOPE }}
      onConfirm={() => {
        withdraw.mutate();
      }}
      onClose={onClose}
    >
      <p style={{ margin: 0 }}>
        Withdraw this question without answering it? The ask ends unanswered: a run paused on it
        will not resume; a run that waits for the answer is told at once that it was cancelled, and
        goes on; a session&apos;s agent is told the question was withdrawn. This cannot be undone.
      </p>
    </ConfirmDialog>
  );
}

/**
 * The interactions inbox page. The `interactions` route carries no search params,
 * so the typed props are unused; the signature keeps the page interchangeable with
 * every other shell-mounted feature page.
 */
export function InteractionsPage(_props: PageProps<'interactions'>): ReactNode {
  const inbox = useInbox();
  const dialogs = useOpenDialog<{ readonly interactionId: string }>();
  const { dialog } = dialogs;
  const { ends: lineEnds, line: refusalLine } = useWriteLine(null);

  const errorMessage = resolveErrorMessage(inbox.streamError, inbox.loadError);
  // A read failure (stream OR list) that left nothing to show must not sit beside a
  // misleading "all caught up" empty state — the error alone speaks then.
  const readFailed = inbox.streamError !== null || inbox.loadError !== null;

  let body: ReactNode;
  if (inbox.loading) {
    body = <InboxLoading />;
  } else if (
    inbox.interactions.length === 0 &&
    inbox.unreadable.length === 0 &&
    !inbox.hasNextPage
  ) {
    body = readFailed ? null : (
      <EmptyState title="No pending questions" description="Questions you may see appear here." />
    );
  } else {
    body = (
      <InboxList
        interactions={inbox.interactions}
        unreadable={inbox.unreadable}
        onCancel={(interactionId) => {
          lineEnds.opened();
          dialogs.open({ interactionId });
        }}
        hasNextPage={inbox.hasNextPage}
        loadMoreFailed={inbox.loadMoreFailed}
        isFetching={inbox.isFetching}
        isFetchingNextPage={inbox.isFetchingNextPage}
        onLoadMore={() => {
          inbox.fetchNextPage();
        }}
      />
    );
  }

  return (
    <Stack gap={4}>
      <PageHeader eyebrow="Activity" title="Interactions" />
      {refusalLine === null ? null : <WriteFailure {...refusalLine} />}
      <FailedRefreshBoundary noun="interactions" reads={[inbox.reread]}>
        <ChannelsCard />
        {inbox.disabled ? (
          // The interactions store is unconfigured (terminal 501): render the muted
          // OFF note carrying the server's remediation message, never the loud red
          // stream error.
          <FeatureDisabled
            feature="Interactions"
            message={featureDisabledMessage(inbox.streamError)}
          />
        ) : (
          <>
            {errorMessage !== null ? <ErrorState message={errorMessage} /> : null}
            {body}
          </>
        )}
      </FailedRefreshBoundary>
      {dialog !== null ? (
        <WithdrawQuestionDialog
          key={dialogs.key}
          interactionId={dialog.interactionId}
          onWithdrawn={() => void inbox.readListAgain()}
          onFailed={dialogs.failureOfDialogAct(dialog, lineEnds.failed)}
          onClose={() => {
            dialogs.close(dialog);
          }}
        />
      ) : null}
    </Stack>
  );
}
