import type { AnswerFormat, ApiClient } from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { answeringControlOf } from './interaction-card';
import { MALFORMED, question, renderCard, type SentQuestion, XSS } from './test-question-card';

type Answer = ApiClient['answerInteraction'];

const landed = () =>
  vi.fn<Answer>().mockResolvedValue({ interaction_id: 'q-1', status: 'answered' });

const refused = (message: string) =>
  vi.fn<Answer>().mockRejectedValue(Object.assign(new Error(message), { status: 409 }));

const held = () => vi.fn<Answer>(() => new Promise<never>(() => undefined));

describe("InteractionCard — each format's value is sent as the answer", () => {
  it('text: the typed text, once it has non-whitespace content', async () => {
    const user = userEvent.setup();
    const answer = landed();
    renderCard(question({ question: 'Name?' }), { answer });
    const control = screen.getByLabelText('Your answer');
    const submit = screen.getByRole('button', { name: 'Submit' });
    expect(control.tagName).toBe('TEXTAREA');
    expect(submit).toBeDisabled();
    await user.type(control, '   ');
    expect(submit).toBeDisabled();
    await user.type(control, 'Ada');
    await user.click(submit);
    expect(answer).toHaveBeenCalledExactlyOnceWith('q-1', { answer: '   Ada' });
  });

  it.each([
    ['Yes', true],
    ['No', false],
  ])('confirm: %s sends %s', async (name, value) => {
    const user = userEvent.setup();
    const answer = landed();
    renderCard(question({ answer_format: 'confirm', question: 'Proceed?' }), { answer });
    await user.click(screen.getByRole('button', { name }));
    expect(answer).toHaveBeenCalledExactlyOnceWith('q-1', { answer: value });
  });

  it('select: the chosen option', async () => {
    const user = userEvent.setup();
    const answer = landed();
    renderCard(
      question({
        answer_format: 'select',
        question: 'Pick a colour',
        format_payload: { options: ['red', 'green', 'blue'] },
      }),
      { answer },
    );
    await user.click(screen.getByRole('radio', { name: 'green' }));
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(answer).toHaveBeenCalledExactlyOnceWith('q-1', { answer: 'green' });
  });

  it('form: the filled object', async () => {
    const user = userEvent.setup();
    const answer = landed();
    renderCard(
      question({
        answer_format: 'form',
        question: 'Fill this in',
        format_payload: {
          schema: {
            type: 'object',
            properties: { name: { type: 'string' } },
            required: ['name'],
          },
        },
      }),
      { answer },
    );
    await user.type(screen.getByLabelText('name'), 'Ada');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(answer).toHaveBeenCalledExactlyOnceWith('q-1', { answer: { name: 'Ada' } });
  });
});

describe("InteractionCard — a text question's suggested replies", () => {
  const replies = { format_payload: { options: ['On my way', 'Later'] } };

  it('stand beside the text box, and a tap answers with the text of the one tapped', async () => {
    const answer = held();
    renderCard(question(replies), { answer });
    const group = screen.getByRole('group', { name: 'Suggested replies' });
    const first = within(group).getByRole('button', { name: 'On my way' });
    const second = within(group).getByRole('button', { name: 'Later' });
    await userEvent.setup().click(second);
    expect(answer).toHaveBeenCalledExactlyOnceWith('q-1', { answer: 'Later' });

    expect(second).toHaveAccessibleName('Submitting…');
    expect(second).toHaveFocus();
    expect(first).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled();
    expect(screen.getByLabelText('Your answer')).toBeDisabled();
  });

  it('constrain nothing: a typed text is still the answer', async () => {
    const user = userEvent.setup();
    const answer = held();
    renderCard(question(replies), { answer });
    await user.type(screen.getByLabelText('Your answer'), 'Never');
    const submit = screen.getByRole('button', { name: 'Submit' });
    await user.click(submit);
    expect(answer).toHaveBeenCalledExactlyOnceWith('q-1', { answer: 'Never' });
    expect(submit).toHaveAccessibleName('Submitting…');
    expect(screen.getByRole('button', { name: 'On my way' })).toBeDisabled();
  });

  it('leave the text box as the control that answers', () => {
    const { container } = renderCard(question(replies));
    expect(answeringControlOf(container)).toBe(screen.getByLabelText('Your answer'));
  });

  it.each([
    ['no list', {}],
    ['a null list', { options: null }],
    ['an empty list', { options: [] }],
  ])('are not drawn for a question with %s', (_, format_payload) => {
    renderCard(question({ format_payload }));
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveAccessibleName('Submit');
  });

  it('that are no list of texts are said to be malformed, over a text box that answers', async () => {
    const user = userEvent.setup();
    const answer = landed();
    renderCard(question({ format_payload: { options: ['Later', 3] } }), { answer });
    expect(screen.getByRole('alert')).toHaveTextContent(
      "This question's suggested replies are malformed and are not shown.",
    );
    await user.type(screen.getByLabelText('Your answer'), 'Later');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(answer).toHaveBeenCalledExactlyOnceWith('q-1', { answer: 'Later' });
  });
});

describe('InteractionCard — sending, refused, answered', () => {
  const openForm = { schema: { type: 'object', properties: { note: { type: 'string' } } } };
  const type = async (label: string): Promise<void> => {
    await userEvent.setup().type(screen.getByLabelText(label), 'x');
  };
  const sends: readonly (readonly [string, SentQuestion, string, () => Promise<void>])[] = [
    ['free', { answer_format: 'free' }, 'Submit', () => type('Your answer')],
    ['text', { answer_format: 'text' }, 'Submit', () => type('Your answer')],
    [
      'text, a suggested reply',
      { answer_format: 'text', format_payload: { options: ['Later', 'Now'] } },
      'Later',
      () => Promise.resolve(),
    ],
    ['confirm, yes', { answer_format: 'confirm' }, 'Yes', () => Promise.resolve()],
    ['confirm, no', { answer_format: 'confirm' }, 'No', () => Promise.resolve()],
    [
      "confirm, the sender's own label",
      { answer_format: 'confirm', wording: { answer: { confirm: 'Approve' } } },
      'Approve',
      () => Promise.resolve(),
    ],
    [
      'select',
      { answer_format: 'select', format_payload: { options: ['red', 'green'] } },
      'Submit',
      () => userEvent.setup().click(screen.getByRole('radio', { name: 'red' })),
    ],
    [
      'form',
      { answer_format: 'form', format_payload: openForm },
      'Submit',
      () => Promise.resolve(),
    ],
    [
      'form, stepped',
      {
        answer_format: 'form',
        format_payload: openForm,
        pages: [{ title: 'Note', elements: [{ kind: 'field', name: 'note' }] }],
      },
      'Submit',
      () => Promise.resolve(),
    ],
  ];

  it.each(sends)(
    '%s: the pressed button keeps focus, takes no press and says "Submitting…" once',
    async (_, sent, name, fill) => {
      const user = userEvent.setup();
      const answer = held();
      renderCard(question(sent), { answer, onCancel: vi.fn() });
      await fill();
      const pressed = screen.getByRole('button', { name });
      pressed.focus();
      await user.keyboard('{Enter}');

      expect(pressed).toHaveFocus();
      expect(pressed).toHaveAccessibleName('Submitting…');
      expect(pressed).toHaveAttribute('aria-disabled', 'true');
      const said = screen.getAllByRole('status').filter((region) => region.textContent !== '');
      expect(said.map((region) => region.textContent)).toEqual(['Submitting…']);
      for (const other of screen.getAllByRole('button')) {
        if (other !== pressed) expect(other).toBeDisabled();
      }

      await user.keyboard('{Enter}');
      await user.click(pressed);
      expect(answer).toHaveBeenCalledTimes(1);
    },
  );

  it.each(sends)(
    '%s: a refusal brings the label back, the focus still on it',
    async (_, sent, name, fill) => {
      renderCard(question(sent), { answer: refused('Interaction already answered') });
      await fill();
      const pressed = screen.getByRole('button', { name });
      await userEvent.setup().click(pressed);
      expect(await screen.findByText('Interaction already answered')).toBeInTheDocument();
      expect(pressed).toHaveAccessibleName(name);
      expect(pressed).toHaveFocus();
      expect(pressed).not.toHaveAttribute('aria-disabled');
      expect(pressed).toBeEnabled();
    },
  );

  it("shows a refusal in the server's words and stays open", async () => {
    const user = userEvent.setup();
    renderCard(question({ answer_format: 'confirm' }), {
      answer: refused('Interaction already answered'),
    });
    await user.click(screen.getByRole('button', { name: 'Yes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Interaction already answered');
    expect(screen.getByRole('button', { name: 'Yes' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Yes' })).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('button', { name: 'No' })).toBeEnabled();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])(
    'answered, sensitive %s: the state alone, with the not-stored note %i times',
    (sensitive, notes) => {
      renderCard(question({ answered: true, sensitive, wording: MALFORMED }), {
        onCancel: vi.fn(),
      });
      expect(screen.getByTestId('interaction-answered')).toHaveTextContent('Answered');
      expect(screen.queryAllByText('content not stored')).toHaveLength(notes);
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );
});

describe('InteractionCard — the focus as the answer lands', () => {
  const ask = question({ answer_format: 'confirm', question: 'Proceed?' });

  it('returns from the pressed button to the card', async () => {
    const { update } = renderCard(ask, { answer: held() });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Yes' }));
    update({ ...ask, answered: true });
    await waitFor(() => {
      expect(screen.getByTestId('interaction-card')).toHaveFocus();
    });
  });

  it('stands where the page placed it', async () => {
    const placed = document.createElement('button');
    document.body.append(placed);
    const { update } = renderCard(ask, { answer: held() });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Yes' }));
    update({ ...ask, answered: true });
    placed.focus();
    await Promise.resolve();
    expect(placed).toHaveFocus();
    expect(screen.getByTestId('interaction-card')).not.toHaveAttribute('tabindex');
    placed.remove();
  });
});

describe('InteractionCard — the control that answers', () => {
  const answering = (sent: SentQuestion): HTMLElement | undefined =>
    answeringControlOf(renderCard(question(sent), { onCancel: vi.fn() }).container);

  it('free: the textarea', () => {
    expect(answering({ answer_format: 'free' })).toBe(screen.getByLabelText('Your answer'));
  });

  it('text: the textbox', () => {
    expect(answering({ answer_format: 'text' })).toBe(screen.getByRole('textbox'));
  });

  it('confirm: the first button', () => {
    expect(answering({ answer_format: 'confirm' })).toBe(
      screen.getByRole('button', { name: 'Yes' }),
    );
  });

  it('select: the first choice', () => {
    expect(
      answering({ answer_format: 'select', format_payload: { options: ['red', 'green'] } }),
    ).toBe(screen.getByRole('radio', { name: 'red' }));
  });

  it('form: the first field', () => {
    const properties = { name: { type: 'string' }, note: { type: 'string' } };
    expect(
      answering({
        answer_format: 'form',
        format_payload: { schema: { type: 'object', properties } },
      }),
    ).toBe(screen.getByLabelText('name'));
  });

  const external = {
    answer_format: 'external',
    format_payload: { url: 'https://example.com/allow' },
  } as const;

  it('external: the link', () => {
    expect(answering(external)).toBe(screen.getByRole('link'));
  });

  it('a verified external question: none', () => {
    expect(answering({ ...external, server_verified: true })).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Cancel question' })).toBeInTheDocument();
  });

  it('a question whose control is malformed: none', () => {
    expect(answering({ answer_format: 'select', format_payload: {} })).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Cancel question' })).toBeInTheDocument();
  });

  it('an answered question: none', () => {
    const { container } = renderCard(
      question({ answer_format: 'confirm', answered: true, payload: { colour: 'blue' } }),
    );
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeInTheDocument();
    expect(answeringControlOf(container)).toBeUndefined();
  });

  it('passes over the copy button of a structured payload and a link shown with the question', () => {
    const control = answering({
      answer_format: 'confirm',
      payload: { colour: 'blue' },
      media: [{ kind: 'link', url: 'https://example.com/plan', caption: 'The plan' }],
    });
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /The plan/ })).toBeInTheDocument();
    expect(control).toBe(screen.getByRole('button', { name: 'Yes' }));
  });
});

describe('InteractionCard — "Cancel question"', () => {
  it('asks the page, sending nothing itself', async () => {
    const user = userEvent.setup();
    const answer = landed();
    const onCancel = vi.fn();
    renderCard(question({}), { answer, onCancel });
    await user.click(screen.getByRole('button', { name: 'Cancel question' }));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(answer).not.toHaveBeenCalled();
  });

  it('is not drawn where the page supplies no cancel', () => {
    renderCard(question({}));
    expect(screen.queryByRole('button', { name: 'Cancel question' })).not.toBeInTheDocument();
  });
});

describe('InteractionCard — a session that may not answer', () => {
  afterEach(() => {
    globalThis.sessionStorage.clear();
  });

  const OUTSIDE = 'Answering this question is outside your access.';

  it.each<[AnswerFormat, SentQuestion]>([
    ['text', {}],
    ['free', {}],
    ['confirm', {}],
    ['select', { format_payload: { options: ['red', 'green'] } }],
    [
      'form',
      {
        format_payload: { schema: { type: 'object', properties: { day: { type: 'string' } } } },
      },
    ],
  ])('%s: a line stands for the controls; the ask stays whole', async (format, sent) => {
    renderCard(
      question({
        question: 'Which one?',
        answer_format: format,
        payload: { colour: 'blue' },
        channel: 'relay',
        media: [{ kind: 'link', url: 'https://example.com/plan', caption: 'The plan' }],
        wording: MALFORMED,
        ...sent,
      }),
      { mayAnswer: false },
    );
    const card = screen.getByTestId('interaction-card');
    expect(await within(card).findByText(OUTSIDE)).toHaveAttribute('role', 'status');
    expect(card.querySelector('input, textarea, select')).toBeNull();
    expect(within(card).getAllByRole('button')).toEqual([
      within(card).getByRole('button', { name: 'Copy code' }),
    ]);
    expect(answeringControlOf(card)).toBeUndefined();
    expect(screen.queryByTestId('malformed-payload')).not.toBeInTheDocument();
    expect(within(card).getByText('Which one?')).toBeInTheDocument();
    expect(within(card).getByText('via relay')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: /The plan/ })).toBeInTheDocument();
  });

  it('external: its link, and its wait for a server callback, stay as they are', () => {
    const external = question({
      answer_format: 'external',
      format_payload: { url: 'https://example.com/sign' },
    });
    const { update } = renderCard(external, { mayAnswer: false });
    expect(screen.getByRole('link')).toHaveAttribute('href', 'https://example.com/sign');
    expect(screen.queryByText(OUTSIDE)).not.toBeInTheDocument();
    update({ ...external, server_verified: true });
    expect(screen.getByTestId('verified-callback-pending')).toBeInTheDocument();
    expect(screen.queryByText(OUTSIDE)).not.toBeInTheDocument();
  });

  it('keeps "Cancel question" where the page supplies it', () => {
    renderCard(question({}), { mayAnswer: false, onCancel: vi.fn() });
    expect(screen.getByRole('button', { name: 'Cancel question' })).toBeInTheDocument();
  });
});

describe('InteractionCard — a structured ask', () => {
  const payload = { command: 'rm notes.txt', question: 'not read', nested: { paths: ['a'] } };

  it('shows the payload whole as formatted JSON under the question', () => {
    const { container } = renderCard(question({ question: 'Run this?', payload }));
    const code = container.querySelector('pre code');
    expect(code?.textContent).toBe(JSON.stringify(payload, null, 2));
    const text = screen.getByText('Run this?');
    expect(text.compareDocumentPosition(code as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('shows the payload alone where the question has no text', () => {
    const { container } = renderCard(question({ payload }));
    expect(container.querySelector('pre code')).not.toBeNull();
    expect(screen.getByTestId('interaction-card').querySelector('p')).toBeNull();
  });

  it('shows no block where the ask carries no payload', () => {
    const { container } = renderCard(question({ question: 'Name?' }));
    expect(container.querySelector('pre')).toBeNull();
  });
});

describe('InteractionCard — malformed blocks', () => {
  it('shows the notice of a malformed wording and stays answerable with the default words', async () => {
    const user = userEvent.setup();
    const answer = landed();
    renderCard(question({ answer_format: 'confirm', wording: MALFORMED }), { answer });
    expect(screen.getByTestId('malformed-payload')).toHaveTextContent(
      "This question's wording is malformed: the default words are shown.",
    );
    expect(screen.getByRole('button', { name: 'No' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledExactlyOnceWith('q-1', { answer: true });
    });
  });

  it('shows no notice for a wording that parsed', () => {
    renderCard(question({ wording: { answer: { submit: 'Send' } } }));
    expect(screen.queryByTestId('malformed-payload')).not.toBeInTheDocument();
  });

  it.each([
    ['radios', 5, { radio: 5, combobox: 0 }],
    ['a dropdown', 6, { radio: 0, combobox: 1 }],
  ])('draws a select question as %s at %i choices', (_, count, drawn) => {
    const options = ['a', 'b', 'c', 'd', 'e', 'f'].slice(0, count);
    renderCard(question({ answer_format: 'select', format_payload: { options } }));
    expect(screen.queryAllByRole('radio')).toHaveLength(drawn.radio);
    expect(screen.queryAllByRole('combobox')).toHaveLength(drawn.combobox);
  });

  it.each([
    ['no list', 'not-an-array'],
    ['a list that is not all text', ['red', 3]],
  ])('shows the notice in place of a select whose options are %s', (_, options) => {
    renderCard(question({ answer_format: 'select', format_payload: { options } }));
    expect(screen.getByTestId('malformed-payload')).toHaveAttribute('role', 'alert');
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
  });

  it.each([
    ['schema', { format_payload: { schema: 'x' } }, 'its schema must be an object.'],
    ['data', { data: MALFORMED }, 'its prefilled data is not in the expected shape.'],
    ['pages', { pages: MALFORMED }, 'its pages are not in the expected shape.'],
    ['reactions', { reactions: MALFORMED }, 'its reactions are not in the expected shape.'],
  ])('shows the notice in place of a form with a malformed %s', (_, block, words) => {
    renderCard(
      question({
        answer_format: 'form',
        format_payload: { schema: { type: 'object', properties: { day: { type: 'string' } } } },
        ...block,
      }),
    );
    expect(screen.getByTestId('malformed-payload')).toHaveTextContent(
      `This form question is malformed: ${words}`,
    );
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
  });
});

describe("InteractionCard — the sender's words", () => {
  it('select: the choice label on the field and its picker, the submit word on the button', () => {
    renderCard(
      question({
        answer_format: 'select',
        format_payload: { options: ['red', 'green', 'blue', 'black', 'white', 'grey'] },
        wording: { choice: { label: 'Pick your colour' }, answer: { submit: 'Send pick' } },
      }),
    );
    const picker = screen.getByRole('combobox', { name: 'Pick your colour' });
    expect(within(picker).getByText('Pick your colour…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send pick' })).toBeInTheDocument();
  });

  it('confirm: its two words on the two buttons', () => {
    renderCard(
      question({
        answer_format: 'confirm',
        wording: { answer: { confirm: 'Approve', decline: 'No thanks' } },
      }),
    );
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Approve',
      'No thanks',
    ]);
  });

  it('text: the reply hint as placeholder, the submit word on the button', () => {
    renderCard(
      question({
        wording: { answer: { reply_hint: 'Type your full name', submit: 'Send answer' } },
      }),
    );
    expect(screen.getByLabelText('Your answer')).toHaveAttribute(
      'placeholder',
      'Type your full name',
    );
    expect(screen.getByRole('button', { name: 'Send answer' })).toBeInTheDocument();
  });
});

describe('channel-delivered interaction — "via <channel>" badge', () => {
  it('shows a "via telegram" badge when the add frame carries a channel', async () => {
    renderCard(question({ channel: 'telegram' }));

    const badge = screen.getByTestId('interaction-channel');
    expect(badge).toHaveTextContent('via telegram');
  });

  it('renders no channel badge for an inbox-only question (no channel field)', async () => {
    renderCard(question({}));

    expect(screen.queryByTestId('interaction-channel')).not.toBeInTheDocument();
  });

  it('keeps the channel badge on the answered card (delivery info survives the flip)', async () => {
    renderCard(question({ channel: 'telegram', answered: true }));

    expect(screen.getByTestId('interaction-answered')).toBeInTheDocument();
    expect(screen.getByTestId('interaction-channel')).toHaveTextContent('via telegram');
  });
});

describe('interaction attribution — recipient / audience / origin badges', () => {
  it('shows all three attribution badges when the add frame carries them', async () => {
    renderCard(
      question({
        recipient: 'wa:+15551234',
        audience: 'user-42',
        origin: 'run-abc',
      }),
    );

    expect(screen.getByTestId('interaction-recipient')).toHaveTextContent('to wa:+15551234');
    expect(screen.getByTestId('interaction-audience')).toHaveTextContent('for user-42');
    expect(screen.getByTestId('interaction-origin')).toHaveTextContent('run run-abc');
  });

  it('shows only the attribution fields the frame carries', async () => {
    renderCard(question({ origin: 'run-abc' }));

    expect(screen.getByTestId('interaction-attribution')).toBeInTheDocument();
    expect(screen.getByTestId('interaction-origin')).toHaveTextContent('run run-abc');
    expect(screen.queryByTestId('interaction-recipient')).not.toBeInTheDocument();
    expect(screen.queryByTestId('interaction-audience')).not.toBeInTheDocument();
  });

  it('renders no attribution block when the frame carries none (card unchanged)', async () => {
    renderCard(question({}));

    expect(screen.getByTestId('interaction-card')).toBeInTheDocument();
    expect(screen.queryByTestId('interaction-attribution')).not.toBeInTheDocument();
  });

  it('keeps the attribution badges on the answered card (they survive the flip)', async () => {
    renderCard(
      question({
        recipient: 'wa:+15551234',
        audience: 'user-42',
        origin: 'run-abc',
        answered: true,
      }),
    );

    expect(screen.getByTestId('interaction-answered')).toBeInTheDocument();
    expect(screen.getByTestId('interaction-recipient')).toHaveTextContent('to wa:+15551234');
    expect(screen.getByTestId('interaction-audience')).toHaveTextContent('for user-42');
    expect(screen.getByTestId('interaction-origin')).toHaveTextContent('run run-abc');
  });
});

describe('untrusted payloads — XSS is never a live sink', () => {
  const formats: readonly (readonly [AnswerFormat, Record<string, unknown>])[] = [
    ['text', {}],
    ['free', {}],
    ['confirm', {}],
    ['select', { options: ['a'] }],
    ['form', { schema: { type: 'object', properties: {} } }],
    ['external', { url: 'https://example.com' }],
  ];

  it.each(formats)('escapes a <script> prompt in the %s renderer', async (format, payload) => {
    const { container } = renderCard(
      question({
        interaction_id: `q-${format}`,
        answer_format: format,
        question: XSS,
        format_payload: payload,
      }),
    );
    // The literal markup is present as TEXT, and no <script> element was created.
    expect(screen.getByText(XSS)).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
  });

  it('escapes a <script> select option label', async () => {
    const { container } = renderCard(
      question({
        interaction_id: 'q-select-xss',
        answer_format: 'select',
        question: 'Pick',
        format_payload: { options: [XSS] },
      }),
    );
    expect(screen.getByText(XSS)).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
  });

  it('escapes a <script> form schema title', async () => {
    const { container } = renderCard(
      question({
        interaction_id: 'q-form-xss',
        answer_format: 'form',
        question: 'Fill',
        format_payload: {
          schema: { type: 'object', properties: { field: { type: 'string', title: XSS } } },
        },
      }),
    );
    expect(screen.getAllByText(XSS).length).toBeGreaterThan(0);
    expect(container.querySelector('script')).toBeNull();
  });

  it('escapes markup in a structured payload', () => {
    const { container } = renderCard(question({ payload: { note: XSS } }));
    expect(container.querySelector('code')).toHaveTextContent(XSS);
    expect(container.querySelector('script')).toBeNull();
  });
});
