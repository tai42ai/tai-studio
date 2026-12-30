/**
 * What a finished connect or reconnect says: the flow's answer — the record a `form`
 * way answers, or an `oauth` way's completion — and the one line the person reads
 * from it.
 */
import type { ConnectionFlowView } from '@tai42/api-client';

import type { ConnectionWords } from './connection-words';

/** A session's question the connection answers only on its owner's word: the ask, and the server's text. */
export interface AskToConfirm {
  readonly ask: string;
  readonly text: string;
}

/**
 * The flow's answer: the connection made, and the session's connect ask its start named, with
 * what the server says of it; `ask` is `null` where the start named none.
 */
export interface FlowAnswer {
  readonly connectionId: string;
  readonly askHeld: string | null;
  readonly askClosed: string | null;
  readonly askConfirm: AskToConfirm | null;
  readonly ask: string | null;
}

/** The connection made that a connect's, a sign-in's or a confirm's answer tells of. */
export function connectionMadeOf({
  connection_id,
  ask,
  ask_held,
  ask_closed,
  ask_confirm,
}: Pick<
  ConnectionFlowView,
  'connection_id' | 'ask' | 'ask_held' | 'ask_closed' | 'ask_confirm'
>): FlowAnswer {
  if (ask_confirm !== null && ask === null) {
    throw new Error('The answer asks for a word on a question it does not name.');
  }
  return {
    connectionId: connection_id,
    askHeld: ask_held,
    askClosed: ask_closed,
    askConfirm: ask_confirm === null || ask === null ? null : { ask, text: ask_confirm },
    ask,
  };
}

/**
 * The line a finished flow shows, opening on its connector's `words`; an answer that
 * carries an ask to confirm, a held or a closed one says so whether or not this page named it.
 */
export function outcomeLine(answer: FlowAnswer, words: ConnectionWords): string {
  const { connected } = words;
  if (answer.askConfirm !== null) {
    return `${connected}. Your session's question needs your word: ${answer.askConfirm.text}`;
  }
  if (answer.askHeld !== null) {
    return `${connected}. Your session's question is still open: ${answer.askHeld}.`;
  }
  if (answer.askClosed !== null) {
    return `${connected}. The question this answered is no longer open: ${answer.askClosed}.`;
  }
  return answer.ask !== null ? `${connected}. Your session continues.` : `${connected}.`;
}
