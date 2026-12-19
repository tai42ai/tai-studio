/** The header's acts on a session, each where the session takes it. */
import { Button, type ButtonProps, useFocusReturnOnLeave } from '@tai42/studio-sdk';
import { type ReactNode, useRef } from 'react';

import type { SessionActs } from './use-session-acts';

/** An act's button; where the session's state takes it off with the focus on it, the focus stays near. */
function ActButton(
  props: Pick<
    ButtonProps,
    'variant' | 'disabled' | 'pending' | 'pendingLabel' | 'onClick' | 'children'
  >,
): ReactNode {
  const root = useRef<HTMLButtonElement>(null);
  useFocusReturnOnLeave(root);
  return <Button type="button" ref={root} {...props} />;
}

export function HeaderActs({ acts }: { readonly acts: SessionActs }): ReactNode {
  const { offers, ask, pending, move } = acts;
  return (
    <>
      {offers('stop') ? (
        <ActButton
          variant="secondary"
          pending={acts.stopping}
          pendingLabel="Stopping"
          onClick={acts.stop}
        >
          Stop
        </ActButton>
      ) : null}
      {offers('fork') ? (
        <ActButton
          variant="secondary"
          onClick={() => {
            ask({ kind: 'fork' });
          }}
        >
          Fork…
        </ActButton>
      ) : null}
      {move.state === 'absent' ? null : (
        <ActButton
          variant="secondary"
          disabled={move.state === 'failed' || pending.move !== undefined}
          onClick={() => {
            ask({ kind: 'move' });
          }}
        >
          Move to version…
        </ActButton>
      )}
      {offers('close') ? (
        <ActButton
          variant="danger"
          disabled={pending.close !== undefined}
          onClick={() => {
            ask({ kind: 'close' });
          }}
        >
          Close…
        </ActButton>
      ) : null}
    </>
  );
}
