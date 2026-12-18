/**
 * The inbox's card for one pending question: it owns that question's answer write —
 * while the answer is pending this card alone is disabled, and a refused answer shows
 * on this card — and renders the presentational `InteractionCard`.
 */
import type { StreamInteraction } from '@tai42/studio-sdk';
import { useApi } from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { resolveAnswerError } from './inbox-messages';
import { InteractionCard } from './renderers';

export function InboxCard({
  interaction,
  onCancel,
}: {
  readonly interaction: StreamInteraction;
  /** Open the page's withdraw-confirm for this pending question. */
  readonly onCancel: () => void;
}): ReactNode {
  const api = useApi();
  const answer = useMutation({
    mutationFn: (value: unknown) =>
      api.answerInteraction(interaction.interaction_id, { answer: value }),
  });
  return (
    <InteractionCard
      interaction={interaction}
      disabled={answer.isPending}
      onSubmit={answer.mutate}
      // A submit starts with no verdict of an earlier save.
      onSubmitStart={answer.reset}
      onCancel={onCancel}
      failure={resolveAnswerError(answer.error)}
    />
  );
}
