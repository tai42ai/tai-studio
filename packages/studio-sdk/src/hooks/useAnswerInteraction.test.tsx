import type { ApiClient, MeProjection } from '@tai42/api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FULL_PROJECTION, projectionReaching, writeSession } from './test-write-session';
import { useAnswerInteraction } from './useAnswerInteraction';

type Answer = ApiClient['answerInteraction'];

const ANSWER = { method: 'POST', path: '/api/interactions/{interaction_id}/answer' };

const landed: Answer = () => Promise.resolve({} as Awaited<ReturnType<Answer>>);

const refusal = (status: number, message: string): Error =>
  Object.assign(new Error(message), { name: 'ApiError', status });

function renderAnswer(answer: Answer, projection: MeProjection = FULL_PROJECTION) {
  const answerInteraction = vi.fn(answer);
  const { result } = renderHook(() => useAnswerInteraction('i-1'), {
    wrapper: writeSession({ answerInteraction }, { projection }),
  });
  return { result, answerInteraction };
}

describe('useAnswerInteraction — whether the answer may be sent', () => {
  it('may, for a session admitting the answer route alone', async () => {
    const { result } = renderAnswer(landed, projectionReaching(ANSWER));
    expect(result.current.mayAnswer).toBe(false);
    await waitFor(() => {
      expect(result.current.mayAnswer).toBe(true);
    });
  });

  it('may not, for a session that only reads the questions', async () => {
    const { result } = renderAnswer(
      landed,
      projectionReaching(
        { method: 'GET', path: '/api/interactions' },
        {
          method: 'GET',
          path: ANSWER.path,
        },
      ),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.mayAnswer).toBe(false);
  });
});

describe('useAnswerInteraction', () => {
  it.each([
    ["a format's value as the answer", { answer: false }],
    ['typed text as the answer text', { answer_text: ' tomorrow\nat noon ' }],
  ])('sends %s, as given and alone', async (_, body) => {
    const { result, answerInteraction } = renderAnswer(landed);
    act(() => {
      result.current.submit(body);
    });
    expect(result.current.pending).toBe(true);
    await waitFor(() => {
      expect(result.current.pending).toBe(false);
    });
    expect(result.current.failure).toBeNull();
    expect(answerInteraction).toHaveBeenCalledTimes(1);
    expect(answerInteraction).toHaveBeenCalledWith('i-1', body);
  });

  it.each([
    [409, 'Interaction already answered'],
    [400, 'the answer does not match the question'],
  ])("keeps a %i's text as the server wrote it", async (status, message) => {
    const { result } = renderAnswer(() => Promise.reject(refusal(status, message)));
    act(() => {
      result.current.submit({ answer: 1 });
    });
    await waitFor(() => {
      expect(result.current.failure).toBe(message);
    });
    expect(result.current.pending).toBe(false);
  });

  it('reads an error the client raises before it sends', () => {
    const { result } = renderAnswer(() => {
      throw new Error('URL path segment must not be empty');
    });
    act(() => {
      result.current.submit({ answer: 1 });
    });
    expect(result.current).toMatchObject({
      pending: false,
      failure: 'URL path segment must not be empty',
    });
  });

  it('drops an earlier refusal on reset, and on the next send', async () => {
    const { result } = renderAnswer(() => Promise.reject(refusal(503, 'reloading')));
    const refused = async (): Promise<void> => {
      act(() => {
        result.current.submit({ answer: 1 });
      });
      expect(result.current).toMatchObject({ pending: true, failure: null });
      await waitFor(() => {
        expect(result.current.failure).toBe('reloading');
      });
    };
    await refused();
    await refused();
    act(() => {
      result.current.reset();
    });
    expect(result.current).toMatchObject({ pending: false, failure: null });
  });
});
