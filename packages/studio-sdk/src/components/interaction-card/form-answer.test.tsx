import type { DisplayBlock, FormUpdate, ReactionEvent } from '@tai42/api-client';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import type { StreamInteraction } from '../../hooks/interactions-stream';
import { ATTACHMENTS_ONLY_SCHEMA, refuseTypedEntry } from '../../schema-form/test-attachment-form';
import { deferred } from '../../testing';
import { MALFORMED, question, renderCard, type SentData } from './test-question-card';

describe('Form answer — per-send values, options and pages', () => {
  /** A generic form: the abstract shape the design's example uses. */
  const detailsSchema = {
    type: 'object',
    properties: {
      date: { type: 'string' },
      count: { type: 'integer' },
      notes: { type: 'string' },
    },
  };

  it('prefills the form controls from per-send data.values, and submits them', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-form-data',
        answer_format: 'form',
        question: 'Fill in the details',
        format_payload: {
          schema: {
            type: 'object',
            properties: { count: { type: 'integer' }, notes: { type: 'string' } },
          },
        },
        data: { values: { count: 2, notes: 'note text' } },
      }),
      { answer },
    );

    expect(await screen.findByLabelText('count')).toHaveValue(2);
    expect(screen.getByLabelText('notes')).toHaveValue('note text');

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-form-data', {
        answer: {
          count: 2,
          notes: 'note text',
        },
      });
    });
  });

  it('renders the native date/time controls per `format` and round-trips the ISO value on submit', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-form-formats',
        answer_format: 'form',
        question: 'Pick the moment',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              day: { type: 'string', format: 'date' },
              at: { type: 'string', format: 'time' },
              ts: { type: 'string', format: 'date-time' },
            },
          },
        },
        data: { values: { day: '2024-05-01' } },
      }),
      { answer },
    );

    const day = await screen.findByLabelText('day');
    expect(day).toHaveAttribute('type', 'date');
    expect(day).toHaveValue('2024-05-01');
    expect(screen.getByLabelText('at')).toHaveAttribute('type', 'time');
    expect(screen.getByLabelText('ts')).toHaveAttribute('type', 'datetime-local');

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-form-formats', { answer: { day: '2024-05-01' } });
    });
  });

  it('draws each per-send choice by its name and its second line, a value with no name as itself', async () => {
    renderCard(
      question({
        interaction_id: 'q-form-opts-names',
        answer_format: 'form',
        question: 'Fill in the details',
        format_payload: { schema: { type: 'object', properties: { date: { type: 'string' } } } },
        data: {
          options: {
            date: [
              { value: 'a', label: 'Option A', description: 'The first choice' },
              { value: 'b', description: '  ' },
              { value: 'c', label: 'Option C' },
              { value: 'd', label: 'Option D', description: null },
            ],
          },
        },
      }),
    );

    expect(await screen.findByRole('radio', { name: 'Option A — The first choice' })).toBeVisible();
    for (const name of ['b', 'Option C', 'Option D']) {
      expect(screen.getByRole('radio', { name })).toBeVisible();
    }
  });

  it('draws a per-send list by the control its field asks for', async () => {
    const list = (count: number): { value: string; label: string }[] =>
      Array.from({ length: count }, (_, i) => ({
        value: `v${String(i)}`,
        label: `Choice ${String(i)}`,
      }));
    renderCard(
      question({
        interaction_id: 'q-form-opts-asked',
        answer_format: 'form',
        question: 'Fill in the details',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              few: { type: 'string', control: 'dropdown' },
              many: { type: 'string', control: 'radio' },
            },
          },
        },
        data: { options: { few: list(2), many: list(8) }, values: { few: 'v1' } },
      }),
    );

    expect(await screen.findByRole('combobox', { name: 'few' })).toHaveTextContent('Choice 1');
    expect(screen.getAllByRole('radio')).toHaveLength(8);
  });

  it('renders a re-optioned field as a choice of the per-send values, not a free control', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-form-opts-control',
        answer_format: 'form',
        question: 'Fill in the details',
        format_payload: { schema: { type: 'object', properties: { date: { type: 'string' } } } },
        data: {
          options: {
            date: [
              { value: 'a', label: 'Option A' },
              { value: 'b', label: 'Option B' },
            ],
          },
        },
      }),
      { answer },
    );

    // The published `date` was a free string; with a per-send option list it is now a
    // choice control offering exactly the send's values — no free text input to type an
    // out-of-list value into. (A short enum renders as radios; SchemaForm falls back to a
    // select above the radio threshold of five options.)
    expect(await screen.findByRole('radio', { name: 'Option A' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Option B' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'date' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Option A' }));
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-form-opts-control', { answer: { date: 'a' } });
    });
  });

  it('renders a select for a re-optioned field above the radio threshold of per-send values', async () => {
    renderCard(
      question({
        interaction_id: 'q-form-opts-select',
        answer_format: 'form',
        question: 'Fill in the details',
        format_payload: { schema: { type: 'object', properties: { date: { type: 'string' } } } },
        data: {
          options: {
            date: [
              { value: 'a' },
              { value: 'b' },
              { value: 'c' },
              { value: 'd' },
              { value: 'e' },
              { value: 'f' },
            ],
          },
        },
      }),
    );

    // Six values exceed SchemaForm's radio threshold (5), so the choice renders as a select.
    expect(await screen.findByRole('combobox', { name: 'date' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'date' })).not.toBeInTheDocument();
  });

  it('prefills a re-optioned field with the send value when it is one of the choices', async () => {
    renderCard(
      question({
        interaction_id: 'q-form-opts-prefill',
        answer_format: 'form',
        question: 'Fill in the details',
        format_payload: { schema: { type: 'object', properties: { date: { type: 'string' } } } },
        data: {
          values: { date: 'b' },
          options: {
            date: [
              { value: 'a', label: 'Option A' },
              { value: 'b', label: 'Option B' },
            ],
          },
        },
      }),
    );

    // A prefill inside the per-send set selects that choice. The ask door validates
    // every prefill against the effective (re-optioned) schema before delivery, so a
    // prefill OUTSIDE the set can never reach the preview — no in-preview case for it.
    const selected = await screen.findByRole('radio', { name: 'Option B' });
    expect(selected).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Option A' })).not.toBeChecked();
  });

  it('leaves a field with no per-send options as its unchanged control', async () => {
    renderCard(
      question({
        interaction_id: 'q-form-opts-mixed',
        answer_format: 'form',
        question: 'Fill in the details',
        format_payload: {
          schema: {
            type: 'object',
            properties: { date: { type: 'string' }, notes: { type: 'string' } },
          },
        },
        data: {
          options: { date: [{ value: 'a' }, { value: 'b' }] },
        },
      }),
    );

    // `date` becomes a choice; `notes` (no per-send list) stays a free text control.
    expect(await screen.findByRole('radio', { name: 'a' })).toBeInTheDocument();
    expect(screen.getByLabelText('notes')).toHaveValue('');
    expect(screen.queryByRole('textbox', { name: 'date' })).not.toBeInTheDocument();
  });

  it('re-options an array-of-strings field into a multi-select of the send values', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-form-opts-array',
        answer_format: 'form',
        question: 'Fill in the details',
        format_payload: {
          schema: {
            type: 'object',
            properties: { tags: { type: 'array', items: { type: 'string' } } },
          },
        },
        data: {
          options: {
            tags: [
              { value: 'x', label: 'Ex' },
              { value: 'y', label: 'Why' },
            ],
          },
        },
      }),
      { answer },
    );

    // The per-send list lands on the array's ITEMS, giving a fixed option set, so the
    // array draws as a multi-select (a checkbox per choice, by its name) rather than the add/remove
    // control — one consistent field definition across channels.
    expect(await screen.findByRole('checkbox', { name: 'Ex' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Why' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add item' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Why' }));
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-form-opts-array', { answer: { tags: ['y'] } });
    });
  });

  it('renders stepped pages with a display block, navigable steps, and a review readback', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-form-pages',
        answer_format: 'form',
        question: 'Fill in the details',
        format_payload: { schema: detailsSchema },
        data: { values: { count: 2 } },
        pages: [
          {
            title: 'Basics',
            elements: [
              { kind: 'heading', text: 'The basics' },
              { kind: 'field', name: 'date' },
              { kind: 'field', name: 'count' },
            ],
          },
          { title: 'Extras', elements: [{ kind: 'field', name: 'notes' }] },
          { title: 'Review', elements: [], kind: 'review' },
        ],
      }),
      { answer },
    );

    // Step 1: its display heading and only its fields; a later page's field is absent.
    expect(await screen.findByTestId('form-step-status')).toHaveTextContent('Step 1 of 3 — Basics');
    expect(within(screen.getByTestId('form-display')).getByText('The basics')).toBeInTheDocument();
    expect(screen.getByLabelText('date')).toBeInTheDocument();
    expect(screen.getByLabelText('count')).toHaveValue(2);
    expect(screen.queryByLabelText('notes')).not.toBeInTheDocument();

    // Step 2: the Extras page; count is kept in the carried value.
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByTestId('form-step-status')).toHaveTextContent('Step 2 of 3 — Extras');
    await user.type(screen.getByLabelText('notes'), 'note text');

    // Step 3: the review step shows the generic readback of entered values and confirms.
    await user.click(screen.getByRole('button', { name: 'Next' }));
    const review = await screen.findByTestId('form-review');
    expect(within(review).getByText('count')).toBeInTheDocument();
    expect(within(review).getByText('2')).toBeInTheDocument();
    expect(within(review).getByText('note text')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-form-pages', {
        answer: { count: 2, notes: 'note text' },
      });
    });
  });

  it('renders the bare form (no context blocks) when data and pages are absent', async () => {
    renderCard(
      question({
        interaction_id: 'q-form-bare',
        answer_format: 'form',
        question: 'Fill this in',
        format_payload: { schema: { type: 'object', properties: { name: { type: 'string' } } } },
      }),
    );

    expect(await screen.findByLabelText('name')).toBeInTheDocument();
    // No pages declared → the single-form path, with no stepper chrome.
    expect(screen.queryByTestId('form-step-status')).not.toBeInTheDocument();
  });

  it('a malformed per-send data block is a loud inline error, never a silent form', async () => {
    renderCard(
      question({
        interaction_id: 'q-form-bad-data',
        answer_format: 'form',
        question: 'Fill',
        format_payload: { schema: { type: 'object', properties: { date: { type: 'string' } } } },
        data: MALFORMED,
      }),
    );

    const malformed = await screen.findByTestId('malformed-payload');
    expect(malformed).toHaveAttribute('role', 'alert');
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
  });

  it('a malformed pages block is a loud inline error, never a silent form', async () => {
    renderCard(
      question({
        interaction_id: 'q-form-bad-pages',
        answer_format: 'form',
        question: 'Fill',
        format_payload: { schema: { type: 'object', properties: { date: { type: 'string' } } } },
        pages: MALFORMED,
      }),
    );

    const malformed = await screen.findByTestId('malformed-payload');
    expect(malformed).toHaveAttribute('role', 'alert');
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
  });
});

describe('Form answer — reactions, conditionals, dates, bounds', () => {
  it('reacts on a declared field change: round-trips the event and applies values/options/display', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const react = vi.fn().mockResolvedValue({
      values: { seats: 3 },
      options: {},
      errors: {},
      display: { total: '$30' },
    });

    renderCard(
      question({
        interaction_id: 'q-react',
        answer_format: 'form',
        question: 'Pick a plan',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              plan: { type: 'string', enum: ['basic', 'pro'] },
              seats: { type: 'integer' },
            },
          },
        },
        pages: [
          {
            title: 'Plan',
            elements: [
              { kind: 'body', slot: 'total' },
              { kind: 'field', name: 'plan' },
              { kind: 'field', name: 'seats' },
            ],
          },
        ],
        reactions: { field_changed: ['plan'] },
      }),
      { answer, react },
    );

    await user.click(await screen.findByRole('radio', { name: 'pro' }));

    await waitFor(() => {
      expect(react).toHaveBeenCalledWith(
        'q-react',
        { kind: 'field_changed', field: 'plan' },
        expect.objectContaining({ plan: 'pro' }),
      );
    });
    // The returned update is applied: a value is set and a display slot (a computed total)
    // is filled.
    expect(await screen.findByLabelText('seats')).toHaveValue(3);
    expect(screen.getByTestId('form-slot-total')).toHaveTextContent('$30');
    expect(answer).not.toHaveBeenCalled();
  });

  it('keeps the text and focus of a list item while a reaction hands the list back', async () => {
    const react = vi.fn((_id: string, _event: unknown, values: unknown) =>
      Promise.resolve({
        values: { tags: [...(values as { tags: string[] }).tags] },
        options: {},
        errors: {},
        display: {},
      }),
    );
    renderCard(
      question({
        interaction_id: 'q-react-list',
        answer_format: 'form',
        question: 'Name the tags',
        format_payload: {
          schema: {
            type: 'object',
            properties: { tags: { type: 'array', items: { type: 'string' } } },
          },
        },
        data: { values: { tags: ['', 'y'] } },
        reactions: { field_changed: ['tags'] },
      }),
      { react },
    );
    const user = userEvent.setup();
    const item = screen.getByRole('textbox', { name: /^Item 1/ });
    await user.click(item);
    for (const [index, key] of ['a', 'b', 'c'].entries()) {
      await user.keyboard(key);
      await waitFor(() => {
        expect(react).toHaveBeenCalledTimes(index + 1);
      });
      await act(async () => {
        await react.mock.results[index]?.value;
      });
    }
    expect(item).toHaveValue('abc');
    expect(item).toHaveFocus();
  });

  it('clears a required field a reaction nulls: the control empties and submit shows its required sentence', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const react = vi.fn().mockResolvedValue({
      values: { seats: null },
      options: {},
      errors: {},
      display: {},
    });

    renderCard(
      question({
        interaction_id: 'q-react-clear-required',
        answer_format: 'form',
        question: 'Pick a plan',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              plan: { type: 'string', enum: ['basic', 'pro'] },
              seats: { type: 'integer' },
            },
            required: ['seats'],
          },
        },
        reactions: { field_changed: ['plan'] },
      }),
      { answer, react },
    );

    await user.type(await screen.findByLabelText('seats'), '4');
    expect(screen.getByLabelText('seats')).toHaveValue(4);
    await user.click(screen.getByRole('radio', { name: 'pro' }));

    await waitFor(() => {
      expect(screen.getByLabelText('seats')).toHaveValue(null);
    });
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText('"seats" is required')).toBeInTheDocument();
    expect(screen.queryByText('must not be null')).not.toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it('after a refused answer, a submit with a required field blank shows the field error, and the refusal nowhere', async () => {
    const user = userEvent.setup();
    const refusal = 'Interaction already answered';
    const answer = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error(refusal), { name: 'ApiError', status: 409 }));

    renderCard(
      question({
        interaction_id: 'q-refused-then-blocked',
        answer_format: 'form',
        question: 'How many seats?',
        format_payload: {
          schema: {
            type: 'object',
            properties: { seats: { type: 'integer' } },
            required: ['seats'],
          },
        },
      }),
      { answer },
    );

    await user.type(await screen.findByLabelText('seats'), '4');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText(refusal)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('seats'));
    await user.click(screen.getByRole('button', { name: 'Submit' }));

    expect(await screen.findByText('"seats" is required')).toBeInTheDocument();
    expect(screen.queryByText(refusal)).not.toBeInTheDocument();
    expect(answer).toHaveBeenCalledOnce();
  });

  it('clears an optional field a reaction nulls: the answer carries no key for it', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const react = vi.fn().mockResolvedValue({
      values: { note: null },
      options: {},
      errors: {},
      display: {},
    });

    renderCard(
      question({
        interaction_id: 'q-react-clear-optional',
        answer_format: 'form',
        question: 'Pick a plan',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              plan: { type: 'string', enum: ['basic', 'pro'] },
              note: { type: 'string' },
            },
          },
        },
        reactions: { field_changed: ['plan'] },
      }),
      { answer, react },
    );

    await user.type(await screen.findByLabelText('note'), 'hello');
    await user.click(screen.getByRole('radio', { name: 'pro' }));

    await waitFor(() => {
      expect(screen.getByLabelText('note')).toHaveValue('');
    });
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-react-clear-optional', { answer: { plan: 'pro' } });
    });
  });

  it('runs a submitted reaction before acceptance and keeps the form open on per-field errors', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const react = vi.fn().mockResolvedValue({
      values: {},
      options: {},
      errors: { note: 'the note is not allowed' },
      display: {},
    });

    renderCard(
      question({
        interaction_id: 'q-react-submit',
        answer_format: 'form',
        question: 'Add a note',
        format_payload: { schema: { type: 'object', properties: { note: { type: 'string' } } } },
        reactions: { submitted: true },
      }),
      { answer, react },
    );

    await user.type(await screen.findByLabelText('note'), 'hello');
    await user.click(screen.getByRole('button', { name: 'Submit' }));

    await waitFor(() => {
      expect(react).toHaveBeenCalledWith(
        'q-react-submit',
        { kind: 'submitted' },
        expect.objectContaining({ note: 'hello' }),
      );
    });
    // The consumer refused: its per-field message shows and the answer is NOT recorded.
    expect(await screen.findByText('the note is not allowed')).toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it.each([
    ['one surface', undefined],
    ['its last page', [{ title: 'Note', elements: [{ kind: 'field' as const, name: 'note' }] }]],
  ])(
    'on %s, Submit stays in flight from the press through the submit reaction to the answer',
    async (_, pages) => {
      const user = userEvent.setup();
      const reaction = deferred<FormUpdate>();
      const answer = vi.fn(() => new Promise<never>(() => undefined));
      renderCard(
        question({
          answer_format: 'form',
          format_payload: {
            schema: { type: 'object', properties: { note: { type: 'string' } } },
          },
          pages,
          reactions: { submitted: true },
        }),
        { react: vi.fn(() => reaction.promise), answer },
      );

      const submit = screen.getByRole('button', { name: 'Submit' });
      await user.click(submit);
      expect(submit).toHaveFocus();
      expect(submit).toHaveAccessibleName('Submitting…');
      const names: string[] = [];
      const watch = new MutationObserver(() => names.push(submit.textContent));
      watch.observe(submit, { childList: true, characterData: true, subtree: true });

      reaction.resolve({ values: {}, options: {}, errors: {}, display: {} });
      await waitFor(() => {
        expect(answer).toHaveBeenCalledTimes(1);
      });
      expect(submit).toHaveFocus();
      expect(submit).toHaveAccessibleName('Submitting…');
      expect(names).toEqual([]);
      watch.disconnect();
    },
  );

  describe("a page's own reaction", () => {
    const stepped = question({
      answer_format: 'form',
      format_payload: {
        schema: {
          type: 'object',
          properties: { note: { type: 'string' }, more: { type: 'string' } },
        },
      },
      pages: [
        { title: 'Note', elements: [{ kind: 'field', name: 'note' }] },
        { title: 'More', elements: [{ kind: 'field', name: 'more' }] },
        { title: 'Check', kind: 'review', elements: [] },
      ],
      reactions: { page_advanced: ['More'], field_changed: ['more'] },
    });
    const landed: FormUpdate = { values: {}, options: {}, errors: {}, display: {} };

    /** The second page, with Next pressed by keyboard and its reaction held. */
    async function pressNext() {
      const user = userEvent.setup();
      const reaction = deferred<FormUpdate>();
      const react = vi.fn(() => reaction.promise);
      renderCard(stepped, { react });
      const next = screen.getByRole('button', { name: 'Next' });
      await user.click(next);
      expect(next).toHaveAccessibleName('Next');
      await user.keyboard('{Enter}');
      return { user, reaction, react, next };
    }

    it('holds Next in flight, reading "Checking…" once, a second press ignored', async () => {
      const { user, reaction, react, next } = await pressNext();
      expect(next).toHaveFocus();
      expect(next).toHaveAccessibleName('Checking…');
      expect(next).toHaveAttribute('aria-disabled', 'true');
      expect(next).not.toHaveAttribute('disabled');
      const said = screen.getAllByRole('status').filter((r) => r.textContent === 'Checking…');
      expect(said).toHaveLength(1);
      const back = screen.getByRole('button', { name: 'Back' });
      expect(back).toHaveAttribute('aria-disabled', 'true');
      expect(back).not.toHaveAttribute('disabled');
      await user.click(back);
      expect(screen.getByLabelText('more')).toBeInTheDocument();
      next.focus();
      await user.keyboard('{Enter}');
      await user.click(next);
      expect(react).toHaveBeenCalledTimes(1);

      reaction.resolve(landed);
      await waitFor(() => {
        expect(next).toHaveAccessibleName('Confirm');
      });
      expect(next).toHaveFocus();
    });

    it('brings Next back with the focus on it when the reaction fails', async () => {
      const { reaction, next } = await pressNext();
      reaction.reject(new Error('handler timed out'));
      expect(await screen.findByTestId('form-reaction-error')).toBeInTheDocument();
      expect(next).toHaveAccessibleName('Next');
      expect(next).toHaveFocus();
      expect(next).not.toHaveAttribute('aria-disabled');
      expect(next).toBeEnabled();
    });

    it("keeps Next's own word while a field's reaction runs", async () => {
      const user = userEvent.setup();
      const react = vi.fn(() => new Promise<never>(() => undefined));
      renderCard(stepped, { react });
      await user.click(screen.getByRole('button', { name: 'Next' }));
      await user.type(screen.getByLabelText('more'), 'x');
      const next = screen.getByRole('button', { name: 'Next' });
      expect(next).toHaveAttribute('aria-disabled', 'true');
      expect(next).not.toHaveAttribute('disabled');
      await user.click(next);
      expect(react).toHaveBeenCalledTimes(1);
      expect(next).toHaveAccessibleName('Next');
    });
  });

  it('keeps focus on the primary button through the steps', async () => {
    const user = userEvent.setup();
    renderCard(
      question({
        answer_format: 'form',
        format_payload: {
          schema: {
            type: 'object',
            properties: { note: { type: 'string' }, more: { type: 'string' } },
          },
        },
        pages: [
          { title: 'Note', elements: [{ kind: 'field', name: 'note' }] },
          { title: 'More', elements: [{ kind: 'field', name: 'more' }] },
        ],
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: 'Submit' })).toHaveFocus();
  });

  it('gives Submit back when the submit reaction refuses a field', async () => {
    const user = userEvent.setup();
    const update = { values: {}, options: {}, errors: { note: 'too short' }, display: {} };
    renderCard(
      question({
        answer_format: 'form',
        format_payload: { schema: { type: 'object', properties: { note: { type: 'string' } } } },
        reactions: { submitted: true },
      }),
      { react: vi.fn().mockResolvedValue(update) },
    );
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText('too short')).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Submit' });
    expect(submit).toHaveFocus();
    expect(submit).not.toHaveAttribute('aria-disabled');
  });

  it('surfaces a reaction handler failure loudly, never a stale value', async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockRejectedValue(new Error('handler timed out'));

    renderCard(
      question({
        interaction_id: 'q-react-fail',
        answer_format: 'form',
        question: 'Pick a plan',
        format_payload: {
          schema: {
            type: 'object',
            properties: { plan: { type: 'string', enum: ['basic', 'pro'] } },
          },
        },
        reactions: { field_changed: ['plan'] },
      }),
      { react },
    );

    await user.click(await screen.findByRole('radio', { name: 'pro' }));
    const notice = await screen.findByTestId('form-reaction-error');
    expect(notice).toHaveAttribute('role', 'alert');
    expect(notice).toHaveTextContent('handler timed out');
  });

  it('shows and hides a conditional field, and submits the shown value', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-cond',
        answer_format: 'form',
        question: 'Any pets?',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              hasPet: { type: 'boolean' },
              petName: { type: 'string', visibleWhen: { field: 'hasPet', equals: true } },
            },
          },
        },
        data: { values: { hasPet: false } },
      }),
      { answer },
    );

    expect(await screen.findByLabelText('hasPet')).toBeInTheDocument();
    expect(screen.queryByLabelText('petName')).not.toBeInTheDocument();

    await user.click(screen.getByLabelText('hasPet'));
    await user.type(await screen.findByLabelText('petName'), 'Rex');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-cond', { answer: { hasPet: true, petName: 'Rex' } });
    });
  });

  it('passes date bounds to the native control and enforces the range on submit', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-dates',
        answer_format: 'form',
        question: 'Pick dates',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              start: { type: 'string', format: 'date', minDate: '2026-01-01' },
              end: { type: 'string', format: 'date', rangeStart: 'start', minDays: 2 },
            },
          },
        },
      }),
      { answer },
    );

    const start = await screen.findByLabelText('start');
    expect(start).toHaveAttribute('type', 'date');
    expect(start).toHaveAttribute('min', '2026-01-01');

    // end before start → a loud field error, submission refused.
    await user.clear(start);
    await user.type(start, '2026-01-10');
    await user.type(screen.getByLabelText('end'), '2026-01-09');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText(/on or after the start date/)).toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it('enforces a client-side length bound before submit, as the server does', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-bounds',
        answer_format: 'form',
        question: 'Short code',
        format_payload: {
          schema: { type: 'object', properties: { code: { type: 'string', maxLength: 3 } } },
        },
        // The control draws the bound natively and caps typed input at the maximum, so an
        // over-length value reaches the form only prefilled; the validator still rejects
        // it on submit.
        data: { values: { code: 'abcd' } },
      }),
      { answer },
    );

    await screen.findByLabelText('code');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText(/at most 3 character/)).toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it('applies a reaction that replaces a field choice list', async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockResolvedValue({
      values: {},
      options: { topping: [{ value: 'olives' }, { value: 'basil' }] },
      errors: {},
      display: {},
    });

    renderCard(
      question({
        interaction_id: 'q-react-opts',
        answer_format: 'form',
        question: 'Build it',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              base: { type: 'string', enum: ['thin', 'thick'] },
              topping: { type: 'string' },
            },
          },
        },
        reactions: { field_changed: ['base'], submitted: true, choices: ['topping'] },
      }),
      { react },
    );

    // topping starts as a free text box; after the reaction it is a choice of the
    // reaction-supplied values.
    expect(await screen.findByRole('textbox', { name: 'topping' })).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'thick' }));
    await waitFor(() => {
      expect(screen.getByRole('radio', { name: 'olives' })).toBeInTheDocument();
    });
    expect(screen.getByRole('radio', { name: 'basil' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'topping' })).not.toBeInTheDocument();
  });

  it('fires a page-advanced reaction on Next and supports Back', async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockResolvedValue({ values: {}, options: {}, errors: {}, display: {} });

    renderCard(
      question({
        interaction_id: 'q-advance',
        answer_format: 'form',
        question: 'Steps',
        format_payload: {
          schema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } },
        },
        pages: [
          { title: 'One', elements: [{ kind: 'field', name: 'a' }] },
          { title: 'Two', elements: [{ kind: 'field', name: 'b' }] },
        ],
        reactions: { page_advanced: ['One'] },
      }),
      { react },
    );

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(react).toHaveBeenCalledWith(
        'q-advance',
        { kind: 'page_advanced', page: 'One' },
        expect.any(Object),
      );
    });
    expect(screen.getByTestId('form-step-status')).toHaveTextContent('Step 2 of 2 — Two');

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('form-step-status')).toHaveTextContent('Step 1 of 2 — One');
  });

  it('accepts the answer when a submitted reaction returns no errors', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const react = vi.fn().mockResolvedValue({ values: {}, options: {}, errors: {}, display: {} });

    renderCard(
      question({
        interaction_id: 'q-submit-ok',
        answer_format: 'form',
        question: 'Confirm',
        format_payload: { schema: { type: 'object', properties: { note: { type: 'string' } } } },
        reactions: { submitted: true },
      }),
      { answer, react },
    );

    await user.type(await screen.findByLabelText('note'), 'ok');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(react).toHaveBeenCalledWith('q-submit-ok', { kind: 'submitted' }, expect.any(Object));
      expect(answer).toHaveBeenCalledWith('q-submit-ok', { answer: { note: 'ok' } });
    });
  });

  it('records the answer without an optional field the submitted reaction cleared', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const react = vi
      .fn()
      .mockResolvedValue({ values: { note: null }, options: {}, errors: {}, display: {} });

    renderCard(
      question({
        interaction_id: 'q-submit-clear-optional',
        answer_format: 'form',
        question: 'Confirm',
        format_payload: {
          schema: {
            type: 'object',
            properties: { code: { type: 'string' }, note: { type: 'string' } },
          },
        },
        data: { values: { code: 'x', note: 'hello' } },
        reactions: { submitted: true },
      }),
      { answer, react },
    );

    await screen.findByLabelText('note');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledTimes(1);
    });
    expect(answer).toHaveBeenCalledWith('q-submit-clear-optional', { answer: { code: 'x' } });
  });

  it('holds the form open with the required message when the submitted reaction clears a required field', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const react = vi
      .fn()
      .mockResolvedValue({ values: { code: null }, options: {}, errors: {}, display: {} });

    renderCard(
      question({
        interaction_id: 'q-submit-clear-required',
        answer_format: 'form',
        question: 'Confirm',
        format_payload: {
          schema: {
            type: 'object',
            properties: { code: { type: 'string' } },
            required: ['code'],
          },
        },
        data: { values: { code: 'x' } },
        reactions: { submitted: true },
      }),
      { answer, react },
    );

    await screen.findByLabelText(/code/);
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText('"code" is required')).toBeInTheDocument();
    expect(react).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/code/)).toHaveValue('');
    expect(answer).not.toHaveBeenCalled();
  });

  it('turns back to the page of a required field the submitted reaction cleared', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const react = vi
      .fn()
      .mockResolvedValue({ values: { a: null }, options: {}, errors: {}, display: {} });

    renderCard(
      question({
        interaction_id: 'q-submit-clear-paged',
        answer_format: 'form',
        question: 'Steps',
        format_payload: {
          schema: {
            type: 'object',
            properties: { a: { type: 'string' }, b: { type: 'string' } },
            required: ['a'],
          },
        },
        data: { values: { a: 'x', b: 'y' } },
        pages: [
          { title: 'One', elements: [{ kind: 'field', name: 'a' }] },
          { title: 'Two', elements: [{ kind: 'field', name: 'b' }] },
        ],
        reactions: { submitted: true },
      }),
      { answer, react },
    );

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(screen.getByTestId('form-step-status')).toHaveTextContent('Step 2 of 2 — Two');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(screen.getByTestId('form-step-status')).toHaveTextContent('Step 1 of 2 — One');
    });
    expect(screen.getByText('"a" is required')).toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it('records the answer with a value the submitted reaction set', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const react = vi
      .fn()
      .mockResolvedValue({ values: { note: 'normalised' }, options: {}, errors: {}, display: {} });

    renderCard(
      question({
        interaction_id: 'q-submit-set',
        answer_format: 'form',
        question: 'Confirm',
        format_payload: { schema: { type: 'object', properties: { note: { type: 'string' } } } },
        data: { values: { note: 'raw' } },
        reactions: { submitted: true },
      }),
      { answer, react },
    );

    await screen.findByLabelText('note');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledTimes(1);
    });
    expect(answer).toHaveBeenCalledWith('q-submit-set', { answer: { note: 'normalised' } });
  });
});

describe('Form answer — display blocks, inherited-key field names, review formatting', () => {
  it('renders heading, body, image and slot display blocks in order', async () => {
    renderCard(
      question({
        interaction_id: 'q-display',
        answer_format: 'form',
        question: 'Overview',
        format_payload: { schema: { type: 'object', properties: { ack: { type: 'boolean' } } } },
        data: { values: { total: 'seed-total' } },
        pages: [
          {
            title: 'Overview',
            elements: [
              { kind: 'heading', text: 'Summary' },
              { kind: 'body', text: 'Please confirm' },
              { kind: 'image', src: 'https://example.test/a.png', alt: 'A map' },
              { kind: 'body', slot: 'total', text: 'Total pending' },
              { kind: 'field', name: 'ack' },
            ],
          },
        ],
      }),
    );

    const display = await screen.findByTestId('form-display');
    expect(within(display).getByText('Summary')).toBeInTheDocument();
    expect(within(display).getByText('Please confirm')).toBeInTheDocument();
    expect(within(display).getByRole('img', { name: 'A map' })).toBeInTheDocument();
    // Before any reaction a slot shows its block's own text, never a send value of its name.
    expect(screen.getByTestId('form-slot-total')).toHaveTextContent('Total pending');
  });

  it("draws each display block at its place among a page's fields, a time right after its date", async () => {
    renderCard(
      question({
        interaction_id: 'q-display-order',
        answer_format: 'form',
        question: 'Visit',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              name: { type: 'string', title: 'Name' },
              day: { type: 'string', format: 'date', title: 'Day' },
              day_time: { type: 'string', format: 'time', title: 'Day time', timeOf: 'day' },
            },
          },
        },
        pages: [
          {
            title: 'Visit',
            elements: [
              { kind: 'heading', text: 'Who' },
              { kind: 'field', name: 'name' },
              { kind: 'heading', text: 'When' },
              { kind: 'field', name: 'day' },
              { kind: 'body', text: 'Times are local.' },
              { kind: 'field', name: 'day_time' },
            ],
          },
        ],
      }),
    );

    const drawn = [
      await screen.findByText('Who'),
      screen.getByLabelText('Name'),
      screen.getByText('When'),
      screen.getByLabelText('Day'),
      screen.getByLabelText('Day time'),
      screen.getByText('Times are local.'),
    ];
    for (const [earlier, later] of drawn.slice(0, -1).map((node, i) => [node, drawn[i + 1]])) {
      if (earlier === undefined || later === undefined) throw new Error('no node');
      expect(
        earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it('draws a paged field named __proto__ and holds Next on its required error', async () => {
    const user = userEvent.setup();

    // JSON.parse keeps `__proto__` as an ordinary own key, as a payload from the wire carries it.
    const schema = JSON.parse(
      '{"type":"object","properties":{"__proto__":{"type":"string","title":"Code"},"a":{"type":"string","title":"A"}},"required":["__proto__","a"]}',
    ) as Record<string, unknown>;
    renderCard(
      question({
        interaction_id: 'q-proto-page',
        answer_format: 'form',
        question: 'Codes',
        format_payload: { schema },
        pages: [
          {
            title: 'Codes',
            elements: [
              { kind: 'field', name: '__proto__' },
              { kind: 'field', name: 'a' },
            ],
          },
          { title: 'Done', elements: [] },
        ],
      }),
    );

    const code = await screen.findByRole('textbox', { name: 'Code' });
    await user.type(screen.getByRole('textbox', { name: 'A' }), 'x');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(code).toBeInTheDocument();
    expect(await screen.findByText('"__proto__" is required')).toBeInTheDocument();
  });

  it('holds Next on a shape error in a paged field named __proto__', async () => {
    const user = userEvent.setup();

    // JSON.parse keeps `__proto__` as an ordinary own key, as a payload from the wire carries it.
    const schema = JSON.parse(
      '{"type":"object","properties":{"__proto__":{"type":"string","title":"Code","minLength":3}}}',
    ) as Record<string, unknown>;
    renderCard(
      question({
        interaction_id: 'q-proto-page-shape',
        answer_format: 'form',
        question: 'Codes',
        format_payload: { schema },
        pages: [
          { title: 'One', elements: [{ kind: 'field', name: '__proto__' }] },
          { title: 'Two', elements: [] },
        ],
      }),
    );

    await user.type(await screen.findByRole('textbox', { name: 'Code' }), 'x');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('must be at least 3 character(s)')).toBeInTheDocument();
    expect(screen.getByTestId('form-step-status')).toHaveTextContent('Step 1 of 2 — One');
  });

  it('degrades an image block with no source to its alt text', async () => {
    renderCard(
      question({
        interaction_id: 'q-display-noimg',
        answer_format: 'form',
        question: 'Overview',
        format_payload: { schema: { type: 'object', properties: { ack: { type: 'boolean' } } } },
        pages: [
          {
            title: 'Overview',
            elements: [
              { kind: 'image', alt: 'Diagram' },
              { kind: 'field', name: 'ack' },
            ],
          },
        ],
      }),
    );

    const display = await screen.findByTestId('form-display');
    expect(within(display).queryByRole('img')).not.toBeInTheDocument();
    expect(within(display).getByText('Diagram')).toBeInTheDocument();
  });

  it('formats booleans and multi-selections in the review readback', async () => {
    const user = userEvent.setup();

    renderCard(
      question({
        interaction_id: 'q-review-fmt',
        answer_format: 'form',
        question: 'Review',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              agree: { type: 'boolean' },
              tags: { type: 'array', items: { type: 'string', enum: ['x', 'y'] } },
            },
          },
        },
        data: { values: { agree: true, tags: ['x', 'y'] } },
        pages: [
          {
            title: 'Pick',
            elements: [
              { kind: 'field', name: 'agree' },
              { kind: 'field', name: 'tags' },
            ],
          },
          { title: 'Review', elements: [], kind: 'review' },
        ],
      }),
    );

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    const review = await screen.findByTestId('form-review');
    expect(within(review).getByText('Yes')).toBeInTheDocument();
    expect(within(review).getByText('x, y')).toBeInTheDocument();
  });
});

describe('Form answer — malformed reactions and numeric slots', () => {
  it('a malformed reactions block is a loud inline error, never a silent form', async () => {
    renderCard(
      question({
        interaction_id: 'q-bad-reactions',
        answer_format: 'form',
        question: 'Fill',
        format_payload: { schema: { type: 'object', properties: { x: { type: 'string' } } } },
        reactions: MALFORMED,
      }),
    );

    const malformed = await screen.findByTestId('malformed-payload');
    expect(malformed).toHaveAttribute('role', 'alert');
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
  });

  it('fills a computed numeric total into a display slot from a reaction', async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockResolvedValue({
      values: {},
      options: {},
      errors: {},
      display: { total: 42 },
    });

    renderCard(
      question({
        interaction_id: 'q-total',
        answer_format: 'form',
        question: 'Qty',
        format_payload: {
          schema: { type: 'object', properties: { size: { type: 'string', enum: ['s', 'l'] } } },
        },
        pages: [
          {
            title: 'Qty',
            elements: [
              { kind: 'body', slot: 'total' },
              { kind: 'field', name: 'size' },
            ],
          },
        ],
        reactions: { field_changed: ['size'] },
      }),
      { react },
    );

    await user.click(await screen.findByRole('radio', { name: 'l' }));
    await waitFor(() => {
      expect(screen.getByTestId('form-slot-total')).toHaveTextContent('42');
    });
  });
});

describe('Form answer — reaction failure shapes and object readback', () => {
  it('surfaces a non-Error reaction rejection loudly', async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockRejectedValue('upstream unavailable');

    renderCard(
      question({
        interaction_id: 'q-react-fail-str',
        answer_format: 'form',
        question: 'Pick',
        format_payload: {
          schema: { type: 'object', properties: { p: { type: 'string', enum: ['a', 'b'] } } },
        },
        reactions: { field_changed: ['p'] },
      }),
      { react },
    );

    await user.click(await screen.findByRole('radio', { name: 'b' }));
    expect(await screen.findByTestId('form-reaction-error')).toHaveTextContent(
      'upstream unavailable',
    );
  });

  it('renders an object-valued field as JSON in the review readback', async () => {
    const user = userEvent.setup();

    renderCard(
      question({
        interaction_id: 'q-review-obj',
        answer_format: 'form',
        question: 'Review',
        format_payload: { schema: { type: 'object', properties: { meta: { type: 'object' } } } },
        data: { values: { meta: { a: 1 } } },
        pages: [
          { title: 'Edit', elements: [{ kind: 'field', name: 'meta' }] },
          { title: 'Review', elements: [], kind: 'review' },
        ],
      }),
    );

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    const review = await screen.findByTestId('form-review');
    expect(within(review).getByText('{"a":1}')).toBeInTheDocument();
  });
});

describe('Form answer — review readback edge formatting', () => {
  it('reads a blank field named toString back as a dash', async () => {
    const user = userEvent.setup();

    renderCard(
      question({
        interaction_id: 'q-review-builtin-name',
        answer_format: 'form',
        question: 'Review',
        format_payload: {
          schema: {
            type: 'object',
            properties: { toString: { type: 'string', title: 'Nickname' } },
          },
        },
        pages: [
          { title: 'Edit', elements: [{ kind: 'field', name: 'toString' }] },
          { title: 'Review', elements: [], kind: 'review' },
        ],
      }),
    );

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    const review = await screen.findByTestId('form-review');
    expect(within(review).getByText('—')).toBeInTheDocument();
  });

  it('uses field titles and renders empty values and empty selections as a dash', async () => {
    const user = userEvent.setup();

    renderCard(
      question({
        interaction_id: 'q-review-edges',
        answer_format: 'form',
        question: 'Review',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              label: { type: 'string', title: 'Your label' },
              skipped: { type: 'string' },
              picks: { type: 'array', items: { type: 'string', enum: ['a', 'b'] } },
            },
          },
        },
        data: { values: { label: 'hi', picks: [] } },
        pages: [
          {
            title: 'Edit',
            elements: [
              { kind: 'field', name: 'label' },
              { kind: 'field', name: 'skipped' },
              { kind: 'field', name: 'picks' },
            ],
          },
          { title: 'Review', elements: [], kind: 'review' },
        ],
      }),
    );

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    const review = await screen.findByTestId('form-review');
    // The field title is used as the term; a filled value shows; an unfilled field and
    // an empty selection both read as a dash.
    expect(within(review).getByText('Your label')).toBeInTheDocument();
    expect(within(review).getByText('hi')).toBeInTheDocument();
    expect(within(review).getAllByText('—').length).toBeGreaterThanOrEqual(2);
  });

  it('shows an empty review when every field is hidden by its predicate', async () => {
    const user = userEvent.setup();

    renderCard(
      question({
        interaction_id: 'q-review-empty',
        answer_format: 'form',
        question: 'Review',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              secret: { type: 'string', visibleWhen: { field: 'missing', equals: true } },
            },
          },
        },
        pages: [
          { title: 'Edit', elements: [{ kind: 'field', name: 'secret' }] },
          { title: 'Review', elements: [], kind: 'review' },
        ],
      }),
    );

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    await screen.findByRole('button', { name: 'Confirm' });
    expect(screen.queryByTestId('form-review')).not.toBeInTheDocument();
  });
});

describe('Form answer — reaction hold paths and stale responses', () => {
  it('holds on the page when a page-advanced reaction fails', async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockRejectedValue(new Error('advance failed'));

    renderCard(
      question({
        interaction_id: 'q-adv-fail',
        answer_format: 'form',
        question: 'Steps',
        format_payload: {
          schema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } },
        },
        pages: [
          { title: 'One', elements: [{ kind: 'field', name: 'a' }] },
          { title: 'Two', elements: [{ kind: 'field', name: 'b' }] },
        ],
        reactions: { page_advanced: ['One'] },
      }),
      { react },
    );

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findByTestId('form-reaction-error')).toHaveTextContent('advance failed');
    // Still on step 1 — the reaction refused the advance.
    expect(screen.getByTestId('form-step-status')).toHaveTextContent('Step 1 of 2 — One');
  });

  it('holds on the page when a page-advanced reaction returns per-field errors', async () => {
    const user = userEvent.setup();
    const react = vi
      .fn()
      .mockResolvedValue({ values: {}, options: {}, errors: { a: 'fix me' }, display: {} });

    renderCard(
      question({
        interaction_id: 'q-adv-err',
        answer_format: 'form',
        question: 'Steps',
        format_payload: {
          schema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } },
        },
        pages: [
          { title: 'One', elements: [{ kind: 'field', name: 'a' }] },
          { title: 'Two', elements: [{ kind: 'field', name: 'b' }] },
        ],
        reactions: { page_advanced: ['One'] },
      }),
      { react },
    );

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findByText('fix me')).toBeInTheDocument();
    expect(screen.getByTestId('form-step-status')).toHaveTextContent('Step 1 of 2 — One');
  });

  it('does not accept the answer when the submitted reaction fails', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const react = vi.fn().mockRejectedValue(new Error('submit handler down'));

    renderCard(
      question({
        interaction_id: 'q-submit-fail',
        answer_format: 'form',
        question: 'Confirm',
        format_payload: { schema: { type: 'object', properties: { note: { type: 'string' } } } },
        reactions: { submitted: true },
      }),
      { answer, react },
    );

    await user.type(await screen.findByLabelText('note'), 'x');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByTestId('form-reaction-error')).toHaveTextContent(
      'submit handler down',
    );
    expect(answer).not.toHaveBeenCalled();
  });

  it('applies only the latest reaction when an earlier one resolves late', async () => {
    const user = userEvent.setup();
    let resolveFirst: (update: unknown) => void = () => undefined;
    const first = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    const react = vi
      .fn()
      .mockReturnValueOnce(first)
      .mockResolvedValue({ values: {}, options: {}, errors: {}, display: { total: 'SECOND' } });

    renderCard(
      question({
        interaction_id: 'q-stale',
        answer_format: 'form',
        question: 'Pick',
        format_payload: {
          schema: { type: 'object', properties: { p: { type: 'string', enum: ['a', 'b'] } } },
        },
        pages: [
          {
            title: 'Pick',
            elements: [
              { kind: 'body', slot: 'total' },
              { kind: 'field', name: 'p' },
            ],
          },
        ],
        reactions: { field_changed: ['p'] },
      }),
      { react },
    );

    // First change starts a reaction that is still in flight; the second resolves first.
    await user.click(await screen.findByRole('radio', { name: 'a' }));
    await user.click(screen.getByRole('radio', { name: 'b' }));
    await waitFor(() => {
      expect(screen.getByTestId('form-slot-total')).toHaveTextContent('SECOND');
    });

    // The earlier reaction now resolves with a stale value — it must NOT overwrite.
    resolveFirst({ values: {}, options: {}, errors: {}, display: { total: 'FIRST' } });
    await Promise.resolve();
    expect(screen.getByTestId('form-slot-total')).toHaveTextContent('SECOND');
  });
});

describe('Form answer — a scalar-root form', () => {
  it('renders a non-object schema as a single control and submits its value', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-scalar',
        answer_format: 'form',
        question: 'Your name',
        format_payload: { schema: { type: 'string', title: 'Name' } },
      }),
      { answer },
    );

    await user.type(await screen.findByLabelText('Name'), 'Ada');
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-scalar', { answer: 'Ada' });
    });
  });
});

describe('SteppedForm — caller-set page button and Back labels', () => {
  it('draws each page button_label on the primary button and wording.form.back on Back', async () => {
    const user = userEvent.setup();

    renderCard(
      question({
        interaction_id: 'q-labels',
        answer_format: 'form',
        question: 'Steps',
        format_payload: {
          schema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } },
        },
        pages: [
          { title: 'One', elements: [{ kind: 'field', name: 'a' }], button_label: 'Continue' },
          { title: 'Two', elements: [{ kind: 'field', name: 'b' }], button_label: 'Send it' },
        ],
        wording: { form: { back: 'Go back' } },
      }),
    );

    // Page one's primary button reads its button_label, not the generic "Next".
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    // Page two (last) reads its own button_label, not "Submit"; Back reads the caller's word.
    expect(screen.getByRole('button', { name: 'Send it' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go back' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
  });
});

describe('SinglePageForm — caller-set submit button and field picker placeholder', () => {
  it('draws wording.form.submit on the terminal button and wording.form.fields[name].choice_label on the field picker', async () => {
    renderCard(
      question({
        interaction_id: 'q-single-wording',
        answer_format: 'form',
        question: 'Fill this in',
        format_payload: {
          // A six-option enum draws as a select (above the radio threshold), so its
          // placeholder is observable; a page-less form takes `wording.form.submit`.
          schema: {
            type: 'object',
            properties: {
              lane: { type: 'string', enum: ['n', 's', 'e', 'w', 'ne', 'nw'], title: 'Lane' },
            },
          },
        },
        wording: {
          form: { submit: 'Send it', fields: { lane: { choice_label: 'Pick a lane' } } },
        },
      }),
    );

    // The terminal button reads the caller's word, not the surface's own "Submit".
    expect(await screen.findByRole('button', { name: 'Send it' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
    // The select shows the caller's field placeholder in place of the default "Select…".
    expect(screen.getByRole('combobox', { name: 'Lane' })).toHaveTextContent('Pick a lane');
  });
});

describe('Form answer — caller-set invalid sentence per field', () => {
  const schema = {
    type: 'object',
    properties: {
      code: { type: 'string', pattern: '^[A-Z]{3}$', title: 'Code' },
      note: { type: 'string', pattern: '^[a-z]+$', title: 'Note' },
    },
    required: ['code'],
  };
  const wording = { form: { fields: { code: { invalid: 'Use three capital letters' } } } };

  it('shows wording.form.fields[name].invalid under the field after an invalid submit', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-invalid-single',
        answer_format: 'form',
        question: 'Codes',
        format_payload: { schema },
        data: { values: { code: 'abc', note: 'ABC' } },
        wording,
      }),
      { answer },
    );

    await screen.findByLabelText(/Code/);
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    // The field with a sentence shows it; the field without keeps the default word.
    expect(await screen.findByText('Use three capital letters')).toBeInTheDocument();
    expect(screen.queryByText('must match the required pattern')).toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it('keeps the required message for a missing value', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-invalid-required',
        answer_format: 'form',
        question: 'Codes',
        format_payload: { schema },
        wording,
      }),
      { answer },
    );

    await screen.findByLabelText(/Code/);
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText(/"code" is required/)).toBeInTheDocument();
    expect(screen.queryByText('Use three capital letters')).not.toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it("shows a page field's invalid sentence when Next is refused", async () => {
    const user = userEvent.setup();

    renderCard(
      question({
        interaction_id: 'q-invalid-paged',
        answer_format: 'form',
        question: 'Codes',
        format_payload: { schema },
        data: { values: { code: 'abc' } },
        pages: [
          { title: 'One', elements: [{ kind: 'field', name: 'code' }] },
          { title: 'Two', elements: [{ kind: 'field', name: 'note' }] },
        ],
        wording,
      }),
    );

    await screen.findByLabelText(/Code/);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Use three capital letters')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Two' })).not.toBeInTheDocument();
  });

  it("shows the last page field's invalid sentence when the stepped form's submit is refused", async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-invalid-paged-submit',
        answer_format: 'form',
        question: 'Codes',
        format_payload: { schema },
        data: { values: { code: 'ABC', note: 'ABC' } },
        pages: [
          { title: 'One', elements: [{ kind: 'field', name: 'code' }] },
          { title: 'Two', elements: [{ kind: 'field', name: 'note' }] },
        ],
        wording: { form: { fields: { note: { invalid: 'Use small letters only' } } } },
      }),
      { answer },
    );

    await screen.findByLabelText(/Code/);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByLabelText(/Note/);
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText('Use small letters only')).toBeInTheDocument();
    expect(screen.queryByText('must match the required pattern')).not.toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });
});

describe('Form answer — a date range with a time on each end', () => {
  // The times are declared LAST; each draws and reads back right after its own date.
  const timedSchema = {
    type: 'object',
    properties: {
      from: { type: 'string', format: 'date', title: 'From' },
      to: { type: 'string', format: 'date', title: 'To', rangeStart: 'from' },
      note: { type: 'string', title: 'Note' },
      from_time: { type: 'string', format: 'time', title: 'From time', timeOf: 'from' },
      to_time: { type: 'string', format: 'time', title: 'To time', timeOf: 'to' },
    },
  };

  it('draws each time under its date in the range group and refuses an earlier same-day end time', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-timed-range',
        answer_format: 'form',
        question: 'Pick a slot',
        format_payload: { schema: timedSchema },
        data: {
          values: { from: '2026-03-01', to: '2026-03-01', from_time: '10:00', to_time: '09:00' },
        },
      }),
      { answer },
    );

    const group = await screen.findByRole('group', { name: 'From – To' });
    const labels = Array.from(group.querySelectorAll('input')).map(
      (input) => input.labels?.[0]?.textContent,
    );
    expect(labels).toEqual(['From', 'From time', 'To', 'To time']);
    expect(within(group).getByLabelText('From time')).toHaveAttribute('type', 'time');

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText('must be on or after the start time')).toBeInTheDocument();
    expect(screen.getByLabelText('To time')).toHaveAccessibleDescription(
      'must be on or after the start time',
    );
    expect(answer).not.toHaveBeenCalled();
  });

  it('reads each time back right after its date on a review page', async () => {
    const user = userEvent.setup();

    renderCard(
      question({
        interaction_id: 'q-timed-review',
        answer_format: 'form',
        question: 'Pick a slot',
        format_payload: { schema: timedSchema },
        data: {
          values: { from: '2026-03-01', to: '2026-03-02', from_time: '10:00', to_time: '09:00' },
        },
        pages: [
          {
            title: 'When',
            elements: [
              { kind: 'field', name: 'from' },
              { kind: 'field', name: 'to' },
              { kind: 'field', name: 'note' },
              { kind: 'field', name: 'from_time' },
              { kind: 'field', name: 'to_time' },
            ],
          },
          { title: 'Review', elements: [], kind: 'review' },
        ],
      }),
    );

    await screen.findByRole('group', { name: 'From – To' });
    await user.click(screen.getByRole('button', { name: 'Next' }));
    const review = await screen.findByTestId('form-review');
    expect(Array.from(review.querySelectorAll('dt')).map((term) => term.textContent)).toEqual([
      'From',
      'From time',
      'To',
      'To time',
      'Note',
    ]);
  });
});

describe("Form answer — the caller's could-not-update line", () => {
  /** A reacting one-field form carrying `wording.form.update_failed`. */
  const reactingForm = (interactionId: string, updateFailed?: string): StreamInteraction =>
    question({
      interaction_id: interactionId,
      answer_format: 'form',
      question: 'Pick',
      format_payload: {
        schema: { type: 'object', properties: { p: { type: 'string', enum: ['a', 'b'] } } },
      },
      reactions: { field_changed: ['p'] },
      ...(updateFailed !== undefined ? { wording: { form: { update_failed: updateFailed } } } : {}),
    });

  it("draws the caller's line with the server's own reason", async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockRejectedValue(
      Object.assign(new Error('p is odd'), {
        name: 'ApiError',
        status: 400,
        body: { error: 'p is odd' },
      }),
    );

    renderCard(reactingForm('q-uf-app', 'No update ({reason})'), { react });

    await user.click(await screen.findByRole('radio', { name: 'b' }));
    const notice = await screen.findByTestId('form-reaction-error');
    expect(notice).toHaveAttribute('role', 'alert');
    expect(notice).toHaveTextContent(/^No update \(p is odd\)$/);
  });

  it('fills {reason} with nothing when the failure carries no server reason', async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockRejectedValue(new Error('network down'));

    renderCard(reactingForm('q-uf-none', 'No update.{reason}'), { react });

    await user.click(await screen.findByRole('radio', { name: 'b' }));
    expect(await screen.findByTestId('form-reaction-error')).toHaveTextContent(/^No update\.$/);
  });
});

describe("Form answer — the caller's step-progress line", () => {
  const stepped = (interactionId: string, stepProgress?: string): StreamInteraction =>
    question({
      interaction_id: interactionId,
      answer_format: 'form',
      question: 'Steps',
      format_payload: {
        schema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } } },
      },
      pages: [
        { title: 'One', elements: [{ kind: 'field', name: 'a' }] },
        { title: 'Two', elements: [{ kind: 'field', name: 'b' }] },
      ],
      ...(stepProgress !== undefined ? { wording: { form: { step_progress: stepProgress } } } : {}),
    });

  it("draws the caller's line with {step} and {steps} filled, then the page title", async () => {
    const user = userEvent.setup();

    renderCard(stepped('q-sp-set', 'Page {step}/{steps}'));

    const status = await screen.findByTestId('form-step-status');
    expect(status).toHaveTextContent(/^Page 1\/2 — One$/);
    expect(screen.getByRole('region', { name: 'Page 1/2 — One' })).toBe(status);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByTestId('form-step-status')).toHaveTextContent(/^Page 2\/2 — Two$/);
  });

  it("names the section by the surface's own line when the send set none", async () => {
    renderCard(stepped('q-sp-unset'));

    const status = await screen.findByTestId('form-step-status');
    expect(screen.getByRole('region', { name: 'Step 1 of 2 — One' })).toBe(status);
  });
});

describe("Form answer — the field's own words", () => {
  it('reads a yes/no value back in the field words', async () => {
    const user = userEvent.setup();

    renderCard(
      question({
        interaction_id: 'q-bool-words',
        answer_format: 'form',
        question: 'Review',
        format_payload: {
          schema: {
            type: 'object',
            properties: { agree: { type: 'boolean' }, news: { type: 'boolean' } },
          },
        },
        data: { values: { agree: true, news: false } },
        pages: [
          {
            title: 'Pick',
            elements: [
              { kind: 'field', name: 'agree' },
              { kind: 'field', name: 'news' },
            ],
          },
          { title: 'Review', elements: [], kind: 'review' },
        ],
        wording: {
          form: {
            fields: {
              agree: { true_label: 'Agreed', false_label: 'Declined' },
              news: { true_label: 'Subscribed', false_label: 'Not subscribed' },
            },
          },
        },
      }),
    );

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    const review = await screen.findByTestId('form-review');
    expect(Array.from(review.querySelectorAll('dd')).map((cell) => cell.textContent)).toEqual([
      'Agreed',
      'Not subscribed',
    ]);
  });

  it("shows the field's required sentence for a missing value", async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);

    renderCard(
      question({
        interaction_id: 'q-required-words',
        answer_format: 'form',
        question: 'Codes',
        format_payload: {
          schema: {
            type: 'object',
            properties: { code: { type: 'string', title: 'Code' } },
            required: ['code'],
          },
        },
        wording: { form: { fields: { code: { required: 'Enter a code first' } } } },
      }),
      { answer },
    );

    await screen.findByLabelText(/Code/);
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    expect(await screen.findByText('Enter a code first')).toBeInTheDocument();
    expect(screen.queryByText(/"code" is required/)).not.toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it("draws a list field's add, remove, item and empty words", async () => {
    const user = userEvent.setup();

    renderCard(
      question({
        interaction_id: 'q-list-words',
        answer_format: 'form',
        question: 'Tags',
        format_payload: {
          schema: {
            type: 'object',
            properties: { tags: { type: 'array', items: { type: 'string' }, title: 'Tags' } },
          },
        },
        wording: {
          form: {
            fields: {
              tags: {
                add_item: 'Add a tag',
                remove_item: 'Drop',
                item_label: 'Tag {n}',
                no_items: 'No tags yet',
              },
            },
          },
        },
      }),
    );

    expect(await screen.findByText('No tags yet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add a tag' }));
    expect(screen.getByRole('textbox', { name: /^Tag 1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Drop Tag 1' })).toBeInTheDocument();
    expect(screen.queryByText('No tags yet')).not.toBeInTheDocument();
  });
});

describe("Form answer — a reaction's picture in an image slot", () => {
  /** A one-page form whose `size` change fires a reaction, showing one slotted image. */
  function slottedImageForm(image: Partial<DisplayBlock>, data?: SentData): StreamInteraction {
    return question({
      interaction_id: 'q-slot-image',
      answer_format: 'form',
      question: 'Size',
      format_payload: {
        schema: { type: 'object', properties: { size: { type: 'string', enum: ['s', 'l'] } } },
      },
      ...(data !== undefined ? { data } : {}),
      pages: [
        {
          title: 'Size',
          elements: [
            { kind: 'image', slot: 'chart', ...image },
            { kind: 'field', name: 'size' },
          ],
        },
      ],
      reactions: { field_changed: ['size'] },
    });
  }

  function pictureUpdate(chart: unknown): Record<string, unknown> {
    return { values: {}, options: {}, errors: {}, display: { chart } };
  }

  it("replaces the block's own picture with the reaction's", async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockResolvedValue(pictureUpdate('https://a.example/2.png'));

    renderCard(slottedImageForm({ src: 'https://a.example/1.png', alt: 'Chart' }), { react });

    const slot = await screen.findByTestId('form-slot-chart');
    expect(within(slot).getByRole('img', { name: 'Chart' })).toHaveAttribute(
      'src',
      'https://a.example/1.png',
    );
    await user.click(screen.getByRole('radio', { name: 'l' }));
    await waitFor(() => {
      expect(
        within(screen.getByTestId('form-slot-chart')).getByRole('img', { name: 'Chart' }),
      ).toHaveAttribute('src', 'https://a.example/2.png');
    });
  });

  it('draws the reaction picture in a slot that starts with only its alt text', async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockResolvedValue(pictureUpdate('https://a.example/2.png'));

    renderCard(slottedImageForm({ alt: 'Chart' }), { react });

    const slot = await screen.findByTestId('form-slot-chart');
    expect(within(slot).queryByRole('img')).not.toBeInTheDocument();
    expect(slot).toHaveTextContent('Chart');
    await user.click(screen.getByRole('radio', { name: 'l' }));
    await waitFor(() => {
      expect(
        within(screen.getByTestId('form-slot-chart')).getByRole('img', { name: 'Chart' }),
      ).toHaveAttribute('src', 'https://a.example/2.png');
    });
  });

  it.each([null, ''])('clears the picture back to the alt text on a %j value', async (cleared) => {
    const user = userEvent.setup();
    const react = vi
      .fn()
      .mockResolvedValueOnce(pictureUpdate('https://a.example/2.png'))
      .mockResolvedValueOnce(pictureUpdate(cleared));

    renderCard(slottedImageForm({ src: 'https://a.example/1.png', alt: 'Chart' }), { react });

    await user.click(await screen.findByRole('radio', { name: 'l' }));
    await waitFor(() => {
      expect(
        within(screen.getByTestId('form-slot-chart')).getByRole('img', { name: 'Chart' }),
      ).toHaveAttribute('src', 'https://a.example/2.png');
    });
    await user.click(screen.getByRole('radio', { name: 's' }));
    await waitFor(() => {
      expect(
        within(screen.getByTestId('form-slot-chart')).queryByRole('img'),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('form-slot-chart')).toHaveTextContent('Chart');
  });

  it('shows the Blocked image notice for a reaction value that is not https', async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockResolvedValue(pictureUpdate('http://a.example/2.png'));

    renderCard(slottedImageForm({ src: 'https://a.example/1.png', alt: 'Chart' }), { react });

    await user.click(await screen.findByRole('radio', { name: 'l' }));
    const blocked = await within(screen.getByTestId('form-slot-chart')).findByTestId(
      'media-item-blocked',
    );
    expect(blocked).toHaveAttribute('role', 'alert');
    expect(blocked).toHaveTextContent('Blocked image');
    expect(blocked).toHaveTextContent('http://a.example/2.png');
    expect(
      within(screen.getByTestId('form-slot-chart')).queryByRole('img'),
    ).not.toBeInTheDocument();
  });

  it('never draws a send-data value named like the image slot', async () => {
    renderCard(
      slottedImageForm({ alt: 'Chart' }, { values: { chart: 'https://a.example/2.png' } }),
    );

    const slot = await screen.findByTestId('form-slot-chart');
    expect(within(slot).queryByRole('img')).not.toBeInTheDocument();
    expect(slot).toHaveTextContent('Chart');
  });

  it('renders nothing for a slot with neither a picture nor alt text', async () => {
    renderCard(slottedImageForm({}));

    await screen.findByRole('radio', { name: 'l' });
    expect(screen.queryByTestId('form-slot-chart')).not.toBeInTheDocument();
  });

  it('draws the reaction picture in a slot that starts empty', async () => {
    const user = userEvent.setup();
    const react = vi.fn().mockResolvedValue(pictureUpdate('https://a.example/2.png'));

    renderCard(slottedImageForm({}), { react });

    await user.click(await screen.findByRole('radio', { name: 'l' }));
    await waitFor(() => {
      expect(within(screen.getByTestId('form-slot-chart')).getByRole('img')).toHaveAttribute(
        'src',
        'https://a.example/2.png',
      );
    });
  });
});

describe("Form answer — a text slot's value", () => {
  /** A one-page form whose `size` change fires a reaction, showing one slotted body block. */
  function slottedTextForm(block: Partial<DisplayBlock>, data?: SentData): StreamInteraction {
    return question({
      interaction_id: 'q-slot-text',
      answer_format: 'form',
      question: 'Size',
      format_payload: {
        schema: { type: 'object', properties: { size: { type: 'string', enum: ['s', 'l'] } } },
      },
      ...(data !== undefined ? { data } : {}),
      pages: [
        {
          title: 'Size',
          elements: [
            { kind: 'body', slot: 'total', ...block },
            { kind: 'field', name: 'size' },
          ],
        },
      ],
      reactions: { field_changed: ['size'] },
    });
  }

  function totalUpdate(total: unknown): Record<string, unknown> {
    return { values: {}, options: {}, errors: {}, display: { total } };
  }

  it("shows the block's own text, not a send value of the same name, until a reaction fills it", async () => {
    renderCard(slottedTextForm({ text: 'Pending' }, { values: { total: 'sent' } }));

    expect(await screen.findByTestId('form-slot-total')).toHaveTextContent('Pending');
  });

  it('shows nothing in a slot with no own text until a reaction fills it', async () => {
    renderCard(slottedTextForm({}));

    await screen.findByRole('radio', { name: 'l' });
    expect(screen.queryByTestId('form-slot-total')).not.toBeInTheDocument();
  });

  it("shows the reaction's value, and the block's own text again on a null value", async () => {
    const user = userEvent.setup();
    const react = vi
      .fn()
      .mockResolvedValueOnce(totalUpdate(12.5))
      .mockResolvedValueOnce(totalUpdate(null));

    renderCard(slottedTextForm({ text: 'Pending' }, { values: { total: 'sent' } }), { react });

    await user.click(await screen.findByRole('radio', { name: 'l' }));
    await waitFor(() => {
      expect(screen.getByTestId('form-slot-total')).toHaveTextContent('12.5');
    });
    await user.click(screen.getByRole('radio', { name: 's' }));
    await waitFor(() => {
      expect(screen.getByTestId('form-slot-total')).toHaveTextContent('Pending');
    });
  });
});

describe('Form answer — a page drawn as several forms', () => {
  it('posts a file whose read ends in the same moment another field changes', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const started: { result: string | null; onload: (() => void) | null }[] = [];
    vi.stubGlobal(
      'FileReader',
      class {
        result: string | null = null;
        onload: (() => void) | null = null;
        readAsDataURL(): void {
          started.push(this);
        }
      },
    );
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    renderCard(
      question({
        interaction_id: 'q-form-stretches',
        answer_format: 'form',
        question: 'Add the file',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              file: { type: 'string', contentEncoding: 'base64', contentMediaType: 'text/plain' },
              note: { type: 'string' },
            },
          },
        },
        pages: [
          {
            title: 'File',
            elements: [
              { kind: 'field', name: 'file' },
              { kind: 'heading', text: 'And a note' },
              { kind: 'field', name: 'note' },
            ],
          },
        ],
      }),
      { answer },
    );
    fireEvent.drop(screen.getByText(/^Drag & drop a file here/), {
      dataTransfer: { files: [new File(['hi'], 'a.txt', { type: 'text/plain' })] },
    });
    const [reader] = started;
    if (reader === undefined) throw new Error('The read has not started.');
    await act(async () => {
      reader.result = 'data:text/plain;base64,aGk=';
      reader.onload?.();
      // The read settles over a few promise turns; the note changes once it has.
      for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
      fireEvent.change(screen.getByLabelText('note'), { target: { value: 'x' } });
    });

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-form-stretches', {
        answer: { file: 'aGk=', note: 'x' },
      });
    });
  });
});

describe('Form answer — changes and reactions that land before one render', () => {
  const schema = {
    type: 'object',
    properties: {
      file: { type: 'string', contentEncoding: 'base64', contentMediaType: 'text/plain' },
      note: { type: 'string' },
      count: { type: 'string' },
    },
  };
  const field = (name: string) => ({ kind: 'field' as const, name });
  const heading = { kind: 'heading' as const, text: 'And a note' };

  /** Every continuation of a promise that has settled. */
  async function settled(): Promise<void> {
    for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
  }

  it.each([
    ['one surface', undefined],
    [
      'a page drawn as several forms',
      [{ title: 'File', elements: [field('file'), heading, field('note'), field('count')] }],
    ],
  ])('on %s, sends the reaction of a note the file read just before it', async (_, pages) => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    // The file's reaction is still on its way when the note changes.
    const react = vi.fn((_id: string, event: ReactionEvent, values: unknown) =>
      event.kind === 'field_changed' && event.field === 'file'
        ? new Promise<FormUpdate>(() => undefined)
        : Promise.resolve<FormUpdate>({
            values: { count: `Files: ${String(Object.hasOwn(values as object, 'file') ? 1 : 0)}` },
            options: {},
            errors: {},
            display: {},
          }),
    );
    const started: { result: string | null; onload: (() => void) | null }[] = [];
    vi.stubGlobal(
      'FileReader',
      class {
        result: string | null = null;
        onload: (() => void) | null = null;
        readAsDataURL(): void {
          started.push(this);
        }
      },
    );
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    renderCard(
      question({
        interaction_id: 'q-form-together',
        answer_format: 'form',
        format_payload: { schema },
        pages,
        reactions: { field_changed: ['file', 'note'] },
      }),
      { answer, react },
    );
    fireEvent.drop(screen.getByText(/^Drag & drop a file here/), {
      dataTransfer: { files: [new File(['hi'], 'a.txt', { type: 'text/plain' })] },
    });
    const [reader] = started;
    if (reader === undefined) throw new Error('The read has not started.');
    await act(async () => {
      reader.result = 'data:text/plain;base64,aGk=';
      reader.onload?.();
      await settled();
      fireEvent.change(screen.getByLabelText('note'), { target: { value: 'x' } });
    });

    expect(react).toHaveBeenLastCalledWith(
      'q-form-together',
      { kind: 'field_changed', field: 'note' },
      expect.objectContaining({ file: 'aGk=', note: 'x' }),
    );
    await waitFor(() => {
      expect(screen.getByLabelText('count')).toHaveValue('Files: 1');
    });
    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-form-together', {
        answer: { file: 'aGk=', note: 'x', count: 'Files: 1' },
      });
    });
  });

  it.each([
    ['one surface', undefined],
    ['a page', [{ title: 'Note', elements: [field('more'), field('note'), field('count')] }]],
  ])('on %s, keeps a value a reaction filled just before a key', async (_, pages) => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    const reaction = deferred<FormUpdate>();
    renderCard(
      question({
        interaction_id: 'q-form-filled',
        answer_format: 'form',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              more: { type: 'string' },
              note: { type: 'string' },
              count: { type: 'string' },
            },
          },
        },
        pages,
        reactions: { field_changed: ['more'] },
      }),
      { answer, react: vi.fn(() => reaction.promise) },
    );
    fireEvent.change(screen.getByLabelText('more'), { target: { value: 'm' } });
    await act(async () => {
      reaction.resolve({ values: { count: 'one' }, options: {}, errors: {}, display: {} });
      await settled();
      fireEvent.change(screen.getByLabelText('note'), { target: { value: 'x' } });
    });
    expect(screen.getByLabelText('count')).toHaveValue('one');

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-form-filled', {
        answer: { more: 'm', note: 'x', count: 'one' },
      });
    });
  });
});

describe('Form answer — its fields while a press runs', () => {
  const schema = {
    type: 'object',
    properties: { note: { type: 'string' }, more: { type: 'string' } },
  };
  const notePage = { title: 'Note', elements: [{ kind: 'field' as const, name: 'note' }] };
  const morePage = { title: 'More', elements: [{ kind: 'field' as const, name: 'more' }] };
  const refusal: FormUpdate = {
    values: {},
    options: {},
    errors: { note: 'the note is not allowed' },
    display: {},
  };
  const accepted: FormUpdate = { ...refusal, errors: {} };

  it.each([
    ['one surface', undefined],
    ['a last page', [notePage]],
  ])(
    'on %s, take no edit from the press to the answer, and are free after a refusal',
    async (_, pages) => {
      const user = userEvent.setup();
      const reactions = [deferred<FormUpdate>(), deferred<FormUpdate>()] as const;
      const react = vi
        .fn()
        .mockReturnValueOnce(reactions[0].promise)
        .mockReturnValueOnce(reactions[1].promise);
      const sent = deferred<{ interaction_id: string; status: string }>();
      const answer = vi.fn(() => sent.promise);
      renderCard(
        question({
          interaction_id: 'q-form-held',
          answer_format: 'form',
          format_payload: { schema },
          pages,
          reactions: { submitted: true },
        }),
        { react, answer },
      );
      const note = screen.getByLabelText('note');
      const submit = screen.getByRole('button', { name: 'Submit' });
      await user.type(note, 'x');
      await user.click(submit);
      expect(note).toBeDisabled();
      await user.type(note, 'y');
      expect(note).toHaveValue('x');

      reactions[0].resolve(refusal);
      expect(await screen.findByText('the note is not allowed')).toBeInTheDocument();
      expect(note).toBeEnabled();

      await user.type(note, 'z');
      await user.click(submit);
      reactions[1].resolve(accepted);
      await waitFor(() => {
        expect(answer).toHaveBeenCalledWith('q-form-held', { answer: { note: 'xz' } });
      });
      expect(note).toBeDisabled();
      sent.reject(new Error('the door is shut'));
      await waitFor(() => {
        expect(note).toBeEnabled();
      });
    },
  );

  it("take no edit while their page's reaction runs, and are free after its refusal", async () => {
    const user = userEvent.setup();
    const reaction = deferred<FormUpdate>();
    renderCard(
      question({
        answer_format: 'form',
        format_payload: { schema },
        pages: [notePage, morePage],
        reactions: { page_advanced: ['Note'] },
      }),
      { react: vi.fn(() => reaction.promise) },
    );
    const note = screen.getByLabelText('note');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(note).toBeDisabled();
    reaction.resolve(refusal);
    expect(await screen.findByText('the note is not allowed')).toBeInTheDocument();
    expect(note).toBeEnabled();
  });

  it.each([
    ['one surface', undefined],
    ['a page', [notePage]],
  ])("on %s, take edits while a field's reaction runs", async (_, pages) => {
    const user = userEvent.setup();
    renderCard(
      question({
        answer_format: 'form',
        format_payload: { schema },
        pages,
        reactions: { field_changed: ['note'] },
      }),
      { react: vi.fn(() => new Promise<never>(() => undefined)) },
    );
    const note = screen.getByLabelText('note');
    await user.type(note, 'xy');
    expect(note).toBeEnabled();
    expect(note).toHaveValue('xy');
  });
});

describe('Form answer — a field not ready', () => {
  it('holds the Submit while a field of the form is not ready', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    renderCard(
      question({
        interaction_id: 'q-form-files',
        answer_format: 'form',
        question: 'Add the files',
        format_payload: { schema: ATTACHMENTS_ONLY_SCHEMA },
      }),
      { answer },
    );
    const entry = await refuseTypedEntry(user);
    const submit = screen.getByRole('button', { name: 'Submit' });
    expect(submit).toHaveAttribute('aria-disabled', 'true');
    expect(submit).not.toHaveAttribute('disabled');
    await user.click(submit);
    expect(answer).not.toHaveBeenCalled();

    await user.clear(entry);
    await user.click(submit);
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-form-files', { answer: {} });
    });
  });
});

describe('Form answer — the page and the message of a refused answer', () => {
  const PASS: FormUpdate = { values: {}, options: {}, errors: {}, display: {} };
  const properties = { a: { type: 'string' }, b: { type: 'string' } };
  const pages = [
    { title: 'One', elements: [{ kind: 'field' as const, name: 'a' }] },
    { title: 'Two', elements: [{ kind: 'field' as const, name: 'b' }] },
    { title: 'Check', kind: 'review' as const, elements: [] },
  ];
  const status = (): HTMLElement => screen.getByTestId('form-step-status');
  const press = (name: string): Promise<void> =>
    userEvent.setup().click(screen.getByRole('button', { name }));

  it('turns from the review page to the first page with a field the submit reaction refused', async () => {
    const answer = vi.fn().mockResolvedValue(undefined);
    renderCard(
      question({
        answer_format: 'form',
        format_payload: { schema: { type: 'object', properties } },
        pages,
        reactions: { submitted: true },
      }),
      { answer, react: vi.fn().mockResolvedValue({ ...PASS, errors: { b: 'taken', a: 'old' } }) },
    );
    await press('Next');
    await press('Next');
    expect(status()).toHaveTextContent('Step 3 of 3 — Check');
    await press('Confirm');
    await waitFor(() => {
      expect(status()).toHaveTextContent('Step 1 of 3 — One');
    });
    expect(screen.getByText('old')).toBeInTheDocument();
    await press('Next');
    expect(await screen.findByText('taken')).toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it("turns to the earlier page of a field a later page's own reaction refused", async () => {
    renderCard(
      question({
        answer_format: 'form',
        format_payload: { schema: { type: 'object', properties } },
        pages,
        reactions: { page_advanced: ['Two'] },
      }),
      { react: vi.fn().mockResolvedValue({ ...PASS, errors: { a: 'not with this' } }) },
    );
    await press('Next');
    await press('Next');
    expect(await screen.findByText('not with this')).toBeInTheDocument();
    expect(status()).toHaveTextContent('Step 1 of 3 — One');
  });

  it.each([
    ['one surface', undefined, 'Submit'],
    ['a page', pages, 'Next'],
  ])(
    "on %s, a required field emptied after a reaction's message reads as required",
    async (_, sentPages, button) => {
      const user = userEvent.setup();
      const react = vi
        .fn()
        .mockResolvedValue({ ...PASS, errors: { a: 'too short', b: 'not free' } });
      renderCard(
        question({
          answer_format: 'form',
          format_payload: {
            // A cleared number leaves its field without a value.
            schema: {
              type: 'object',
              properties: { ...properties, a: { type: 'integer' } },
              required: ['a'],
            },
          },
          pages: sentPages,
          reactions: { field_changed: ['a'] },
        }),
        { react },
      );
      await user.type(screen.getByLabelText(/^a/), '1');
      expect(await screen.findByText('too short')).toBeInTheDocument();
      react.mockRejectedValue(new Error('down'));
      await user.clear(screen.getByLabelText(/^a/));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: button })).not.toHaveAttribute(
          'aria-disabled',
          'true',
        );
      });
      expect(screen.getByText('too short')).toBeInTheDocument();

      await press(button);
      expect(await screen.findByText('"a" is required')).toBeInTheDocument();
      expect(screen.queryByText('too short')).not.toBeInTheDocument();
      expect(screen.queryAllByText('not free')).toHaveLength(sentPages === undefined ? 1 : 0);

      react.mockResolvedValue({ ...PASS, errors: { a: 'still too short' } });
      await user.type(screen.getByLabelText(/^a/), '2');
      expect(await screen.findByText('still too short')).toBeInTheDocument();
    },
  );

  it.each([
    ['one surface', undefined, 'Submit'],
    ['a page', pages, 'Next'],
  ])(
    'on %s, a required text emptied again and an empty list read as required',
    async (_, sentPages, button) => {
      const user = userEvent.setup();
      const answer = vi.fn().mockResolvedValue(undefined);
      renderCard(
        question({
          answer_format: 'form',
          format_payload: {
            schema: {
              type: 'object',
              properties: {
                ...properties,
                a: { type: 'string' },
                b: { type: 'array', items: { type: 'string', enum: ['x', 'y'] } },
              },
              required: ['a', 'b'],
            },
          },
          pages: sentPages?.map((page, index) =>
            index === 0
              ? { ...page, elements: ['a', 'b'].map((name) => ({ kind: 'field' as const, name })) }
              : { ...page, elements: [] },
          ),
          wording: { form: { fields: { a: { required: 'Enter a name first' } } } },
        }),
        { answer },
      );
      await user.type(screen.getByLabelText(/^a/), 'x');
      await user.clear(screen.getByLabelText(/^a/));
      await press(button);
      expect(await screen.findByText('Enter a name first')).toBeInTheDocument();
      expect(screen.getByText('"b" is required')).toBeInTheDocument();
      expect(answer).not.toHaveBeenCalled();
    },
  );

  it('sends no field left empty: a list picked and unpicked, a text removed, blank lines', async () => {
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
              tags: { type: 'array', items: { type: 'string', enum: ['x', 'y'] }, minItems: 2 },
              mail: { type: 'string', format: 'email' },
              names: { type: 'array', items: { type: 'string' } },
              lead: { type: 'string', visibleWhen: { field: 'names', notEmpty: true } },
            },
            required: ['lead'],
          },
        },
      }),
      { answer },
    );
    await user.click(screen.getByRole('checkbox', { name: 'x' }));
    await user.click(screen.getByRole('checkbox', { name: 'x' }));
    await user.type(screen.getByLabelText(/^mail/), 'x');
    await user.clear(screen.getByLabelText(/^mail/));
    await press('Add item');
    expect(screen.queryByLabelText(/^lead/)).not.toBeInTheDocument();
    await press('Submit');
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-emptied', { answer: {} });
    });
  });

  it('demands and sends a field shown while another is empty, and sends a blank choice picked', async () => {
    const user = userEvent.setup();
    const answer = vi.fn().mockResolvedValue(undefined);
    renderCard(
      question({
        interaction_id: 'q-blank',
        answer_format: 'form',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              phone: { type: 'string' },
              why: { type: 'string', visibleWhen: { field: 'phone', equals: '' } },
              color: {
                oneOf: [
                  { const: '', title: 'No preference' },
                  { const: 'red', title: 'Red' },
                ],
              },
            },
            required: ['why', 'color'],
          },
        },
        data: { values: { phone: '' } },
      }),
      { answer },
    );
    await user.click(screen.getByRole('radio', { name: 'No preference' }));
    await press('Submit');
    expect(await screen.findByText('"why" is required')).toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/^why/), 'x');
    await press('Submit');
    await waitFor(() => {
      expect(answer).toHaveBeenCalledWith('q-blank', {
        answer: { phone: '', why: 'x', color: '' },
      });
    });
  });

  it('holds a required list of blank lines as not answered', async () => {
    const answer = vi.fn();
    const names = { type: 'array', items: { type: 'string' } };
    renderCard(
      question({
        answer_format: 'form',
        format_payload: { schema: { type: 'object', properties: { names }, required: ['names'] } },
      }),
      { answer },
    );
    await press('Add item');
    await press('Submit');
    expect(await screen.findByText('"names" is required')).toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it.each(['a.b', 'a[0]'])('holds the page of the empty required field %s', async (name) => {
    renderCard(
      question({
        answer_format: 'form',
        format_payload: {
          schema: {
            type: 'object',
            properties: { [name]: { type: 'string' }, a: { type: 'string' } },
            required: [name],
          },
        },
        pages: [
          { title: 'One', elements: [{ kind: 'field', name }] },
          { title: 'Two', elements: [{ kind: 'field', name: 'a' }] },
        ],
      }),
    );
    await press('Next');
    expect(await screen.findByText(`"${name}" is required`)).toBeInTheDocument();
    expect(status()).toHaveTextContent('Step 1 of 2 — One');
  });
});
