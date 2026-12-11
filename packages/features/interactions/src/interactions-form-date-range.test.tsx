import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { emitFrame, interactionJson, renderInbox } from './test-utils';

describe('InteractionsPage — form preview: a range END bounded by its START', () => {
  it("bounds the END on a later page by the START's date", async () => {
    const user = userEvent.setup();
    const { channel } = renderInbox();
    await emitFrame(
      channel,
      'interaction.add',
      interactionJson({
        interaction_id: 'q-range-pages',
        format: 'form',
        prompt: 'Pick dates',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              start: { type: 'string', format: 'date' },
              end: { type: 'string', format: 'date', rangeStart: 'start', minDate: '2026-01-02' },
            },
          },
          pages: [
            { title: 'One', elements: [{ kind: 'field', name: 'start' }] },
            { title: 'Two', elements: [{ kind: 'field', name: 'end' }] },
          ],
        },
      }),
    );

    await user.type(await screen.findByLabelText('start'), '2026-01-10');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByLabelText('end')).toHaveAttribute('min', '2026-01-10');
  });

  it("holds the END's page on an END before a START from an earlier page", async () => {
    const user = userEvent.setup();
    const { channel } = renderInbox();
    await emitFrame(
      channel,
      'interaction.add',
      interactionJson({
        interaction_id: 'q-range-order-pages',
        format: 'form',
        prompt: 'Pick dates',
        format_payload: {
          schema: {
            type: 'object',
            properties: {
              start: { type: 'string', format: 'date' },
              end: { type: 'string', format: 'date', rangeStart: 'start' },
              note: { type: 'string' },
            },
          },
          pages: [
            { title: 'One', elements: [{ kind: 'field', name: 'start' }] },
            { title: 'Two', elements: [{ kind: 'field', name: 'end' }] },
            { title: 'Three', elements: [{ kind: 'field', name: 'note' }] },
          ],
        },
      }),
    );

    await user.type(await screen.findByLabelText('start'), '2026-01-10');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.type(await screen.findByLabelText('end'), '2026-01-05');
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText(/must be on or after the start date/)).toBeInTheDocument();
    expect(screen.getByLabelText('end')).toBeInTheDocument();
    expect(screen.queryByLabelText('note')).not.toBeInTheDocument();
  });
});
