import { type ApiClient, ApiError } from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { InteractionsPage } from './interactions';
import {
  fullProjection,
  interactionsPage,
  makeChannel,
  pendingItem,
  renderWithProviders,
  scopedProjection,
  settle,
  stubClient,
} from './test-utils';

const bad = (id: string) => ({
  interaction_id: id,
  group_id: `g-${id}`,
  error: 'ValidationError: refused',
});

async function renderPage(
  parts: Pick<Parameters<typeof stubClient>[0], 'listInteractions' | 'cancelInteraction'>,
  projection = fullProjection(),
): Promise<void> {
  const client = stubClient({ channel: makeChannel(), ...parts });
  renderWithProviders(<InteractionsPage search={{}} />, { client, projection });
  await settle();
}

const cards = (): HTMLElement[] => screen.queryAllByTestId('interaction-unreadable');

describe('InteractionsPage — questions that cannot be read', () => {
  it('names each one in place of the empty state', async () => {
    const page = interactionsPage([], { unreadable: [bad('q1'), bad('q2')] });
    await renderPage({ listInteractions: vi.fn().mockResolvedValue(page) });

    expect(cards()).toHaveLength(2);
    expect(cards()[0]).toHaveTextContent('q1');
    expect(cards()[0]).toHaveTextContent('Cannot be read');
    expect(cards()[0]).toHaveTextContent('It waits until it is cancelled.');
    expect(cards()[1]).toHaveTextContent('q2');
    expect(screen.queryByText('No pending questions')).not.toBeInTheDocument();
  });

  it('puts them before the questions that can be read, once however many pages carry them', async () => {
    const unreadable = [bad('bad-1')];
    const listInteractions = vi.fn<ApiClient['listInteractions']>((cursor) =>
      Promise.resolve(
        cursor === undefined
          ? interactionsPage([pendingItem('q1')], { total: 2, next_cursor: 'c2', unreadable })
          : interactionsPage([pendingItem('q2')], { total: 2, unreadable }),
      ),
    );
    await renderPage({ listInteractions });
    await userEvent.click(screen.getByTestId('interactions-load-more'));
    await waitFor(() => {
      expect(screen.getAllByTestId('interaction-card')).toHaveLength(2);
    });

    const [card] = cards();
    expect(cards()).toHaveLength(1);
    for (const readable of screen.getAllByTestId('interaction-card')) {
      expect(card?.compareDocumentPosition(readable)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });

  it('cancels one by its id through the confirm, and the re-read list drops it', async () => {
    let unreadable = [bad('q1')];
    const listInteractions = vi.fn(() => Promise.resolve(interactionsPage([], { unreadable })));
    const cancelInteraction = vi.fn((id: string) => {
      unreadable = [];
      return Promise.resolve({ interaction_id: id, status: 'cancelled' as const });
    });
    await renderPage({ listInteractions, cancelInteraction });

    const button = screen.getByRole('button', { name: 'Cancel question' });
    expect(button).toHaveAccessibleDescription('q1');
    await userEvent.click(button);
    expect(cancelInteraction).not.toHaveBeenCalled();
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Withdraw question' }),
    );

    expect(cancelInteraction).toHaveBeenCalledExactlyOnceWith('q1');
    expect(await screen.findByText('No pending questions')).toBeInTheDocument();
    expect(cards()).toHaveLength(0);
  });

  it('keeps the card and says the refusal when the cancel fails', async () => {
    const page = interactionsPage([], { unreadable: [bad('q1')] });
    await renderPage({
      listInteractions: vi.fn().mockResolvedValue(page),
      cancelInteraction: vi.fn().mockRejectedValue(new ApiError('store unavailable', 500)),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Cancel question' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Withdraw question' }));

    expect(await within(dialog).findByText(/store unavailable/)).toBeInTheDocument();
    expect(cards()).toHaveLength(1);
  });

  it('offers no cancel to a session that may not cancel', async () => {
    const page = interactionsPage([], { unreadable: [bad('q1')] });
    await renderPage(
      { listInteractions: vi.fn().mockResolvedValue(page) },
      scopedProjection({ routes: [{ path: '/api/interactions', methods: ['GET'] }] }),
    );

    expect(cards()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Cancel question' })).not.toBeInTheDocument();
  });
});
