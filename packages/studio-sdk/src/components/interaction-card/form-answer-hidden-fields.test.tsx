import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { question, renderCard, type SentQuestion } from './test-question-card';

const field = (name: string): { kind: 'field'; name: string } => ({ kind: 'field', name });

const properties = {
  mode: { type: 'string', enum: ['short', 'long'] },
  detail: { type: 'string', visibleWhen: { field: 'mode', equals: 'long' } },
  extra: { type: 'string', visibleWhen: { field: 'detail', notEmpty: true } },
  closing: { type: 'string' },
};

/** Draw a stepped form of `properties`, with `detail` filled in. */
function openPages(
  mode: string,
  pages: SentQuestion['pages'],
  required: string[] = [],
): ReturnType<typeof vi.fn> {
  const answer = vi.fn().mockResolvedValue(undefined);
  renderCard(
    question({
      interaction_id: 'q-hidden',
      answer_format: 'form',
      question: 'Fill in the details',
      format_payload: { schema: { type: 'object', properties, required } },
      data: { values: { mode, detail: 'typed' } },
      pages,
    }),
    { answer },
  );
  return answer;
}

describe('Form answer — a field whose controlling field is hidden', () => {
  it('is not drawn on a later page once its controller is hidden', async () => {
    const user = userEvent.setup();
    const answer = openPages(
      'long',
      [
        { title: 'One', elements: [field('mode'), field('detail')] },
        { title: 'Two', elements: [field('extra'), field('closing')] },
      ],
      ['extra'],
    );

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    expect(await screen.findByLabelText(/extra/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Back' }));
    await user.click(await screen.findByRole('radio', { name: 'short' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByLabelText('closing')).toBeInTheDocument();
    expect(screen.queryByLabelText(/extra/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => {
      expect(answer).toHaveBeenCalled();
    });
  });

  it('is not drawn past a display block of its own page, where it stands alone', async () => {
    openPages('short', [
      {
        title: 'One',
        elements: [
          field('mode'),
          field('detail'),
          { kind: 'body', text: 'Between' },
          field('extra'),
          { kind: 'body', text: 'Below' },
          field('closing'),
        ],
      },
    ]);

    expect(await screen.findByLabelText('closing')).toBeInTheDocument();
    expect(screen.getByText('Between')).toBeInTheDocument();
    expect(screen.queryByLabelText('extra')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('schema-form')).toHaveLength(2);
  });

  it('is absent from the review readback', async () => {
    const user = userEvent.setup();
    openPages('short', [
      { title: 'One', elements: [field('mode')] },
      { title: 'Review', elements: [], kind: 'review' },
    ]);

    await user.click(await screen.findByRole('button', { name: 'Next' }));
    const review = await screen.findByTestId('form-review');
    expect(within(review).getByText('mode')).toBeInTheDocument();
    expect(within(review).queryByText('detail')).not.toBeInTheDocument();
    expect(within(review).queryByText('extra')).not.toBeInTheDocument();
  });

  it('leaves two dates apart on a page while the field one of them shows is hidden', async () => {
    const date = { type: 'string', format: 'date' };
    renderCard(
      question({
        interaction_id: 'q-hidden-dates',
        answer_format: 'form',
        question: 'Pick dates',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              from: date,
              to: { ...date, rangeStart: 'from' },
              note: { type: 'string', visibleWhen: { field: 'to', notEmpty: true } },
            },
          },
        },
        pages: [{ title: 'One', elements: [field('from'), field('to'), field('note')] }],
      }),
    );

    expect(await screen.findByLabelText('to')).toBeInTheDocument();
    expect(screen.queryByLabelText('note')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /from/ })).not.toBeInTheDocument();
  });
});
