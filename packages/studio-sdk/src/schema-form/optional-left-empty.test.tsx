import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { question, renderCard } from '../components/interaction-card/test-question-card';
import { ElicitationForm } from '../elicitation/ElicitationForm';
import type { JsonSchema } from './types';

const text: JsonSchema = { type: 'string' };
const lines: JsonSchema = { type: 'array', items: text };
const picks: JsonSchema = { type: 'array', items: { type: 'string', enum: ['x', 'y'] } };

async function pickAndUnpick(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole('checkbox', { name: 'x' }));
  await user.click(screen.getByRole('checkbox', { name: 'x' }));
}

const submit = (user: ReturnType<typeof userEvent.setup>): Promise<void> =>
  user.click(screen.getByRole('button', { name: 'Submit' }));

describe('an optional field left empty', () => {
  const properties: Record<string, JsonSchema> = {
    name: text,
    note: text,
    home: { type: 'object', properties: { street: text }, required: ['street'] },
    lines,
    lead: { type: 'string', visibleWhen: { field: 'lines', notEmpty: true } },
    why: { type: 'string', visibleWhen: { field: 'note', equals: '' } },
    picks,
  };

  it("goes out of a question's form as it stands, with the fields it shows", async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    renderCard(
      question({
        interaction_id: 'q-optional',
        answer_format: 'form',
        format_payload: { schema: { type: 'object', properties } },
        data: { values: { note: '', home: { street: '' } } },
      }),
      { answer },
    );
    await user.type(screen.getByLabelText(/^name/), 'x');
    await user.clear(screen.getByLabelText(/^name/));
    await pickAndUnpick(user);
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await user.type(screen.getByLabelText(/^lead/), 'a');
    await user.type(screen.getByLabelText(/^why/), 'b');
    await submit(user);
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-optional', {
        answer: { note: '', home: { street: '' }, lines: [''], lead: 'a', why: 'b', picks: [] },
      });
    });
  });

  it("is held by its schema's own checks", async () => {
    const user = userEvent.setup();
    const answer = vi.fn();
    renderCard(
      question({
        answer_format: 'form',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              picks: { ...picks, minItems: 2 },
              mail: { type: 'string', format: 'email' },
            },
          },
        },
        data: { values: { mail: '' } },
      }),
      { answer },
    );
    await pickAndUnpick(user);
    await submit(user);
    expect(await screen.findByText('must have at least 2 item(s)')).toBeInTheDocument();
    expect(screen.getByLabelText(/^mail/)).toBeInvalid();
    expect(answer).not.toHaveBeenCalled();
  });

  it('goes out of an elicitation as it stands', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <ElicitationForm
        message="Which?"
        schema={{ type: 'object', properties: { lines, picks } }}
        onSubmit={onSubmit}
      />,
    );
    await pickAndUnpick(user);
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await submit(user);
    expect(onSubmit).toHaveBeenCalledWith({ lines: [''], picks: [] });
  });
});
