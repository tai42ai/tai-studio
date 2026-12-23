/**
 * `OwedCompletionLine` — the host's line after an act that landed whose completion is owed: the
 * server's text verbatim in a `role="alert"` row in the error tone, with its one "Dismiss".
 * The host sets the text once its listing is read again, the row already changed.
 */
import type { ReactNode } from 'react';

import { Button } from './primitives';

export interface OwedCompletionLineProps {
  /** The server's text; `null` draws nothing. */
  readonly text: string | null;
  readonly onDismiss: () => void;
}

export function OwedCompletionLine({ text, onDismiss }: OwedCompletionLineProps): ReactNode {
  if (text === null) return null;
  return (
    <div role="alert" className="tai-row">
      <span className="tai-status tai-status-err">{text}</span>
      <Button type="button" onClick={onDismiss}>
        Dismiss
      </Button>
    </div>
  );
}
