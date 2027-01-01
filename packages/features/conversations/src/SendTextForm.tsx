/**
 * The form that sends one text: its field, the refusal of the last send and Send, which a
 * blank text and a send in flight refuse. Sending answers the page's write line.
 */
import { Button, WriteFailure } from '@tai42/studio-sdk';
import type { ReactNode, SyntheticEvent } from 'react';

import type { WriteLineEnds } from './write-line';

export function SendTextForm({
  label,
  text,
  pending,
  failure,
  line,
  onSend,
  children,
}: {
  readonly label: string;
  /** The field's text as typed. */
  readonly text: string;
  readonly pending: boolean;
  /** The refusal the form shows; `null` for none. */
  readonly failure: { readonly error: unknown; readonly scope: string } | null;
  readonly line: WriteLineEnds;
  /** Sends the text, its outer blanks gone. */
  readonly onSend: (text: string) => void;
  /** The field. */
  readonly children: ReactNode;
}): ReactNode {
  const trimmed = text.trim();
  const onSubmit = (event: SyntheticEvent): void => {
    event.preventDefault();
    if (trimmed === '') return;
    line.started();
    onSend(trimmed);
  };
  return (
    <form aria-label={label} onSubmit={onSubmit} className="tai-stack tai-stack-3">
      {children}
      {failure !== null ? <WriteFailure error={failure.error} scope={failure.scope} /> : null}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <Button
          type="submit"
          variant="primary"
          disabled={trimmed === ''}
          pending={pending}
          pendingLabel="Sending"
        >
          Send
        </Button>
      </div>
    </form>
  );
}
