import type { ReactNode } from 'react';

import { TextControl } from './text-control';

/**
 * The control of a question answered in a person's own words, which the server reads. It hands
 * up the text as typed, and keeps it through a refusal.
 */
export function FreeAnswer({
  onSubmitText,
  pending,
  failure,
}: {
  readonly onSubmitText: (text: string) => void;
  readonly pending: boolean;
  /** The server's text of a refused send; `null` for none. */
  readonly failure: string | null;
}): ReactNode {
  return (
    <TextControl
      submitLabel={pending ? 'Submitting…' : 'Submit'}
      error={failure ?? undefined}
      disabled={pending}
      onSubmit={onSubmitText}
    />
  );
}
