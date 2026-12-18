/**
 * What a finished connect or reconnect says: the flow's answer — the record a `form`
 * way answers, or an `oauth` way's completion — and the one line the person reads
 * from it.
 */
import type { ConnectionWords } from './connection-words';

/** The flow's answer: the connection made, and what the flow says of the connect ask it named. */
export interface FlowAnswer {
  readonly connectionId: string;
  readonly askHeld: string | null;
  readonly askClosed: string | null;
}

/**
 * The line a finished flow shows, opening on its connector's `words`. `asked` is whether the flow named a session's
 * connect ask (the connect page's `?ask=`); an answer that carries a held or a closed
 * ask says so whether or not this page named it.
 */
export function outcomeLine(answer: FlowAnswer, asked: boolean, words: ConnectionWords): string {
  const { connected } = words;
  if (answer.askHeld !== null) {
    return `${connected}. Your session's question is still open: ${answer.askHeld}.`;
  }
  if (answer.askClosed !== null) {
    return `${connected}. The question this answered is no longer open: ${answer.askClosed}.`;
  }
  return asked ? `${connected}. Your session continues.` : `${connected}.`;
}
