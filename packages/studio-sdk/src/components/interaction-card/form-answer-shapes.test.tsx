import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { question, renderCard } from './test-question-card';

const how = { type: 'string', enum: ['call', 'mail', 'visit'] };
const call = {
  type: 'object',
  title: 'Call',
  properties: { how, number: { type: 'string', title: 'Number' } },
  required: ['number'],
};
const mail = {
  type: 'object',
  title: 'Mail',
  properties: {
    how,
    address: {
      type: 'string',
      title: 'Address',
      visibleWhen: { field: 'how', equals: 'mail' },
    },
  },
  required: ['address'],
};

describe('Form answer — a form opened on an answer that leaves a hidden field of its shape out', () => {
  describe.each([
    ['listed last', [call, mail]],
    ['listed first', [mail, call]],
  ])('with that shape %s', (_order, anyOf) => {
    it('draws that shape and sends the answer', async () => {
      const user = userEvent.setup();
      const answer = vi.fn().mockResolvedValue(undefined);
      renderCard(
        question({
          interaction_id: 'q-shape',
          answer_format: 'form',
          question: 'How shall we reach you?',
          format_payload: { schema: { type: 'object', properties: { contact: { anyOf } } } },
          data: { values: { contact: { how: 'visit' } } },
        }),
        { answer },
      );

      expect(await screen.findByRole('combobox', { name: 'Variant' })).toHaveTextContent('Mail');
      expect(screen.queryByLabelText(/Number/)).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Submit' }));
      await waitFor(() => {
        expect(answer).toHaveBeenCalledWith('q-shape', { answer: { contact: { how: 'visit' } } });
      });
    });
  });
});
