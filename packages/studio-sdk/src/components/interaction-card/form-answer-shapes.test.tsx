import { screen, waitFor } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { type CardOptions, question, renderCard } from './test-question-card';

const how = { type: 'string', enum: ['call', 'mail', 'visit'] };
const number = { type: 'string', title: 'Number' };
const address = { type: 'string', title: 'Address' };
const object = (properties: object, required: string[], title?: string): object => ({
  type: 'object',
  title,
  properties,
  required,
});
const shownFor = (field: object, way: string): object => ({
  ...field,
  visibleWhen: { field: 'how', equals: way },
});
const call = object({ how, number }, ['number'], 'Call');
const quietCall = object({ how, number: shownFor(number, 'call') }, ['number'], 'Call');
const mail = object({ how, address: shownFor(address, 'mail') }, ['address'], 'Mail');
const other = object({ size: { type: 'integer' } }, ['size'], 'Other');

interface Reacting {
  readonly reactions: Record<string, unknown>;
  readonly react: CardOptions['react'];
}

type Reaction = ReturnType<typeof vi.fn<NonNullable<CardOptions['react']>>>;

/** The reaction's reply that gives `contact` this value. */
const setsContact = (contact: unknown): Reaction =>
  vi
    .fn<NonNullable<CardOptions['react']>>()
    .mockResolvedValue({ values: { contact }, options: {}, errors: {}, display: {} });

/** Draw the form of one field, `contact`, opened on `value`; no value opens it empty. */
function openForm(
  contact: object,
  value?: unknown,
  { reactions, react }: Partial<Reacting> = {},
): ReturnType<typeof vi.fn> {
  const answer = vi.fn().mockResolvedValue(undefined);
  renderCard(
    question({
      interaction_id: 'q-shape',
      answer_format: 'form',
      question: 'How shall we reach you?',
      format_payload: { schema: object({ contact }, ['contact']) },
      ...(value === undefined ? {} : { data: { values: { contact: value } } }),
      ...(reactions === undefined ? {} : { reactions }),
    }),
    { answer, react },
  );
  return answer;
}

async function choose(user: UserEvent, way: string): Promise<void> {
  await user.click(await screen.findByRole('radio', { name: way }));
}

async function pickShape(user: UserEvent, title: string): Promise<void> {
  await user.click(await screen.findByRole('combobox', { name: 'Variant' }));
  await user.click(await screen.findByRole('option', { name: title }));
}

async function submit(user: UserEvent): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Submit' }));
}

async function expectSent(answer: ReturnType<typeof vi.fn>, contact: unknown): Promise<void> {
  await waitFor(() => {
    expect(answer).toHaveBeenCalledWith('q-shape', { answer: { contact } });
  });
}

/** Submit with the address on the screen and empty is refused in words; with it filled, sent. */
async function expectAddressAsked(
  user: UserEvent,
  answer: ReturnType<typeof vi.fn>,
  sent: unknown,
): Promise<void> {
  await submit(user);
  expect(await screen.findByText('"address" is required')).toBeInTheDocument();
  expect(answer).not.toHaveBeenCalled();

  await user.type(screen.getByLabelText(/Address/), 'a@b.c');
  await submit(user);
  await expectSent(answer, sent);
}

describe('Form answer — a value that takes one of several shapes', () => {
  // Each opens on an answer that fits the mail shape best while it hides the address.
  describe.each<[string, object, string]>([
    ['one that always shows its field', call, 'visit'],
    ['one that hides its field too', quietCall, 'call'],
  ])('beside %s', (_kind, beside, opened) => {
    describe.each<[string, object[]]>([
      ['last', [beside, mail]],
      ['first', [mail, beside]],
    ])('listed %s', (_order, shapes) => {
      it('sends the answer it opened on, asking for no hidden field', async () => {
        const user = userEvent.setup();
        const answer = openForm({ anyOf: shapes }, { how: opened });

        expect(await screen.findByRole('combobox', { name: 'Variant' })).toHaveTextContent('Mail');
        expect(screen.queryByLabelText(/Number|Address/)).not.toBeInTheDocument();

        await submit(user);
        await expectSent(answer, { how: opened });
      });

      describe.each(['anyOf', 'oneOf'])('of %s', (union) => {
        it.each<[string, (way: object) => object, (values: object) => unknown]>([
          ['a field', (way) => way, (values) => values],
          ['a group', (way) => object({ home: way }, ['home']), (values) => ({ home: values })],
          ['a row', (way) => ({ type: 'array', items: way }), (values) => [values]],
          [
            'a shape inside a shape',
            (way) => ({ [union]: [other, object({ home: way }, ['home'], 'Home')] }),
            (values) => ({ home: values }),
          ],
        ])(
          'asks for the field the drawn shape comes to show: %s',
          async (_place, form, answered) => {
            const user = userEvent.setup();
            const answer = openForm(form({ [union]: shapes }), answered({ how: opened }));

            await choose(user, 'mail');
            await expectAddressAsked(user, answer, answered({ how: 'mail', address: 'a@b.c' }));
          },
        );
      });

      it('asks for it after the choice was changed there and back', async () => {
        const user = userEvent.setup();
        const answer = openForm({ anyOf: shapes }, { how: opened });

        await choose(user, 'mail');
        await choose(user, opened);
        await choose(user, 'mail');
        await expectAddressAsked(user, answer, { how: 'mail', address: 'a@b.c' });
      });

      it('asks for it in a form opened empty', async () => {
        const user = userEvent.setup();
        const answer = openForm({ anyOf: shapes });

        await pickShape(user, 'Mail');
        await choose(user, 'visit');
        await choose(user, 'mail');
        await expectAddressAsked(user, answer, { how: 'mail', address: 'a@b.c' });
      });

      it('keeps the shape picked by hand while its fields change', async () => {
        const user = userEvent.setup();
        openForm({ anyOf: shapes }, { how: opened });

        await pickShape(user, 'Call');
        await choose(user, 'visit');
        await choose(user, 'mail');

        expect(screen.getByRole('combobox', { name: 'Variant' })).toHaveTextContent('Call');
        expect(screen.queryByLabelText(/Address/)).not.toBeInTheDocument();
      });

      it('checks by the drawn shape a value a reaction hands back equal', async () => {
        const user = userEvent.setup();
        const react = setsContact({ how: 'mail' });
        const answer = openForm(
          { anyOf: shapes },
          { how: opened },
          { reactions: { field_changed: ['contact'] }, react },
        );

        await choose(user, 'mail');
        await waitFor(() => {
          expect(react).toHaveBeenCalled();
        });

        expect(screen.getByRole('combobox', { name: 'Variant' })).toHaveTextContent('Mail');
        react.mockResolvedValue({ values: {}, options: {}, errors: {}, display: {} });
        await expectAddressAsked(user, answer, { how: 'mail', address: 'a@b.c' });
      });

      it('checks by its own shape a value the submit reaction sets', async () => {
        const user = userEvent.setup();
        const set = { how: 'mail', address: 'x@y.z' };
        const answer = openForm({ anyOf: shapes }, undefined, {
          reactions: { submitted: true },
          react: setsContact(set),
        });

        await pickShape(user, 'Call');
        await choose(user, 'call');
        await user.type(screen.getByLabelText(/Number/), '1');
        await submit(user);
        await expectSent(answer, set);
      });

      it('checks a row by the shape it is drawn in after the row above is removed', async () => {
        const user = userEvent.setup();
        const answer = openForm({ type: 'array', items: { anyOf: shapes } }, [
          { how: 'mail', address: 'x@y.z' },
          { how: opened },
        ]);

        const [, lower] = await screen.findAllByRole('radio', { name: 'mail' });
        if (lower === undefined) throw new Error('The form draws one row, not two.');
        await user.click(lower);
        await user.click(screen.getByRole('button', { name: 'Remove Item 1' }));
        await expectAddressAsked(user, answer, [{ how: 'mail', address: 'a@b.c' }]);
      });
    });
  });

  it('asks for the field in a shape that is itself one of several', async () => {
    const user = userEvent.setup();
    const answer = openForm(
      { anyOf: [other, { title: 'Way', oneOf: [call, mail] }] },
      { how: 'visit' },
    );

    await choose(user, 'mail');
    await expectAddressAsked(user, answer, { how: 'mail', address: 'a@b.c' });
  });

  it('asks for it on a page of its own', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    renderCard(
      question({
        interaction_id: 'q-shape',
        answer_format: 'form',
        question: 'How shall we reach you?',
        format_payload: {
          schema: object({ contact: { anyOf: [call, mail] }, note: { type: 'string' } }, [
            'contact',
          ]),
        },
        data: { values: { contact: { how: 'visit' } } },
        pages: [
          { title: 'Contact', elements: [{ kind: 'field', name: 'contact' }] },
          { title: 'Note', elements: [{ kind: 'field', name: 'note' }] },
        ],
      }),
      { answer },
    );

    await choose(user, 'mail');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('"address" is required')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Address/), 'a@b.c');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(await screen.findByRole('button', { name: 'Submit' }));
    await expectSent(answer, { how: 'mail', address: 'a@b.c' });
  });
});
