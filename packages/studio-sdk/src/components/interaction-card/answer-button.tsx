import type { ReactNode } from 'react';

import { Button } from '../primitives';

/** A button that moves an answer on: it sends it, or takes a form to its next page. */
export function AnswerButton({
  variant = 'primary',
  disabled,
  pending,
  onPress,
  children,
}: {
  readonly variant?: 'primary' | 'secondary';
  /** There is nothing to send yet, or something else of the card is in flight. */
  readonly disabled?: boolean;
  /** The answer this button sent is in flight. */
  readonly pending: boolean;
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
      pendingLabel="Submitting"
      onClick={onPress}
    >
      {children}
    </Button>
  );
}
