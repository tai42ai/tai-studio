/**
 * The inbox's card for one pending question: it owns that question's answer write —
 * while the answer is pending this card alone is disabled, and a refused answer shows
 * on this card. The answer and the withdrawal are each offered only where the session's access
 * reaches its route.
 */
import { apiRoutes } from '@tai42/api-client';
import type { StreamInteraction } from '@tai42/studio-sdk';
import { InteractionCard, useAnswerInteraction, useCanWrite } from '@tai42/studio-sdk';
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
  const mayCancel = useCanWrite(apiRoutes.post_api_interactions_interaction_id_cancel.path);
  return (
    <InteractionCard
      interaction={interaction}
      mayAnswer={answer.mayAnswer}
      pending={answer.pending}
      failure={answer.failure}
      onSubmit={answer.submit}
      // A submit starts with no verdict of an earlier save.
      onSubmitStart={answer.reset}
      onCancel={mayCancel ? onCancel : undefined}
    />
  );
}
