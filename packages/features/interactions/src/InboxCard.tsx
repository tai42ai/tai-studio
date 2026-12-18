/**
 * The inbox's card for one pending question: it owns that question's answer write —
 * while the answer is pending this card alone is disabled, and a refused answer shows
 * on this card.
 */
import type { StreamInteraction } from '@tai42/studio-sdk';
import { InteractionCard, useAnswerInteraction } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export function InboxCard({
  interaction,
  onCancel,
}: {
  readonly interaction: StreamInteraction;
  /** Open the page's withdraw-confirm for this pending question. */
  readonly onCancel: () => void;
}): ReactNode {
  const answer = useAnswerInteraction(interaction.interaction_id);
  return (
    <InteractionCard
      interaction={interaction}
      pending={answer.pending}
      failure={answer.failure}
      onSubmit={answer.submit}
      // A submit starts with no verdict of an earlier save.
      onSubmitStart={answer.reset}
      onCancel={onCancel}
    />
  );
}
