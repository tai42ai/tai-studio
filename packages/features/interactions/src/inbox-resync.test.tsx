/**
 * The inbox's reads: on every (re)connect, and for a question no loaded page holds. The tail
 * carries no backlog, so the connect's own read is what brings a question raised before the
 * tail opened; a list read that reached the server earlier is never taken for it. Every list read and every connection is held
 * until the test lets it go, and a read's answer is fixed when it reaches the server.
 */
import type { ApiClient, Interaction, InteractionsPage as InboxPage } from '@tai42/api-client';
import { refocusWindow } from '@tai42/test-support';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { InteractionsPage } from './interactions';
import { InteractionsBadge } from './InteractionsBadge';
import {
  emitFrame,
  fullProjection,
  idJson,
  interactionsPage,
  makeChannel,
  pendingItem,
  renderWithProviders,
  settle,
  type StreamChannel,
} from './test-utils';

interface HeldRead {
  readonly cursor: string | undefined;
  readonly signal: AbortSignal | undefined;
  answer(): Promise<void>;
  fail(): Promise<void>;
}

interface HeldConnection {
  readonly channel: StreamChannel;
  open(): Promise<void>;
}

/** The entry at `index`, or a failure naming how many there are. */
function nth<T>(held: readonly T[], index: number): T {
  const entry = held[index];
  if (entry === undefined) throw new Error(`no entry ${String(index)} of ${String(held.length)}`);
  return entry;
}

/** Run `step` and let everything it set off reach the screen. */
async function flush(step: () => void): Promise<void> {
  await act(async () => {
    step();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await settle();
}

/** A server whose pending set the test writes; `pageOf` is its answer to one list read. */
function heldServer(pageOf: (pending: readonly Interaction[], cursor?: string) => InboxPage) {
  const pending: Interaction[] = [];
  const reads: HeldRead[] = [];
  const connections: HeldConnection[] = [];
  const client = {
    listInteractions: (cursor?: string, _pageSize?: number, signal?: AbortSignal) =>
      new Promise<InboxPage>((resolve, reject) => {
        const page = pageOf([...pending], cursor);
        reads.push({
          cursor,
          signal,
          answer: () =>
            flush(() => {
              resolve(page);
            }),
          fail: () =>
            flush(() => {
              reject(new Error('list door down'));
            }),
        });
      }),
    streamInteractions: () =>
      new Promise((resolve) => {
        const channel = makeChannel();
        connections.push({
          channel,
          open: () =>
            flush(() => {
              resolve(channel.iterator);
            }),
        });
      }),
    answerInteraction: vi.fn(),
    cancelInteraction: vi.fn().mockResolvedValue(undefined),
    listChannels: vi.fn().mockResolvedValue({ channels: [] }),
  } as unknown as ApiClient;
  const newestRead = (): HeldRead => nth(reads, reads.length - 1);
  return { pending, reads, connections, client, newestRead };
}

const QUESTION = 'Raised before the tail opened?';

beforeEach(() => {
  // No reconnect backoff.
  vi.spyOn(Math, 'random').mockReturnValue(0);
});

afterEach(() => {
  vi.restoreAllMocks();
});

it('the page lists a question raised after its first read was served and before the tail opened', async () => {
  const server = heldServer((pending) => interactionsPage(pending));
  renderWithProviders(<InteractionsPage search={{}} />, { client: server.client });
  await settle();
  server.pending.push(pendingItem('a', { question: QUESTION }));

  await nth(server.connections, 0).open();
  await nth(server.reads, 0).answer();
  // The first read's answer cannot hold the question, so it is never shown as the inbox.
  expect(screen.queryByText('No pending questions')).toBeNull();
  expect(nth(server.reads, 0).signal?.aborted).toBe(true);

  await nth(server.reads, 1).answer();
  expect(screen.getByText(QUESTION)).toBeInTheDocument();
  expect(server.reads).toHaveLength(2);
});

it('the badge counts a question raised after its first read was served and before the tail opened', async () => {
  const server = heldServer((pending) => interactionsPage(pending));
  renderWithProviders(<InteractionsBadge />, { client: server.client });
  await settle();
  server.pending.push(pendingItem('a'));

  await nth(server.connections, 0).open();
  await nth(server.reads, 0).answer();
  await nth(server.reads, 1).answer();

  const badge = screen.getByTestId('interactions-badge');
  expect(badge).toHaveTextContent('1');
  expect(badge).not.toHaveAttribute('data-degraded');
});

it('a reconnect abandons the read in flight of a list that never loaded', async () => {
  const server = heldServer((pending) => interactionsPage(pending));
  renderWithProviders(
    <>
      <InteractionsBadge />
      <InteractionsPage search={{}} />
    </>,
    { client: server.client },
  );
  await settle();
  for (const connection of [...server.connections]) await connection.open();
  for (const read of [...server.reads]) await read.fail();

  // The window's focus starts a read, then a question is raised, then the tail reconnects.
  const beforeFocus = server.reads.length;
  await flush(refocusWindow);
  expect(server.reads).toHaveLength(beforeFocus + 1);
  server.pending.push(pendingItem('a', { question: QUESTION }));
  await flush(() => {
    nth(server.connections, 1).channel.close();
  });
  await nth(server.connections, 2).open();

  await nth(server.reads, beforeFocus).answer();
  await nth(server.reads, beforeFocus + 1).answer();
  expect(screen.getByText(QUESTION)).toBeInTheDocument();
  expect(screen.getByTestId('interactions-badge')).toHaveTextContent('1');
});

it('a reconnect with a read in flight keeps the cards and reads every held page again', async () => {
  const server = heldServer((pending, cursor) =>
    cursor === undefined
      ? interactionsPage(pending.slice(0, -1), { total: pending.length, next_cursor: 'c1' })
      : interactionsPage(pending.slice(-1), { total: pending.length }),
  );
  server.pending.push(
    pendingItem('a', { question: 'On page one?' }),
    pendingItem('b', { question: 'On page two?' }),
  );
  renderWithProviders(<InteractionsPage search={{}} />, { client: server.client });
  await settle();
  await nth(server.connections, 0).open();
  await server.newestRead().answer();
  await flush(() => {
    screen.getByRole('button', { name: 'Load more' }).click();
  });
  await server.newestRead().answer();
  expect(screen.getByText('On page two?')).toBeInTheDocument();

  await flush(refocusWindow);
  const inFlight = server.newestRead();
  server.pending.unshift(pendingItem('c', { question: QUESTION }));
  await flush(() => {
    nth(server.connections, 0).channel.close();
  });
  const beforeReconnect = server.reads.length;
  await nth(server.connections, 1).open();
  expect(inFlight.signal?.aborted).toBe(true);
  expect(screen.getByText('On page one?')).toBeInTheDocument();
  expect(screen.getByText('On page two?')).toBeInTheDocument();

  await server.newestRead().answer();
  expect(screen.getByText('On page two?')).toBeInTheDocument();
  await server.newestRead().answer();
  expect(server.reads.slice(beforeReconnect).map((read) => read.cursor)).toEqual([undefined, 'c1']);
  for (const question of [QUESTION, 'On page one?', 'On page two?']) {
    expect(screen.getByText(question)).toBeInTheDocument();
  }
});

it("the badge's count waits on the page's read where that read replaced its own", async () => {
  // One more pending than the one card shown, so a removal moves the count on its own.
  const server = heldServer((pending) =>
    interactionsPage(pending, { total: pending.length + 1, next_cursor: 'c1' }),
  );
  server.pending.push(pendingItem('a', { question: 'Removed on the tail?' }));
  renderWithProviders(
    <>
      <InteractionsBadge />
      <InteractionsPage search={{}} />
    </>,
    { client: server.client },
  );
  await settle();
  await nth(server.connections, 0).open();
  await nth(server.connections, 1).open();
  for (const read of [...server.reads]) await read.answer();
  expect(screen.getByTestId('interactions-badge')).toHaveTextContent('2');
  for (const { channel } of server.connections.slice(0, 2)) {
    await emitFrame(channel, 'interaction.removed', idJson('a'));
  }
  expect(screen.getByTestId('interactions-badge')).toHaveTextContent('1');

  // Both reconnect; the page's read replaces the badge's and fails, so neither landed.
  const beforeReconnect = server.reads.length;
  await flush(() => {
    nth(server.connections, 0).channel.close();
    nth(server.connections, 1).channel.close();
  });
  await nth(server.connections, 2).open();
  await nth(server.connections, 3).open();
  expect(server.reads).toHaveLength(beforeReconnect + 2);
  await nth(server.reads, beforeReconnect + 1).fail();

  const badge = screen.getByTestId('interactions-badge');
  expect(badge).toHaveAttribute('data-degraded', 'true');
  expect(badge).toHaveTextContent('1');
  // The page keeps its cards and says the failed read on its one line.
  expect(await screen.findByText(/^Could not refresh interactions: /)).toBeInTheDocument();
});

it('counts a question that came while a page was left to load once the list is read again', async () => {
  const server = heldServer((pending) =>
    interactionsPage(pending.slice(0, 1), { total: pending.length, next_cursor: 'c1' }),
  );
  server.pending.push(pendingItem('a', { question: 'On page one?' }), pendingItem('b'));
  renderWithProviders(
    <>
      <InteractionsBadge />
      <InteractionsPage search={{}} />
    </>,
    { client: server.client },
  );
  await settle();
  for (const connection of [...server.connections]) await connection.open();
  for (const read of [...server.reads]) await read.answer();
  const badge = screen.getByTestId('interactions-badge');
  expect(badge).toHaveTextContent('2');

  const before = server.reads.length;
  server.pending.push(pendingItem('c', { question: QUESTION }));
  for (const { channel } of server.connections) {
    await emitFrame(channel, 'interaction.add', JSON.stringify(pendingItem('c')));
  }
  // The badge and the page each read the list again for the event, each on its own timer.
  await waitFor(
    () => {
      expect(server.reads).toHaveLength(before + 2);
    },
    { timeout: 5000 },
  );
  expect(nth(server.reads, before).signal?.aborted).toBe(true);
  // A next page asked for now would replace the read the count waits on.
  expect(screen.getByRole('button', { name: 'Load more' })).toBeDisabled();
  await server.newestRead().answer();
  expect(badge).toHaveTextContent('3');
  expect(screen.getByRole('button', { name: 'Load more' })).toBeEnabled();
});

it('loads a next page asked for before the list is read again for an event', async () => {
  const pages = ['On page one?', 'On page two?', 'On page three?'];
  const server = heldServer((pending, cursor) => {
    const index = cursor === undefined ? 0 : Number(cursor);
    const next = index + 1 < pages.length ? { next_cursor: String(index + 1) } : {};
    return interactionsPage(pending.slice(index, index + 1), { total: pending.length, ...next });
  });
  server.pending.push(...pages.map((question, i) => pendingItem(`p${String(i)}`, { question })));
  renderWithProviders(
    <>
      <InteractionsBadge />
      <InteractionsPage search={{}} />
    </>,
    { client: server.client },
  );
  await settle();
  for (const connection of [...server.connections]) await connection.open();
  for (const read of [...server.reads]) await read.answer();

  await flush(() => {
    screen.getByRole('button', { name: 'Load more' }).click();
  });
  const nextPage = server.newestRead();
  expect(nextPage.cursor).toBe('1');
  for (const { channel } of server.connections) {
    await emitFrame(channel, 'interaction.add', JSON.stringify(pendingItem('late')));
  }
  // The event's own read is due half a second after it.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 700));
  });
  expect(nextPage.signal?.aborted).toBe(false);
  await nextPage.answer();
  expect(screen.getByText('On page two?')).toBeInTheDocument();

  // Then the list is read again, both pages of it.
  await waitFor(() => {
    expect(server.newestRead()).not.toBe(nextPage);
  });
  await server.newestRead().answer();
  await server.newestRead().answer();
  expect(server.reads.slice(-2).map((read) => read.cursor)).toEqual([undefined, '1']);
  expect(screen.getByText('On page two?')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Load more' })).toBeEnabled();
});

it('loads a next page asked for before a question is withdrawn', async () => {
  const user = userEvent.setup();
  const server = heldServer((pending, cursor) =>
    cursor === undefined
      ? interactionsPage(pending.slice(0, 1), { total: pending.length, next_cursor: 'c1' })
      : interactionsPage(pending.slice(1), { total: pending.length }),
  );
  server.pending.push(
    pendingItem('a', { question: 'On page one?' }),
    pendingItem('b', { question: 'On page two?' }),
  );
  renderWithProviders(<InteractionsPage search={{}} />, {
    client: server.client,
    projection: fullProjection(),
  });
  await settle();
  await nth(server.connections, 0).open();
  await server.newestRead().answer();

  await user.click(screen.getByRole('button', { name: 'Load more' }));
  const nextPage = server.newestRead();
  await user.click(await screen.findByRole('button', { name: 'Cancel question' }));
  await user.click(await screen.findByRole('button', { name: 'Withdraw question' }));
  await settle();
  expect(nextPage.signal?.aborted).toBe(false);
  await nextPage.answer();
  expect(screen.getByText('On page two?')).toBeInTheDocument();
});
