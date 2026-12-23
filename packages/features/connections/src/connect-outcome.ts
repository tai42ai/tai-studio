/**
 * What a finished connect or reconnect says: the flow's answer — the record a `form`
 * way answers, or an `oauth` way's completion — and the one line the person reads
 * from it.
 */
import type { ConnectionWords } from './connection-words';

/**
 * What the server says of a connection made: its record, and what it says of the connect
 * ask named at the start, where one was.
 */
export interface ConnectionMade {
  readonly connectionId: string;
  readonly askHeld: string | null;
  readonly askClosed: string | null;
}

/**
 * The flow's answer: the connection made, and the session's connect ask the flow named in
 * its call; `null` where it named none.
 */
export interface FlowAnswer extends ConnectionMade {
  readonly ask: string | null;
}

/**
 * The line a finished flow shows, opening on its connector's `words`; an answer that
 * carries a held or a closed ask says so whether or not this page named it.
 */
export function outcomeLine(answer: FlowAnswer, words: ConnectionWords): string {
  const { connected } = words;
  if (answer.askHeld !== null) {
    return `${connected}. Your session's question is still open: ${answer.askHeld}.`;
  }
  if (answer.askClosed !== null) {
    return `${connected}. The question this answered is no longer open: ${answer.askClosed}.`;
  }
  return answer.ask !== null ? `${connected}. Your session continues.` : `${connected}.`;
}
