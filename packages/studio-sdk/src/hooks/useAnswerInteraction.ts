/**
 * The answer write of one pending question, as a plain state machine through `useApi`: the body
 * carries a format's value as `answer` or a person's typed text as `answer_text`, and a refusal
 * is the server's own text. A landed answer leaves the hook idle: the question's own stream says
 * it was answered.
 */
import type { InteractionAnswerBody } from '@tai42/api-client';
import { useCallback, useState } from 'react';

import { errorMessage } from '../errors';
import { useApi } from './useApi';
import { useRouteUnauthorized } from './useUnauthorized';

export interface AnswerInteraction {
  readonly pending: boolean;
  /** The last send's refusal; `null` when it landed, or none was made since `reset`. */
  readonly failure: string | null;
  readonly submit: (body: InteractionAnswerBody) => void;
  /** Back to idle, with no refusal of an earlier send. */
  readonly reset: () => void;
}

type AnswerState = Pick<AnswerInteraction, 'pending' | 'failure'>;

const IDLE: AnswerState = { pending: false, failure: null };
const PENDING: AnswerState = { pending: true, failure: null };

export function useAnswerInteraction(interactionId: string): AnswerInteraction {
  const api = useApi();
  const routeUnauthorized = useRouteUnauthorized();
  const [state, setState] = useState(IDLE);

  const submit = useCallback(
    (body: InteractionAnswerBody): void => {
      const send = async (): Promise<void> => {
        setState(PENDING);
        try {
          await routeUnauthorized(() => api.answerInteraction(interactionId, body));
        } catch (error: unknown) {
          setState({ pending: false, failure: errorMessage(error) });
          return;
        }
        setState(IDLE);
      };
      void send();
    },
    [api, interactionId, routeUnauthorized],
  );

  const reset = useCallback(() => {
    setState(IDLE);
  }, []);

  return { ...state, submit, reset };
}
