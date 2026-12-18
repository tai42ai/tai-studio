import type { ApiClient } from '@tai42/api-client';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { question, renderCard } from './test-question-card';

type Answer = ApiClient['answerInteraction'];

const ask = question({ answer_format: 'free', question: 'When?' });

const control = () => screen.getByRole('textbox', { name: 'Your answer' });
const submit = () => screen.getByRole('button', { name: /^Submit/ });

/** An answer door that holds each send until the test refuses it. */
function heldAnswer(): {
  answer: ReturnType<typeof vi.fn<Answer>>;
  refuse: (text: string) => Promise<void>;
} {
  let reject!: (error: Error) => void;
  const answer = vi.fn<Answer>(
    () =>
      new Promise<never>((_resolve, fail) => {
        reject = fail;
      }),
  );
  return {
    answer,
    refuse: async (text) => {
      await act(async () => {
        reject(new Error(text));
        await Promise.resolve();
      });
    },
  };
}

describe('FreeAnswer', () => {
  it('holds Submit on empty and blank text, and enables it on text', async () => {
    const user = userEvent.setup();
    renderCard(ask);
    expect(control().tagName).toBe('TEXTAREA');
    expect(submit()).toHaveTextContent('Submit');
    expect(submit()).toBeDisabled();
    await user.type(control(), ' {Enter}');
    expect(submit()).toBeDisabled();
    await user.type(control(), 'tomorrow');
    expect(submit()).toBeEnabled();
  });

  it('is worked by keyboard: Enter is a newline, Submit sends the text as given', async () => {
    const user = userEvent.setup();
    const { answer } = heldAnswer();
    renderCard(ask, { answer });
    await user.tab();
    expect(control()).toHaveFocus();
    await user.keyboard(' tomorrow{Enter}at noon ');
    expect(answer).not.toHaveBeenCalled();
    await user.tab();
    expect(submit()).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(answer).toHaveBeenCalledExactlyOnceWith('q-1', {
      answer_text: ' tomorrow\nat noon ',
    });
  });

  it('while sending, disables the control and Submit, which reads "Submitting…"', async () => {
    const user = userEvent.setup();
    renderCard(ask, { answer: heldAnswer().answer });
    await user.type(control(), 'tomorrow');
    await user.click(submit());
    expect(control()).toBeDisabled();
    expect(submit()).toBeDisabled();
    expect(submit()).toHaveTextContent('Submitting…');
  });

  it("refused, shows the server's text under the control, keeps the reply, and sends again", async () => {
    const user = userEvent.setup();
    const { answer, refuse } = heldAnswer();
    renderCard(ask, { answer });
    await user.type(control(), 'soon');
    await user.click(submit());
    await refuse('"soon" is no date');

    expect(screen.getByRole('alert')).toHaveTextContent(/^"soon" is no date$/);
    expect(screen.getByRole('alert')).toHaveClass('tai-field-error');
    expect(control()).toHaveAccessibleDescription('"soon" is no date');
    expect(control()).toHaveValue('soon');
    expect(control()).toBeEnabled();
    expect(submit()).toBeEnabled();
    expect(submit()).toHaveTextContent('Submit');

    await user.click(submit());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(answer).toHaveBeenCalledTimes(2);
  });

  it('answered, gives way to the Answered state', () => {
    const { update } = renderCard(ask);
    update({ ...ask, answered: true });
    expect(screen.getByTestId('interaction-answered')).toHaveTextContent('Answered');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
