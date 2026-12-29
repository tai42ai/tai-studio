/**
 * The thread list's multi-select bulk reset: the row checkboxes and the header
 * select-all appear only for a caller who may delete; select-all ticks the loaded
 * rows; the "Reset selected (N)" confirm names the count; and the fan-out over the
 * per-thread delete door surfaces EVERY result — the threads that reset cleanly
 * drop from the list, and a thread whose delete fails (a 409 with a turn in flight)
 * stays as a failed row with its reason and a Retry that forgets it on a later try; a
 * refused close's 409 also offers Close with force.
 */
import {
  ApiConflictError,
  ApiError,
  ApiUnauthorizedError,
  type ConversationThread,
} from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  fullProjection,
  makeRoute,
  makeThread,
  page,
  PageWriteEnds,
  renderWithProviders,
  scopedProjection,
  type StubApiClient,
} from './test-utils';
import { ThreadList } from './ThreadList';

const ROUTE = 'chat';

function threads(): ConversationThread[] {
  return [
    makeThread({ thread_id: 'chat/+1', client_address: '+1' }),
    makeThread({ thread_id: 'chat/+2', client_address: '+2' }),
    makeThread({ thread_id: 'chat/+3', client_address: '+3' }),
  ];
}

const IN_FLIGHT = "conversation thread 'chat/+3' has a turn in flight; retry once it drains";

/** The 409 of an intake still in flight: no code, so no forced close passes it. */
const inFlight = (): ApiConflictError => new ApiConflictError(IN_FLIGHT, { error: IN_FLIGHT });

const CLOSE_REFUSAL = 'a turn is running; close with force to stop it';

/** The 409 of a refused session close: its `close_refused` code, which `force` passes. */
const closeRefused = (): ApiConflictError =>
  new ApiConflictError(
    CLOSE_REFUSAL,
    { error: CLOSE_REFUSAL, code: 'close_refused' },
    'close_refused',
  );

/**
 * A server stand-in: the listing reads the live set, and a delete drops the thread
 * from it — except `chat/+3`, which keeps rejecting with `refusal` until `release`
 * lets it through. So a refetch after a reset returns exactly the threads that are
 * still present. A forced close answers `forced` where it is given.
 */
function server(refusal: () => ApiConflictError = inFlight, forced?: Promise<never>) {
  const present = new Map(threads().map((thread) => [thread.thread_id, thread]));
  let released = false;
  const client: StubApiClient = {
    listConversationThreads: vi.fn(() => Promise.resolve(page([...present.values()]))),
    deleteConversationThread: vi.fn(
      (_route: string, threadId: string, options?: { readonly force?: boolean }) => {
        if (options?.force === true && forced !== undefined) return forced;
        if (threadId === 'chat/+3' && !released && options?.force !== true) {
          return Promise.reject(refusal());
        }
        present.delete(threadId);
        return Promise.resolve({
          removed: 1,
          route_name: ROUTE,
          thread_id: threadId,
          states_erased: 0,
        });
      },
    ),
  };
  return {
    client,
    delete: client.deleteConversationThread as ReturnType<typeof vi.fn>,
    release: () => {
      released = true;
    },
  };
}

function renderList(client: StubApiClient, admin = true) {
  return renderWithProviders(
    <PageWriteEnds route={ROUTE}>
      {(ends) => (
        <ThreadList
          route={ROUTE}
          selected={undefined}
          status={undefined}
          address={undefined}
          listRef={createRef<HTMLDivElement>()}
          detailRef={() => undefined}
          bulk={ends.bulk}
        />
      )}
    </PageWriteEnds>,
    { client, projection: admin ? fullProjection() : scopedProjection() },
  );
}

/** A client that only lists (plus any extra stubbed methods), for the select tests. */
function listClient(extra: StubApiClient = {}): StubApiClient {
  return {
    listConversationThreads: vi.fn(() => Promise.resolve(page(threads()))),
    ...extra,
  };
}

describe('ThreadList — multi-select bulk reset', () => {
  it('offers no selection surface to a caller who cannot delete', async () => {
    renderList(listClient(), false);

    await screen.findByText('+1');
    expect(screen.queryByRole('checkbox', { name: 'Select all threads' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Select thread chat/+1' })).toBeNull();
  });

  it('select-all ticks every loaded row', async () => {
    const user = userEvent.setup();
    renderList(listClient({ deleteConversationThread: vi.fn() as never }));

    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));

    for (const id of ['chat/+1', 'chat/+2', 'chat/+3']) {
      expect(screen.getByRole('checkbox', { name: `Select thread ${id}` })).toBeChecked();
    }
    expect(screen.getByRole('button', { name: 'Reset selected (3)' })).toBeInTheDocument();
  });

  it('names the selected count in the confirm', async () => {
    const user = userEvent.setup();
    renderList(listClient({ deleteConversationThread: vi.fn() as never }));

    await user.click(await screen.findByRole('checkbox', { name: 'Select thread chat/+1' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select thread chat/+2' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (2)' }));

    expect(screen.getByText(/Reset 2 selected threads\?/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset 2 threads' })).toBeInTheDocument();
  });

  it('fans out the reset, drops the threads that reset and surfaces the one that failed', async () => {
    const api = server();
    const user = userEvent.setup();
    renderList(api.client);

    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 3 threads' }));

    // Every selected thread went through the one per-thread door, once each.
    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledTimes(3);
    });
    expect(api.delete).toHaveBeenCalledWith(ROUTE, 'chat/+1');
    expect(api.delete).toHaveBeenCalledWith(ROUTE, 'chat/+2');
    expect(api.delete).toHaveBeenCalledWith(ROUTE, 'chat/+3');

    // The failure is loud: a per-thread row with its reason and a Retry.
    const result = await screen.findByTestId('conversation-bulk-reset-result');
    expect(
      within(result)
        .getAllByRole('alert')
        .map((alert) => alert.textContent),
    ).toEqual(['2 threads reset. 1 thread could not be reset:', `Thread chat/+3: ${IN_FLIGHT}`]);
    expect(result).toHaveTextContent('2 threads reset.');
    expect(result).toHaveTextContent('1 thread could not be reset:');
    expect(result).toHaveTextContent(`Thread chat/+3: ${IN_FLIGHT}`);
    expect(within(result).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(within(result).queryByRole('button', { name: /with force/ })).toBeNull();

    // The two that reset cleanly have left the list; the failed one stays.
    await waitFor(() => {
      expect(screen.queryByText('+1')).toBeNull();
    });
    expect(screen.queryByText('+2')).toBeNull();
    expect(screen.getByText('+3')).toBeInTheDocument();
  });

  it('stops at the first 401, trying no further thread', async () => {
    const deleteConversationThread = vi.fn().mockRejectedValue(new ApiUnauthorizedError());
    const user = userEvent.setup();
    renderList(listClient({ deleteConversationThread }));

    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 3 threads' }));

    const result = await screen.findByTestId('conversation-bulk-reset-result');
    expect(result).toHaveTextContent('1 thread could not be reset:');
    expect(result).toHaveTextContent('Thread chat/+1: unauthorized');
    expect(deleteConversationThread).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Reset selected (3)' })).toBeInTheDocument();
  });

  it('retries a failed thread and forgets it once the turn clears', async () => {
    const api = server();
    const user = userEvent.setup();
    renderList(api.client);

    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 3 threads' }));

    const result = await screen.findByTestId('conversation-bulk-reset-result');
    expect(await within(result).findByRole('button', { name: 'Retry' })).toBeInTheDocument();

    // The in-flight turn clears; the retry now succeeds and the row leaves.
    api.release();
    await user.click(within(result).getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.queryByText('+3')).toBeNull();
    });
    expect(screen.getByTestId('conversation-bulk-reset-result')).toHaveTextContent(
      '3 threads reset.',
    );
    expect(
      within(screen.getByTestId('conversation-bulk-reset-result')).queryByRole('button', {
        name: 'Retry',
      }),
    ).toBeNull();
  });

  it('keeps the focus on the pressed Retry while it runs, and retries once', async () => {
    const api = server(closeRefused);
    const user = userEvent.setup();
    renderList(api.client);
    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 3 threads' }));
    const retry = await screen.findByRole('button', { name: 'Retry' });

    const run = deferred<never>();
    api.delete.mockReturnValue(run.promise);
    const before = api.delete.mock.calls.length;
    retry.focus();
    await user.keyboard('{Enter}');
    expect(api.delete).toHaveBeenCalledTimes(before + 1);

    expect(retry).not.toHaveAttribute('disabled');
    expect(retry).toHaveAttribute('aria-disabled', 'true');
    expect(retry).toHaveAccessibleName('Retrying…');
    expect(retry).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(api.delete).toHaveBeenCalledTimes(before + 1);
    expect(screen.getByRole('button', { name: 'Close thread chat/+3 with force' })).toBeDisabled();

    await act(async () => {
      run.reject(inFlight());
      await run.promise.catch(() => undefined);
    });
    expect(await screen.findByRole('button', { name: 'Retry' })).toBe(retry);
    expect(retry).toHaveFocus();
  });

  it('says a retry once at its press, and the same refusal again when it ends', async () => {
    const api = server();
    api.delete.mockRejectedValue(inFlight());
    const user = userEvent.setup();
    renderList(api.client);
    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 3 threads' }));
    const result = await screen.findByTestId('conversation-bulk-reset-result');
    const alerts = within(result).getAllByRole('alert');
    const texts = alerts.map((alert) => alert.textContent);
    const [summary, pressed, ...others] = alerts;
    expect(others).toHaveLength(2);

    const run = deferred<never>();
    api.delete.mockReturnValue(run.promise);
    const [retry] = within(result).getAllByRole('button', { name: 'Retry' });
    if (retry === undefined) throw new Error('no Retry');
    await user.click(retry);
    expect(within(result).getAllByRole('alert')).toEqual([summary, ...others]);
    expect([summary, ...others].map((alert) => alert?.textContent)).toEqual([
      texts[0],
      texts[2],
      texts[3],
    ]);
    expect(
      within(result)
        .getAllByRole('status')
        .filter((region) => region.textContent === 'Retrying…'),
    ).toHaveLength(1);

    await act(async () => {
      run.reject(inFlight());
      await run.promise.catch(() => undefined);
    });
    const again = within(result).getAllByRole('alert');
    expect(again.map((alert) => alert.textContent)).toEqual(texts);
    expect(again[1]).not.toBe(pressed);
  });

  it('puts the focus on the result when the retried row leaves with its Retry', async () => {
    const api = server();
    const user = userEvent.setup();
    renderList(api.client);
    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 3 threads' }));
    const retry = await screen.findByRole('button', { name: 'Retry' });
    api.release();
    retry.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(retry).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId('conversation-bulk-reset-result')).toHaveFocus();
    });
  });

  it("offers a refused close's thread Close with force, its line verbatim, which deletes it with force", async () => {
    const api = server(closeRefused);
    const user = userEvent.setup();
    renderList(api.client);

    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 3 threads' }));

    const result = await screen.findByTestId('conversation-bulk-reset-result');
    expect(api.delete).toHaveBeenCalledWith(ROUTE, 'chat/+3');
    await user.click(
      await within(result).findByRole('button', { name: 'Close thread chat/+3 with force' }),
    );
    const confirm = await screen.findByRole('dialog', { name: 'Delete thread' });
    expect(within(confirm).getByText(CLOSE_REFUSAL)).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Close with force' }));

    await waitFor(() => {
      expect(api.delete).toHaveBeenLastCalledWith(ROUTE, 'chat/+3', { force: true });
    });
    await waitFor(() => {
      expect(screen.queryByText('+3')).toBeNull();
    });
    expect(screen.getByTestId('conversation-bulk-reset-result')).toHaveTextContent(
      '3 threads reset.',
    );
  });

  it('shows a forced close cancelled then rejected as the reason on its row', async () => {
    const forced = deferred<never>();
    const api = server(closeRefused, forced.promise);
    const user = userEvent.setup();
    renderList(api.client);

    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 3 threads' }));

    const result = await screen.findByTestId('conversation-bulk-reset-result');
    await user.click(
      await within(result).findByRole('button', { name: 'Close thread chat/+3 with force' }),
    );
    const confirm = await screen.findByRole('dialog', { name: 'Delete thread' });
    await user.click(within(confirm).getByRole('button', { name: 'Close with force' }));
    await waitFor(() => {
      expect(api.delete).toHaveBeenLastCalledWith(ROUTE, 'chat/+3', { force: true });
    });
    await cancelDialog(confirm);

    act(() => {
      forced.reject(new ApiError('the thread store is unavailable', 503));
    });

    await waitFor(() => {
      expect(result).toHaveTextContent('Thread chat/+3: the thread store is unavailable');
    });
    expect(result).not.toHaveTextContent(CLOSE_REFUSAL);
  });

  it('offers no forced close on a failure that is no refused close', async () => {
    const user = userEvent.setup();
    renderList(
      listClient({
        deleteConversationThread: vi.fn().mockRejectedValue(new ApiError('store down', 503)),
      }),
    );

    await user.click(await screen.findByRole('checkbox', { name: 'Select thread chat/+1' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (1)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 1 thread' }));

    const result = await screen.findByTestId('conversation-bulk-reset-result');
    expect(await within(result).findByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(within(result).queryByRole('button', { name: /with force/ })).toBeNull();
  });

  it('holds its confirm open until the run ends', async () => {
    const run = deferred<unknown>();
    const user = userEvent.setup();
    renderList(listClient({ deleteConversationThread: vi.fn(() => run.promise) as never }));
    await user.click(await screen.findByRole('checkbox', { name: 'Select thread chat/+1' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (1)' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Reset 1 thread' }));

    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBe(dialog);

    run.resolve({ removed: 1 });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.getByTestId('conversation-bulk-reset-result')).toHaveTextContent(
      '1 thread reset.',
    );
  });

  it('calls no delete when the confirm is cancelled', async () => {
    const deleteConversationThread = vi.fn();
    const user = userEvent.setup();
    renderList(listClient({ deleteConversationThread: deleteConversationThread as never }));

    await user.click(await screen.findByRole('checkbox', { name: 'Select thread chat/+1' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (1)' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByText(/Reset 1 selected thread\?/)).toBeNull();
    });
    expect(deleteConversationThread).not.toHaveBeenCalled();
  });
});

/** The bulk reset confirm's one line for `count` selected threads. */
function resetLine(count: number): string {
  return `Reset ${String(count)} selected thread${count === 1 ? '' : 's'}? This forgets each thread’s transcript on every route it spans. Where a route targets an agent, each thread’s current session there is closed. Other sessions are not touched, and any other memory of the conversations may stay. It cannot be undone.`;
}

/** The routes list's read as the page would answer it: one route of each target kind, or a failure. */
const ROUTES_READS: readonly (readonly [string, () => Promise<unknown>])[] = [
  ['an agent-targeted route', () => Promise.resolve(page([makeRoute({ route_name: ROUTE })]))],
  [
    'a session-targeted route',
    () =>
      Promise.resolve(
        page([makeRoute({ route_name: ROUTE, target_kind: 'session', target_name: 'ses-1' })]),
      ),
  ],
  [
    'a tool-targeted route',
    () =>
      Promise.resolve(
        page([makeRoute({ route_name: ROUTE, target_kind: 'tool', target_name: 'relay' })]),
      ),
  ],
  [
    'a failed routes list',
    () => Promise.reject(new ApiError('the route store is unavailable', 503)),
  ],
];

describe.each(ROUTES_READS)(
  'ThreadList — the bulk reset confirm’s one line on %s',
  (_, readRoutes) => {
    it.each([1, 2])(
      'shows the one line for %i selected, reading nothing to choose it',
      async (count) => {
        const user = userEvent.setup();
        const listConversationRoutes = vi.fn().mockImplementation(readRoutes);
        renderList(
          listClient({ listConversationRoutes, deleteConversationThread: vi.fn() as never }),
        );

        for (const id of ['chat/+1', 'chat/+2'].slice(0, count)) {
          await user.click(await screen.findByRole('checkbox', { name: `Select thread ${id}` }));
        }
        await user.click(screen.getByRole('button', { name: `Reset selected (${String(count)})` }));

        expect(within(screen.getByRole('dialog')).getByText(resetLine(count))).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Close with force' })).toBeNull();
        expect(listConversationRoutes).not.toHaveBeenCalled();
      },
    );
  },
);
