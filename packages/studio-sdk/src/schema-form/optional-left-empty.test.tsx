import { render, screen, waitFor, within } from '@testing-library/react';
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

  it("is not in the answer of a question's form, unless it shows another field", async () => {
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
        answer: { note: '', lines: [''], lead: 'a', why: 'b' },
      });
    });
  });

  it('does not hold the form, whatever its schema asks of a filled one', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    renderCard(
      question({
        interaction_id: 'q-emptied',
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
    await user.type(screen.getByLabelText(/^mail/), 'a@b');
    await user.clear(screen.getByLabelText(/^mail/));
    await submit(user);
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-emptied', { answer: {} });
    });
  });

  it('is not in the answer of an elicitation', async () => {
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
    expect(onSubmit).toHaveBeenCalledWith({});
  });
});

describe('an optional field that takes null', () => {
  const orNull = (schema: JsonSchema): JsonSchema => ({ anyOf: [schema, { type: 'null' }] });
  const schema: JsonSchema = {
    type: 'object',
    properties: {
      lines: orNull(lines),
      picks: orNull(picks),
      env: orNull({ type: 'object', additionalProperties: text }),
      home: orNull({ type: 'object', properties: { street: text } }),
      office: { type: 'object', properties: { rooms: orNull(lines) } },
    },
  };
  const none = { lines: [], picks: [], env: {}, home: {}, office: { rooms: [] } };

  const notSet = (name: string): HTMLElement =>
    within(screen.getByRole('group', { name })).getByRole('checkbox', { name: 'Not set' });

  /** The answer a form gives once it is submitted, at each door a person fills one. */
  const doors: [string, () => (user: ReturnType<typeof userEvent.setup>) => Promise<unknown>][] = [
    [
      'an elicitation',
      () => {
        const onSubmit = vi.fn();
        render(<ElicitationForm message="Which?" schema={schema} onSubmit={onSubmit} />);
        return async (user) => {
          await submit(user);
          return onSubmit.mock.lastCall?.[0] as unknown;
        };
      },
    ],
    [
      "a question's card",
      () => {
        const answer = vi.fn().mockResolvedValue(undefined);
        renderCard(
          question({
            interaction_id: 'q-none',
            answer_format: 'form',
            format_payload: { schema },
          }),
          { answer },
        );
        return async (user) => {
          await submit(user);
          await waitFor(() => {
            expect(answer).toHaveBeenCalledOnce();
          });
          return (answer.mock.lastCall?.[1] as { answer: unknown }).answer;
        };
      },
    ],
  ];

  it.each(doors)('is in the answer of %s as none once Not set is unticked', async (_, open) => {
    const user = userEvent.setup();
    const answered = open();
    for (const name of ['lines', 'picks', 'env', 'home', 'rooms']) await user.click(notSet(name));
    expect(await answered(user)).toEqual(none);
  });

  it.each(doors)('is not in the answer of %s with a blank row alone', async (_, open) => {
    const user = userEvent.setup();
    const answered = open();
    for (const name of ['lines', 'rooms']) {
      const list = within(screen.getByRole('group', { name }));
      await user.click(list.getByRole('button', { name: 'Add item' }));
    }
    expect(await answered(user)).toEqual({});
  });

  it.each(doors)('is not in the answer of %s while Not set is marked', async (_, open) => {
    const user = userEvent.setup();
    const answered = open();
    await user.click(notSet('lines'));
    await user.click(notSet('lines'));
    expect(await answered(user)).toEqual({});
  });
});
