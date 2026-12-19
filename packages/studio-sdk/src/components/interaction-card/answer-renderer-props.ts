import type { Interaction } from '@tai42/api-client';

/** Props every submittable renderer takes. `onSubmit` emits the format's answer. */
export interface AnswerRendererProps {
  readonly interaction: Interaction;
  readonly onSubmit: (answer: unknown) => void;
  /** The answer is being sent. */
  readonly pending: boolean;
}
