/**
 * The cards of the questions a session waits on, the newest last, each answered on its own card.
 * The host keeps it mounted while the detail is open and keys it by the session: which cards have
 * appeared is remembered here.
 */
import {
  errorMessage,
  ErrorState,
  featureDisabledMessage,
  InteractionCard,
  type StreamInteraction,
  useAnswerInteraction,
  useCapabilities,
  useFocusReturnOnLeave,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { type ReactNode, type RefObject, useLayoutEffect, useRef } from 'react';

import { type ReportCard, useAppearanceFocus } from './use-appearance-focus';
import type { SessionQuestions } from './use-session-questions';

function QuestionCard({
  interaction,
  report,
}: {
  readonly interaction: StreamInteraction;
  readonly report: ReportCard;
}): ReactNode {
  const askId = interaction.interaction_id;
  const answer = useAnswerInteraction(askId);
  // What answers the question is drawn only once the session's access is known.
  const accessKnown = useCapabilities().state.status !== 'loading';
  const root = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(root);
  useLayoutEffect(() => {
    if (accessKnown && root.current !== null) report(askId, root.current);
  }, [report, askId, accessKnown]);
  return (
    <div ref={root}>
      <InteractionCard
        interaction={interaction}
        mayAnswer={answer.mayAnswer}
        pending={answer.pending}
        failure={answer.failure}
        onSubmit={answer.submit}
        onSubmitStart={answer.reset}
      />
    </div>
  );
}

export interface QuestionCardsProps {
  readonly questions: SessionQuestions;
  /** The detail's title, where a move to the detail puts the focus. */
  readonly titleRef: RefObject<HTMLElement | null>;
}

export function QuestionCards({ questions, titleRef }: QuestionCardsProps): ReactNode {
  const { cards, firstRead, read, notLive, frameError } = questions;
  useRegisterRefreshableRead(read);
  const report = useAppearanceFocus({ titleRef, firstRead });
  const empty =
    cards.length === 0 && !read.isLoadingError && notLive === null && frameError === null;
  return (
    // Its space above is its own: with nothing to show it takes none.
    <div className="tai-stack" style={empty ? undefined : { marginTop: 'var(--tai-space-4)' }}>
      {read.isLoadingError ? (
        <ErrorState message={errorMessage(read.error)} onRetry={() => void read.refetch()} />
      ) : null}
      {frameError === null ? null : <ErrorState message={errorMessage(frameError)} />}
      {/* On the page before any card: a live region reports only what is added inside it. Not
          atomic, so an added card does not read the others again. */}
      <div role="status" aria-atomic="false" className="tai-stack">
        {notLive === null ? null : (
          <p className="tai-muted" style={{ margin: 0 }}>
            Questions are not live on this deployment: {featureDisabledMessage(notLive)}
          </p>
        )}
        {cards.map((interaction) => (
          <QuestionCard
            key={interaction.interaction_id}
            interaction={interaction}
            report={report}
          />
        ))}
      </div>
    </div>
  );
}
