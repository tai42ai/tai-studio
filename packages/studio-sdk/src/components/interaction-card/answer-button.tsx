import type { ReactNode } from 'react';

import { Button } from '../primitives';

/** A button that moves an answer on: it sends it, or takes a form to its next page. */
export function AnswerButton({
  variant = 'primary',
  disabled,
  pending,
  pendingLabel = 'Submitting',
  onPress,
  children,
}: {
  readonly variant?: 'primary' | 'secondary';
  /** There is nothing to send yet, or something else of the card is in flight. */
  readonly disabled?: boolean;
  /** What this button's press started is in flight. */
  readonly pending: boolean;
  /** The word while `pending`: the answer is sent, or a form's page is checked. */
  readonly pendingLabel?: 'Submitting' | 'Checking';
  readonly onPress: () => void;
  /** The label at rest. */
  readonly children: ReactNode;
}): ReactNode {
  return (
    <Button
      type="button"
      variant={variant}
      disabled={disabled}
      pending={pending}
      pendingLabel={pendingLabel}
      onClick={onPress}
    >
      {children}
    </Button>
  );
}
