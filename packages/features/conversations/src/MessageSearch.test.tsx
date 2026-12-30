/**
 * The route-wide message search: it reads the search door with the needle, renders
 * each hit with a link into its thread, says how far it looked while its scan stopped short
 * of the route's end, shows the empty copy when nothing matches, reads a 403 as the
 * role's refusal and a 404 as not there or not yours, retries a failed read, and pages forward through the matches without blanking the hits on screen
 * even when a further page fails.
 */
import { ApiError } from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MessageSearch } from './MessageSearch';
import { makeMessage, page, renderWithProviders } from './test-utils';

function renderSearch(searchConversationMessages: unknown, q = 'widget') {
  return renderWithProviders(<MessageSearch route="chat" q={q} />, {
    client: { searchConversationMessages } as never,
  });
}

describe('MessageSearch', () => {
  it('reads the search door with the needle + paging window', async () => {
    const search = vi
      .fn()
      .mockResolvedValue(page([makeMessage({ inbound_text: 'widget please' })]));
    renderSearch(search);

    await screen.findByTestId('conversation-message-search');
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ routeName: 'chat', q: 'widget' }),
      expect.anything(),
    );
  });

  it('links each hit into the thread it belongs to', async () => {
    renderSearch(vi.fn().mockResolvedValue(page([makeMessage()])));
    const link = await screen.findByRole('link', { name: 'Open thread svc-chat/+15551234567' });
    expect(link).toBeInTheDocument();
  });

  it('shows the empty copy when nothing matches', async () => {
    renderSearch(vi.fn().mockResolvedValue(page([])));
    expect(await screen.findByText('No matching messages')).toBeInTheDocument();
  });

  it('says how far it looked over the pages held, until a page reaches the end', async () => {
    const user = userEvent.setup();
    renderSearch(
      vi
        .fn()
        .mockResolvedValueOnce(page([makeMessage({ message_id: 'm1' })], 'c1', true, 400))
        .mockResolvedValueOnce(page([makeMessage({ message_id: 'm2' })], 'c2', true, 300))
        .mockResolvedValueOnce(page([makeMessage({ message_id: 'm3' })], null, false, 20)),
    );
    expect(await screen.findByTestId('conversation-truncated')).toHaveTextContent(
      'Looked at 400 messages so far. Load more to look further.',
    );

    await user.click(screen.getByRole('button', { name: 'Load more matches' }));
    expect(
      await screen.findByText('Looked at 700 messages so far. Load more to look further.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Load more matches' }));
    await waitFor(() => {
      expect(screen.queryByTestId('conversation-truncated')).toBeNull();
    });
  });

  it('goes on looking from an empty pane, past a page that failed', async () => {
    const user = userEvent.setup();
    renderSearch(
      vi
        .fn()
        .mockResolvedValueOnce(page([], 'c1', true, 400))
        .mockRejectedValueOnce(new ApiError('page gone', 500))
        .mockResolvedValueOnce(page([makeMessage()], null, false, 5)),
    );
    expect(await screen.findByText('No match yet')).toBeInTheDocument();
    expect(
      screen.getByText('No messages among the 400 looked at matches. Load more to look further.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('No matching messages')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Load more matches' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load more matches: page gone');
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('conversation-message-search')).toBeInTheDocument();
    expect(screen.queryByText('No match yet')).toBeNull();
  });

  it("reads a 403 as the role's refusal, not a failure", async () => {
    renderSearch(vi.fn().mockRejectedValue(new ApiError('forbidden', 403)));
    expect(await screen.findByText('Not available to this session')).toBeInTheDocument();
    expect(
      screen.getByText("Searching a route's messages needs your role to read conversations."),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reads the 404 as "not there, or not yours", with no retry', async () => {
    renderSearch(vi.fn().mockRejectedValue(new ApiError('conversation route not found', 404)));
    expect(await screen.findByText('No longer available')).toBeInTheDocument();
    expect(
      screen.getByText('This route does not exist, or it is not yours or shared with you.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('retries the initial read after a failure', async () => {
    const user = userEvent.setup();
    const search = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('search reader exploded', 500))
      .mockResolvedValue(page([makeMessage({ inbound_text: 'widget please' })]));
    renderSearch(search);

    expect(await screen.findByRole('alert')).toHaveTextContent('search reader exploded');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('conversation-message-search')).toBeInTheDocument();
  });

  it('pages forward through the matches', async () => {
    const user = userEvent.setup();
    const first = makeMessage({ message_id: 'm1', client_address: '+1000' });
    const second = makeMessage({
      message_id: 'm2',
      thread_id: 'svc-chat/+15559999999',
      client_address: '+2000',
    });
    const search = vi
      .fn()
      .mockResolvedValueOnce(page([first], 'c1'))
      .mockResolvedValueOnce(page([second]));
    renderSearch(search);

    await user.click(await screen.findByRole('button', { name: 'Load more matches' }));

    expect(
      await screen.findByRole('link', { name: `Open thread ${second.thread_id}` }),
    ).toBeInTheDocument();
    expect(search).toHaveBeenLastCalledWith(
      expect.objectContaining({ routeName: 'chat', q: 'widget', cursor: 'c1' }),
      expect.anything(),
    );
    expect(screen.queryByRole('button', { name: 'Load more matches' })).toBeNull();
  });

  it('lists a record two pages return once, as the later page read it', async () => {
    const user = userEvent.setup();
    const search = vi
      .fn()
      .mockResolvedValueOnce(page([makeMessage({ message_id: 'm1', answer: 'first copy' })], 'c1'))
      .mockResolvedValueOnce(page([makeMessage({ message_id: 'm1', answer: 'last copy' })]));
    renderSearch(search);

    await user.click(await screen.findByRole('button', { name: 'Load more matches' }));

    expect(await screen.findByText('last copy')).toBeInTheDocument();
    expect(screen.queryByText('first copy')).toBeNull();
  });

  it('keeps the hits on screen when a further page fails, and offers that page a retry', async () => {
    const user = userEvent.setup();
    const first = makeMessage({ message_id: 'm1', client_address: '+1000' });
    const second = makeMessage({
      message_id: 'm2',
      thread_id: 'svc-chat/+15559999999',
      client_address: '+2000',
    });
    const search = vi
      .fn()
      .mockResolvedValueOnce(page([first], 'c1'))
      .mockRejectedValueOnce(new ApiError('page gone', 500))
      .mockResolvedValueOnce(page([second]));
    renderSearch(search);

    await user.click(await screen.findByRole('button', { name: 'Load more matches' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load more matches: page gone');
    expect(screen.getByTestId('conversation-message-search')).toBeInTheDocument();

    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(
      await screen.findByRole('link', { name: `Open thread ${second.thread_id}` }),
    ).toBeInTheDocument();
  });
});
