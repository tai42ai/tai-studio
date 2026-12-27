import type { FormPage } from '@tai42/api-client';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { question, renderCard } from './test-question-card';

describe('Interaction card — the direction of its text', () => {
  it('is taken from the question, the form and the typed text, each from its own', async () => {
    renderCard(
      question({
        interaction_id: 'q-direction',
        answer_format: 'form',
        question: 'מתי נוח לך?',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              note: { type: 'string', title: 'הערה' },
              day: { type: 'string', format: 'date' },
              size: { type: 'string', enum: ['קטן', 'גדול'], control: 'radio' },
              colour: { type: 'string', enum: ['כחול', 'ירוק'], control: 'dropdown' },
            },
          },
        },
      }),
    );

    const note = await screen.findByLabelText('הערה');
    expect(note).toHaveAttribute('dir', 'auto');
    expect(screen.getByText('מתי נוח לך?')).toHaveAttribute('dir', 'auto');
    expect(note.closest('[data-answer-control]')).toHaveAttribute('dir', 'auto');
    // These follow the form around them.
    expect(screen.getByLabelText('day')).not.toHaveAttribute('dir');
    expect(screen.getByRole('radiogroup')).not.toHaveAttribute('dir');
    expect(screen.getByRole('combobox')).not.toHaveAttribute('dir');
  });

  it("of a form of several steps is not taken from the card's own words", async () => {
    const pages: FormPage[] = [
      {
        title: 'פרטים',
        kind: 'input',
        elements: [{ kind: 'field', name: 'note' }],
        button_label: null,
      },
      { title: 'סיכום', kind: 'review', elements: [], button_label: null },
    ];
    renderCard(
      question({
        interaction_id: 'q-steps',
        answer_format: 'form',
        question: 'מתי נוח לך?',
        format_payload: {
          schema: { type: 'object', properties: { note: { type: 'string', title: 'הערה' } } },
        },
        pages,
      }),
    );

    // `dir="auto"` passes over a `bdi`: the page's title is the first text it reads.
    const status = await screen.findByTestId('form-step-status');
    expect(status).toHaveTextContent('Step 1 of 2 — פרטים');
    expect(screen.getByText('Step 1 of 2')).toHaveProperty('tagName', 'BDI');
  });
});
