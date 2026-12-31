/**
 * The page as the shell mounts it: the three URL-driven drill levels, the moves
 * between them, the URL self-repair, and the WCAG 2.4.3 focus choreography that
 * makes those moves keyboard-usable.
 */
import { ApiConflictError, ApiError } from '@tai42/api-client';
import { useAppNavigate } from '@tai42/studio-sdk';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog, goBack, refocusWindow, standOn } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ConversationsPage } from './ConversationsPage';
import type { ConversationsSearch } from './search';
import {
  fullProjection,
  installViewportBand,
  makeConfig,
  makeMessage,
  makeRoute,
  makeThread,
  page,
  pageNumberAfter,
  renderWithLiveUrl,
  renderWithProviders,
  transcriptPage,
} from './test-utils';
import { THREADS_MAX_PAGES } from './ThreadList';

/** A client serving one route, one thread on it, and that thread's transcript. */
function fullClient() {
  return {
    listConversationRoutes: vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 }),
    listConversationThreads: vi.fn().mockResolvedValue(page([makeThread()])),
    readConversationTranscript: vi.fn().mockResolvedValue(transcriptPage([makeMessage()])),
    // Read on every thread selection by the mode control the detail pane grafts on.
    getConversationThreadMode: vi.fn().mockResolvedValue({
      mode: 'agent',
      source: 'route',
      thread_id: 'svc-chat/+15551234567',
    }),
  };
}

let restoreViewport: (() => void) | undefined;

afterEach(() => {
  restoreViewport?.();
  restoreViewport = undefined;
});

describe('drill levels', () => {
  it("says a failed re-read on the page's one line, under its header", async () => {
    renderWithProviders(<ConversationsPage search={{}} />, {
      client: {
        ...fullClient(),
        listConversationRoutes: vi
          .fn()
          .mockResolvedValueOnce({ items: [makeRoute()], total: 1 })
          .mockRejectedValue(new ApiError('routes down', 502)),
      },
    });
    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
    refocusWindow();
    const line = await screen.findByText('Could not refresh conversations: routes down');
    const heading = screen.getByRole('heading', { level: 1, name: 'Conversations' });
    expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/^Could not refresh/)).toHaveLength(1);
    expect(screen.getByTestId('conversation-routes-table')).toBeInTheDocument();
  });

  it('level 1: a bare page is the route picker', async () => {
    renderWithProviders(<ConversationsPage search={{}} />, { client: fullClient() });

    expect(screen.getByRole('heading', { level: 1, name: 'Conversations' })).toBeInTheDocument();
    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open route chat' })).toBeInTheDocument();
  });

  it('?config= opens the configs tab on that config', async () => {
    renderWithProviders(<ConversationsPage search={{ config: 'agent:assistant' }} />, {
      client: {
        ...fullClient(),
        listConversationConfigs: vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 }),
      },
    });

    const cell = await screen.findByText('agent: assistant');
    expect(cell.closest('tr')).toHaveAttribute('aria-current', 'true');
    expect(screen.queryByTestId('conversation-routes-table')).toBeNull();
  });

  it('level 2: ?route= is the route thread list with no transcript selected', async () => {
    renderWithProviders(<ConversationsPage search={{ route: 'chat' }} />, {
      client: fullClient(),
    });

    expect(await screen.findByTestId('conversation-threads-table')).toBeInTheDocument();
    expect(screen.getByText('No thread selected')).toBeInTheDocument();
    expect(screen.queryByTestId('conversation-transcript')).toBeNull();
  });

  it('level 3: ?route=&thread= opens the transcript beside the list', async () => {
    const client = fullClient();
    renderWithProviders(
      <ConversationsPage search={{ route: 'chat', thread: 'svc-chat/+15551234567' }} />,
      { client, projection: fullProjection() },
    );

    expect(await screen.findByTestId('conversation-transcript')).toBeInTheDocument();
    expect(client.readConversationTranscript).toHaveBeenCalledWith(
      {
        routeName: 'chat',
        threadId: 'svc-chat/+15551234567',
        pageSize: 100,
        order: 'desc',
      },
      expect.anything(),
    );
    expect(screen.getByTestId('conversation-threads-table')).toBeInTheDocument();
    // The drill-in's one read of the route list reaches the visitor's message.
    expect(await screen.findByRole('button', { name: 'React to message m1' })).toBeInTheDocument();
    expect(client.listConversationRoutes).toHaveBeenCalledOnce();
  });
});

describe('drill navigation', () => {
  it('walks routes to threads to transcript and back out again', async () => {
    const user = userEvent.setup();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: fullClient(),
      initialSearch: {},
    });

    await user.click(await screen.findByRole('link', { name: 'Open route chat' }));
    expect(await screen.findByTestId('conversation-threads-table')).toBeInTheDocument();

    await user.click(
      await screen.findByRole('link', { name: 'Open thread svc-chat/+15551234567' }),
    );
    expect(await screen.findByTestId('conversation-transcript')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Back to all routes' }));
    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
  });

  it('moves focus to the pane it opened, and back to the row it came from', async () => {
    const user = userEvent.setup();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: fullClient(),
      initialSearch: {},
    });

    const routeRow = await screen.findByRole('link', { name: 'Open route chat' });
    await user.click(routeRow);
    // Into the threads pane: its heading takes focus, not `<body>`.
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'chat' })).toHaveFocus();
    });

    const threadRow = await screen.findByRole('link', {
      name: 'Open thread svc-chat/+15551234567',
    });
    await user.click(threadRow);
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: '+15551234567' })).toHaveFocus();
    });

    await user.click(screen.getByRole('link', { name: 'Back to all routes' }));
    // Out again: focus returns to the route row that opened the pane.
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Open route chat' })).toHaveFocus();
    });
  });

  it('returns focus to the thread row when the transcript is closed', async () => {
    restoreViewport = installViewportBand('compact');
    const user = userEvent.setup();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: fullClient(),
      initialSearch: { route: 'chat' },
    });

    await user.click(
      await screen.findByRole('link', { name: 'Open thread svc-chat/+15551234567' }),
    );
    // Single pane: the detail pane grows its own Back link.
    await user.click(await screen.findByRole('link', { name: 'Back to the thread list' }));

    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Open thread svc-chat/+15551234567' })).toHaveFocus();
    });
  });

  it('falls back to the list itself when the origin row is no longer listed', async () => {
    const user = userEvent.setup();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: {
        // The route was deleted while its threads were open, so Back lands on a
        // picker with no row to return focus to.
        listConversationRoutes: vi.fn().mockResolvedValue({ items: [], total: 0 }),
        listConversationThreads: vi.fn().mockResolvedValue(page([makeThread()])),
      },
      initialSearch: { route: 'chat' },
    });

    await user.click(await screen.findByRole('link', { name: 'Back to all routes' }));
    expect(await screen.findByText('No conversation routes')).toBeInTheDocument();
    // Never `<body>`: 2.4.3 wants a deliberate place, and the list is one.
    await waitFor(() => {
      expect(screen.getByTestId('conversation-routes-list')).toHaveFocus();
    });
  });

  it('falls back to the list while it is still a loading skeleton', async () => {
    const user = userEvent.setup();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: {
        // The picker's query was collected during a long read, so Back re-mounts
        // it into its skeleton — there is no row yet, not even a missing one.
        listConversationRoutes: vi.fn().mockReturnValue(new Promise(() => undefined)),
        listConversationThreads: vi.fn().mockResolvedValue(page([makeThread()])),
      },
      initialSearch: { route: 'chat' },
    });

    await user.click(await screen.findByRole('link', { name: 'Back to all routes' }));

    await waitFor(() => {
      expect(screen.getByTestId('conversation-routes-list')).toHaveFocus();
    });
  });

  it('leaves focus alone on a deep link', async () => {
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: fullClient(),
      initialSearch: { route: 'chat', thread: 'svc-chat/+15551234567' },
    });

    expect(await screen.findByTestId('conversation-transcript')).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it('shows no Back link inside the detail pane while both panes are on screen', async () => {
    renderWithProviders(
      <ConversationsPage search={{ route: 'chat', thread: 'svc-chat/+15551234567' }} />,
      { client: fullClient() },
    );

    expect(await screen.findByTestId('conversation-transcript')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Back to the thread list' })).toBeNull();
  });
});

describe("a route's message search", () => {
  const searchClient = () => ({
    ...fullClient(),
    searchConversationMessages: vi.fn().mockResolvedValue(page([makeMessage()])),
  });
  const splitPane = (inside: HTMLElement) =>
    inside.closest('.tai-split')?.getAttribute('data-pane');

  it('is the pane on screen where one pane shows, with the way back to the list', async () => {
    restoreViewport = installViewportBand('compact');
    const user = userEvent.setup();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: searchClient(),
      initialSearch: { route: 'chat', q: 'request' },
    });
    expect(splitPane(await screen.findByTestId('conversation-message-search'))).toBe('detail');

    await user.click(screen.getByRole('link', { name: 'Back to the thread list' }));
    expect(splitPane(await screen.findByTestId('conversation-threads-table'))).toBe('list');
    expect(screen.queryByTestId('conversation-message-search')).toBeNull();
  });

  it('stands beside the list with no Back link where both panes show', async () => {
    renderWithProviders(<ConversationsPage search={{ route: 'chat', q: 'request' }} />, {
      client: searchClient(),
    });
    expect(splitPane(await screen.findByTestId('conversation-message-search'))).toBe('detail');
    expect(screen.queryByRole('link', { name: 'Back to the thread list' })).toBeNull();
  });
});

// A route can change under an open pane without the picker: a deep link into a
// second route, or Back and Forward between two of them. The threads pane the
// shell keeps on screen is then showing a DIFFERENT list, and nothing the last
// route left behind may be spoken over it.
describe('a route change under the open pane', () => {
  /** One thread per page, per route, so any route can be paged arbitrarily deep. */
  function pagedThreads() {
    return vi.fn((route: string, cursor: string | undefined) => {
      const number = pageNumberAfter(cursor);
      return Promise.resolve(
        page(
          [
            makeThread({
              thread_id: `${route}-t${String(number)}`,
              client_address: `+${String(number)}`,
            }),
          ],
          String(number),
        ),
      );
    });
  }

  it('does not announce the previous route as being back at its newest threads', async () => {
    const user = userEvent.setup();
    const listConversationThreads = pagedThreads();
    const { rerender } = renderWithProviders(<ConversationsPage search={{ route: 'chat' }} />, {
      client: { listConversationThreads },
    });

    // Past the refresh cap: this route's list is paused.
    for (let loaded = 1; loaded <= THREADS_MAX_PAGES; loaded++) {
      await user.click(await screen.findByRole('button', { name: 'Load more threads' }));
      await waitFor(() => {
        expect(listConversationThreads).toHaveBeenCalledTimes(loaded + 1);
      });
    }
    expect(await screen.findByTestId('conversation-threads-paused')).toBeInTheDocument();

    rerender(<ConversationsPage search={{ route: 'account' }} />);

    // The new route's list was never paused, so it is not resuming from anything.
    await waitFor(() => {
      expect(screen.queryByTestId('conversation-threads-paused')).toBeNull();
    });
    expect(screen.getByTestId('conversation-thread-list-announcer')).toBeEmptyDOMElement();
  });

  it('does not announce a page the previous route was still loading', async () => {
    const user = userEvent.setup();
    const listConversationThreads = vi
      .fn()
      .mockResolvedValueOnce(page([makeThread()], 'c1'))
      // The second page of `chat` never lands: the route changes under it.
      .mockReturnValueOnce(new Promise(() => undefined))
      .mockResolvedValue(page([makeThread({ thread_id: 'b1', client_address: '+15550001' })]));
    const { rerender } = renderWithProviders(<ConversationsPage search={{ route: 'chat' }} />, {
      client: { listConversationThreads },
    });

    await user.click(await screen.findByRole('button', { name: 'Load more threads' }));
    expect(screen.getByRole('button', { name: 'Loading…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    rerender(<ConversationsPage search={{ route: 'account' }} />);

    expect(await screen.findByText('+15550001')).toBeInTheDocument();
    expect(screen.getByTestId('conversation-thread-list-announcer')).toBeEmptyDOMElement();
  });
});

describe('URL self-repair', () => {
  it('drops a thread that names no route and re-navigates once', async () => {
    const client = fullClient();
    const { navigate } = renderWithProviders(<ConversationsPage search={{ thread: 't1' }} />, {
      client,
    });

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith(
        'conversations',
        { route: undefined, thread: undefined },
        { replace: true },
      );
    });
    expect(navigate).toHaveBeenCalledTimes(1);
    // The illegal state is never rendered: the page falls back to the picker.
    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
    expect(client.listConversationThreads).not.toHaveBeenCalled();
  });

  it('reads a blank ?route= as no route at all, without a raw error on screen', async () => {
    const client = fullClient();
    const { navigate } = renderWithProviders(
      <ConversationsPage search={{ route: '', thread: '' }} />,
      { client },
    );

    // The picker, not an ErrorState carrying a developer string about URL path
    // segments — a blank value names nothing, which is the same as naming none.
    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(client.listConversationThreads).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith(
        'conversations',
        { route: undefined, thread: undefined },
        { replace: true },
      );
    });
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('keeps a real route when only the thread is blank', async () => {
    const client = fullClient();
    const { navigate } = renderWithProviders(
      <ConversationsPage search={{ route: 'chat', thread: '   ' }} />,
      { client },
    );

    expect(await screen.findByTestId('conversation-threads-table')).toBeInTheDocument();
    expect(screen.getByText('No thread selected')).toBeInTheDocument();
    expect(client.readConversationTranscript).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith(
        'conversations',
        { route: 'chat', thread: undefined },
        { replace: true },
      );
    });
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('leaves a legal search alone', async () => {
    const { navigate } = renderWithProviders(<ConversationsPage search={{ route: 'chat' }} />, {
      client: fullClient(),
    });

    expect(await screen.findByTestId('conversation-threads-table')).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  // The router does not commit the repair in the same tick, so the page keeps
  // re-rendering on the illegal search — and `sanitizeSearch` builds a fresh
  // object for each of those renders. An effect keyed on that object's IDENTITY
  // therefore fires per render, which is what multiplied the entries below.
  it('repairs once while the illegal search is still the one being rendered', async () => {
    const { navigate, rerender } = renderWithProviders(
      <ConversationsPage search={{ thread: 't1' }} />,
      { client: fullClient() },
    );

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledTimes(1);
    });
    rerender(<ConversationsPage search={{ thread: 't1' }} />);
    rerender(<ConversationsPage search={{ thread: 't1' }} />);

    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  // A repair is not a move the reader made. Pushing it would leave the illegal URL
  // one Back away, where the page repairs and pushes again: a page Back cannot
  // leave. Replacing the entry keeps the history at the depth they arrived at.
  it('repairs without deepening history, so Back still leaves the page', async () => {
    const { history } = renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: fullClient(),
      initialSearch: { thread: 't1' },
    });

    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
    await waitFor(() => {
      expect(history.at(-1)).toEqual({ route: undefined, thread: undefined });
    });
    expect(history).toHaveLength(1);
  });

  // A drill IS a move the reader made, and Back must undo it.
  it('still pushes the moves the reader makes', async () => {
    const user = userEvent.setup();
    const { history } = renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: fullClient(),
      initialSearch: {},
    });

    await user.click(await screen.findByRole('link', { name: 'Open route chat' }));
    expect(await screen.findByTestId('conversation-threads-table')).toBeInTheDocument();
    expect(history).toHaveLength(2);
  });
});

describe('the OFF deployment', () => {
  it('renders the disabled-feature note, not an error, on a 501', async () => {
    const client = {
      listConversationRoutes: vi
        .fn()
        .mockRejectedValue(
          new ApiError('conversation routes require the redis conversations backend', 501),
        ),
    };
    renderWithProviders(<ConversationsPage search={{}} />, { client });

    expect(await screen.findByTestId('feature-disabled')).toBeInTheDocument();
    expect(
      screen.getByText('conversation routes require the redis conversations backend'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the landing tabs', () => {
  /** A landing client serving the route picker plus the two surfaces no one route scopes. */
  function landingClient() {
    return {
      listConversationRoutes: vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 }),
      listConversationConfigs: vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 }),
      listFailedConversationMessages: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    };
  }

  it('opens on the route picker, with the other doors unread until their tab', async () => {
    const client = landingClient();
    renderWithProviders(<ConversationsPage search={{}} />, { client });

    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
    // Only the open tab reads its door — the config and failed listings stay unread.
    expect(client.listConversationConfigs).not.toHaveBeenCalled();
    expect(client.listFailedConversationMessages).not.toHaveBeenCalled();
  });

  it('mounts the per-target config surface when its tab is chosen', async () => {
    const user = userEvent.setup();
    const client = landingClient();
    renderWithProviders(<ConversationsPage search={{}} />, { client });

    await user.click(await screen.findByRole('tab', { name: 'Per-target configs' }));
    expect(await screen.findByTestId('conversation-configs-table')).toBeInTheDocument();
    await waitFor(() => {
      expect(client.listConversationConfigs).toHaveBeenCalled();
    });
  });

  it('mounts the failed-delivery view when its tab is chosen', async () => {
    const user = userEvent.setup();
    const client = landingClient();
    renderWithProviders(<ConversationsPage search={{}} />, { client });

    await user.click(await screen.findByRole('tab', { name: 'Failed deliveries' }));
    expect(await screen.findByText('No failed deliveries')).toBeInTheDocument();
    await waitFor(() => {
      expect(client.listFailedConversationMessages).toHaveBeenCalled();
    });
  });
});

const THREAD_A = 'bridge:@person:p-123';
const THREAD_B = 'svc-chat/+15550000002';

/** Route `chat` with a person thread A (its transcript names `p-123`) and an ordinary thread B. */
function twoThreadClient(acts: Record<string, unknown>) {
  return {
    ...fullClient(),
    listConversationThreads: vi
      .fn()
      .mockResolvedValue(
        page([
          makeThread({ thread_id: THREAD_A, client_address: 'p-123' }),
          makeThread({ thread_id: THREAD_B, client_address: '+15550000002' }),
        ]),
      ),
    readConversationTranscript: vi.fn(({ threadId }: { threadId: string }) =>
      Promise.resolve(
        transcriptPage([makeMessage()], { personId: threadId === THREAD_A ? 'p-123' : null }),
      ),
    ),
    ...acts,
  };
}

/** Open the act's confirm on thread A, confirm it, then Cancel while it is still in flight. */
async function startThenCancel(
  user: ReturnType<typeof userEvent.setup>,
  button: string,
  confirm: string,
): Promise<void> {
  await user.click(await screen.findByRole('button', { name: button }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: confirm }));
  await cancelDialog(dialog);
}

/** The actions card of the thread on screen, found by its delete button. */
function actionsOf(thread: string): HTMLElement {
  const card = screen.getByRole('button', { name: `Delete thread ${thread}` }).closest('.tai-card');
  if (!(card instanceof HTMLElement)) throw new Error(`no actions card for ${thread}`);
  return card;
}

describe('thread acts that end after the person left the thread', () => {
  it("a cancelled erase that the server then rejects after the person opened another thread shows the failure on the page's line", async () => {
    const user = userEvent.setup();
    const erase = deferred<unknown>();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: twoThreadClient({ deleteConversationPerson: () => erase.promise }),
      initialSearch: { route: 'chat', thread: THREAD_A },
      projection: fullProjection(),
    });
    await startThenCancel(user, 'Erase person p-123', 'Erase person');
    await user.click(await screen.findByRole('link', { name: `Open thread ${THREAD_B}` }));
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD_B}` }),
    ).toBeInTheDocument();

    erase.reject(new ApiError('person has a turn in flight', 409));
    const line = await screen.findByText(
      'Could not erase person p-123: person has a turn in flight',
    );
    expect(actionsOf(THREAD_B)).not.toContainElement(line);
    expect(screen.getByTestId('conversation-transcript')).toBeInTheDocument();
  });

  it('a cancelled delete that the server then completes after the person opened another thread leaves them there', async () => {
    const user = userEvent.setup();
    const remove = deferred<unknown>();
    const client = twoThreadClient({ deleteConversationThread: () => remove.promise });
    const { history } = renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client,
      initialSearch: { route: 'chat', thread: THREAD_A },
      projection: fullProjection(),
    });
    await startThenCancel(user, `Delete thread ${THREAD_A}`, 'Delete thread');
    await user.click(await screen.findByRole('link', { name: `Open thread ${THREAD_B}` }));
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD_B}` }),
    ).toBeInTheDocument();
    const listReads = client.listConversationThreads.mock.calls.length;

    remove.resolve({ deleted: true });
    await waitFor(() => {
      expect(client.listConversationThreads.mock.calls.length).toBeGreaterThan(listReads);
    });
    expect(history.at(-1)).toEqual(expect.objectContaining({ route: 'chat', thread: THREAD_B }));
    expect(screen.getByRole('button', { name: `Delete thread ${THREAD_B}` })).toBeInTheDocument();
  });

  it("a cancelled delete that the server then rejects after the person went back to all routes shows the failure on the page's line", async () => {
    const user = userEvent.setup();
    const remove = deferred<unknown>();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: twoThreadClient({ deleteConversationThread: () => remove.promise }),
      initialSearch: { route: 'chat', thread: THREAD_A },
      projection: fullProjection(),
    });
    await startThenCancel(user, `Delete thread ${THREAD_A}`, 'Delete thread');
    await user.click(screen.getByRole('link', { name: 'Back to all routes' }));
    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();

    remove.reject(new ApiError('the thread store is unavailable', 503));
    expect(
      await screen.findByText(
        `Could not delete thread ${THREAD_A}: the thread store is unavailable`,
      ),
    ).toBeInTheDocument();
  });

  it('a failure shown under the actions is gone once the person opens another thread, and not back when they return', async () => {
    const user = userEvent.setup();
    const erase = deferred<unknown>();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: twoThreadClient({ deleteConversationPerson: () => erase.promise }),
      initialSearch: { route: 'chat', thread: THREAD_A },
      projection: fullProjection(),
    });
    await startThenCancel(user, 'Erase person p-123', 'Erase person');
    erase.reject(new ApiError('person has a turn in flight', 409));
    const under = await within(actionsOf(THREAD_A)).findByRole('alert');
    expect(under).toHaveTextContent('person has a turn in flight');
    expect(under).not.toHaveTextContent('Could not erase person');

    await user.click(screen.getByRole('link', { name: `Open thread ${THREAD_B}` }));
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD_B}` }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/person has a turn in flight/)).toBeNull();

    await user.click(screen.getByRole('link', { name: `Open thread ${THREAD_A}` }));
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD_A}` }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/person has a turn in flight/)).toBeNull();
  });
});

const THREAD_C = 'svc-chat/+15550000003';

/** Route `chat` with threads A, B and C, each with a transcript, a mode, and `acts` stubbed. */
function threeThreadClient(acts: Record<string, unknown> = {}) {
  return {
    ...fullClient(),
    listConversationThreads: vi
      .fn()
      .mockResolvedValue(
        page([
          makeThread({ thread_id: THREAD_A, client_address: 'p-123' }),
          makeThread({ thread_id: THREAD_B, client_address: '+15550000002' }),
          makeThread({ thread_id: THREAD_C, client_address: '+15550000003' }),
        ]),
      ),
    ...acts,
  };
}

/** Type a reply on the thread on screen and send it. */
async function send(user: ReturnType<typeof userEvent.setup>, text: string): Promise<void> {
  await user.type(await screen.findByRole('textbox', { name: 'Message' }), text);
  await user.click(screen.getByRole('button', { name: 'Send' }));
}

describe('a thread write that ends after the person left the thread', () => {
  it("a send refused after the person opened another thread shows on the page's line, and leaves with that thread", async () => {
    const user = userEvent.setup();
    const sent = deferred<unknown>();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: threeThreadClient({ sendConversationThreadMessage: () => sent.promise }),
      initialSearch: { route: 'chat', thread: THREAD_A },
      projection: fullProjection(),
    });
    await send(user, 'On it.');
    await user.click(await screen.findByRole('link', { name: `Open thread ${THREAD_B}` }));
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD_B}` }),
    ).toBeInTheDocument();

    sent.reject(new ApiError('send denied', 403));
    const line = await screen.findByText(
      `Could not send a message to thread ${THREAD_A}: send denied`,
    );
    const compose = screen.getByRole('form', { name: 'Send a message' });
    expect(compose).not.toContainElement(line);

    await user.click(screen.getByRole('link', { name: `Open thread ${THREAD_C}` }));
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD_C}` }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/send denied/)).toBeNull();
  });

  it("a mode flip refused after the person opened another thread shows on the page's line", async () => {
    const user = userEvent.setup();
    const flipped = deferred<unknown>();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: threeThreadClient({ setConversationThreadMode: () => flipped.promise }),
      initialSearch: { route: 'chat', thread: THREAD_A },
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('checkbox', { name: 'Agent replies automatically' }));
    await user.click(screen.getByRole('link', { name: `Open thread ${THREAD_B}` }));
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD_B}` }),
    ).toBeInTheDocument();

    flipped.reject(new ApiError('mode locked', 409));
    expect(
      await screen.findByText(`Could not set thread ${THREAD_A} to manual replies: mode locked`),
    ).toBeInTheDocument();
  });

  it('a send refused while the person stays shows under the compose box, and is gone once they open another thread, not back on return', async () => {
    const user = userEvent.setup();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: threeThreadClient({
        sendConversationThreadMessage: () => Promise.reject(new ApiError('send denied', 403)),
      }),
      initialSearch: { route: 'chat', thread: THREAD_A },
      projection: fullProjection(),
    });
    await send(user, 'On it.');
    const compose = screen.getByRole('form', { name: 'Send a message' });
    const under = await within(compose).findByRole('alert');
    expect(under).toHaveTextContent('send denied');
    expect(under).not.toHaveTextContent('Could not');

    await user.click(screen.getByRole('link', { name: `Open thread ${THREAD_B}` }));
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD_B}` }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/send denied/)).toBeNull();
    await user.click(screen.getByRole('link', { name: `Open thread ${THREAD_A}` }));
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD_A}` }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/send denied/)).toBeNull();
  });

  it("a send's start ends the page's line", async () => {
    const user = userEvent.setup();
    const flipped = deferred<unknown>();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: threeThreadClient({
        setConversationThreadMode: () => flipped.promise,
        sendConversationThreadMessage: () => new Promise(() => undefined),
      }),
      initialSearch: { route: 'chat', thread: THREAD_A },
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('checkbox', { name: 'Agent replies automatically' }));
    await user.click(screen.getByRole('link', { name: `Open thread ${THREAD_B}` }));
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD_B}` }),
    ).toBeInTheDocument();
    flipped.reject(new ApiError('mode locked', 409));
    expect(await screen.findByText(/mode locked/)).toBeInTheDocument();

    await send(user, 'On it.');
    expect(screen.queryByText(/mode locked/)).toBeNull();
  });
});

/**
 * The page, and `goTo` moving it as the browser's Back does: without a press on the page, which
 * an open confirm covers.
 */
function movablePage() {
  let navigate: ReturnType<typeof useAppNavigate> | undefined;
  function Movable({ search }: { readonly search: ConversationsSearch }) {
    navigate = useAppNavigate();
    return <ConversationsPage search={search} />;
  }
  return {
    render: (search: ConversationsSearch) => <Movable search={search} />,
    goTo: (search: ConversationsSearch) => {
      act(() => {
        navigate?.('conversations', search);
      });
    },
  };
}

/** Select every listed thread and start their reset, which holds its confirm open. */
async function startResetOfAll(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
  await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Reset 3 threads' }));
}

describe('a bulk reset that ends after the person left the route', () => {
  it("a run whose one refusal lands on the landing shows on the page's line; the threads reset leave the list", async () => {
    const user = userEvent.setup();
    const second = deferred<unknown>();
    const deleteConversationThread = vi.fn((_route: string, threadId: string) =>
      threadId === THREAD_B ? second.promise : Promise.resolve({ deleted: true }),
    );
    const client = threeThreadClient({ deleteConversationThread });
    const moved = movablePage();
    renderWithLiveUrl(moved.render, {
      client,
      initialSearch: { route: 'chat' },
      projection: fullProjection(),
    });
    await startResetOfAll(user);
    moved.goTo({});
    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
    const listReads = client.listConversationThreads.mock.calls.length;

    second.reject(new ApiError('thread busy', 409));
    expect(
      await screen.findByText(`Could not reset thread ${THREAD_B}: thread busy`),
    ).toBeInTheDocument();
    client.listConversationThreads.mockResolvedValue(
      page([makeThread({ thread_id: THREAD_B, client_address: '+15550000002' })]),
    );
    await user.click(screen.getByRole('link', { name: 'Open route chat' }));
    expect(
      await screen.findByRole('link', { name: `Open thread ${THREAD_B}` }),
    ).toBeInTheDocument();
    expect(client.listConversationThreads.mock.calls.length).toBeGreaterThan(listReads);
    expect(screen.queryByRole('link', { name: `Open thread ${THREAD_A}` })).toBeNull();
  });

  it("a run with two refusals that lands on the landing names both on the page's line", async () => {
    const user = userEvent.setup();
    const last = deferred<unknown>();
    const moved = movablePage();
    renderWithLiveUrl(moved.render, {
      client: threeThreadClient({
        deleteConversationThread: vi.fn((_route: string, threadId: string) => {
          if (threadId === THREAD_A) return Promise.resolve({ deleted: true });
          if (threadId === THREAD_B) return Promise.reject(new ApiError('thread busy', 409));
          return last.promise;
        }),
      }),
      initialSearch: { route: 'chat' },
      projection: fullProjection(),
    });
    await startResetOfAll(user);
    moved.goTo({});
    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();

    last.reject(new ApiError('store down', 503));
    expect(
      await screen.findByText(
        `Could not reset 2 threads: Thread ${THREAD_B}: thread busy; Thread ${THREAD_C}: store down`,
      ),
    ).toBeInTheDocument();
  });

  it("a retry refused after the person left the route shows on the page's line", async () => {
    const user = userEvent.setup();
    const retried = deferred<unknown>();
    let tries = 0;
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: threeThreadClient({
        deleteConversationThread: vi.fn((_route: string, threadId: string) => {
          if (threadId !== THREAD_B) return Promise.resolve({ deleted: true });
          tries += 1;
          return tries === 1 ? Promise.reject(new ApiError('thread busy', 409)) : retried.promise;
        }),
      }),
      initialSearch: { route: 'chat' },
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 3 threads' }));
    const result = await screen.findByTestId('conversation-bulk-reset-result');
    await user.click(within(result).getByRole('button', { name: 'Retry' }));
    await user.click(screen.getByRole('link', { name: 'Back to all routes' }));
    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();

    retried.reject(new ApiError('still busy', 409));
    expect(
      await screen.findByText(`Could not reset thread ${THREAD_B}: still busy`),
    ).toBeInTheDocument();
  });

  it.each([
    ['went back to all routes', false],
    ['came back to the route', true],
  ] as const)(
    "a forced close refused after the person %s shows on the page's line",
    async (_name, returned) => {
      const user = userEvent.setup();
      const forced = deferred<unknown>();
      renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
        client: threeThreadClient({
          deleteConversationThread: vi.fn(
            (_route: string, threadId: string, options?: { readonly force?: boolean }) => {
              if (threadId !== THREAD_B) return Promise.resolve({ deleted: true });
              if (options?.force === true) return forced.promise;
              return Promise.reject(
                new ApiConflictError(
                  'a turn is running',
                  { error: 'a turn is running', code: 'close_refused' },
                  'close_refused',
                ),
              );
            },
          ),
        }),
        initialSearch: { route: 'chat' },
        projection: fullProjection(),
      });
      await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
      await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
      await user.click(screen.getByRole('button', { name: 'Reset 3 threads' }));
      const result = await screen.findByTestId('conversation-bulk-reset-result');
      await user.click(
        await within(result).findByRole('button', { name: `Close thread ${THREAD_B} with force` }),
      );
      const confirm = await screen.findByRole('dialog', { name: 'Delete thread' });
      await user.click(within(confirm).getByRole('button', { name: 'Close with force' }));
      await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
      await user.click(screen.getByRole('link', { name: 'Back to all routes' }));
      expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
      if (returned) {
        await user.click(screen.getByRole('link', { name: 'Open route chat' }));
        expect(await screen.findByTestId('conversation-threads-table')).toBeInTheDocument();
      }

      forced.reject(new ApiError('store down', 503));
      expect(
        await screen.findByText(`Could not close thread ${THREAD_B} with force: store down`),
      ).toBeInTheDocument();
      expect(screen.queryByTestId('conversation-bulk-reset-result')).toBeNull();
    },
  );

  it('the result stands while a thread is opened beside the list, and is gone on another route', async () => {
    const user = userEvent.setup();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client: {
        ...threeThreadClient({
          deleteConversationThread: vi.fn((_route: string, threadId: string) =>
            threadId === THREAD_B
              ? Promise.reject(new ApiError('thread busy', 409))
              : Promise.resolve({ deleted: true }),
          ),
        }),
        listConversationRoutes: vi.fn().mockResolvedValue({
          items: [makeRoute(), makeRoute({ route_name: 'other' })],
          total: 2,
        }),
      },
      initialSearch: { route: 'chat' },
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (3)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 3 threads' }));
    expect(await screen.findByTestId('conversation-bulk-reset-result')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: `Open thread ${THREAD_B}` }));
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD_B}` }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('conversation-bulk-reset-result')).toHaveTextContent('thread busy');

    await user.click(screen.getByRole('link', { name: 'Back to all routes' }));
    await user.click(await screen.findByRole('link', { name: 'Open route other' }));
    expect(await screen.findByTestId('conversation-threads-table')).toBeInTheDocument();
    expect(screen.queryByTestId('conversation-bulk-reset-result')).toBeNull();
  });
});

describe('a forgotten thread leaves the reads the browser holds', () => {
  const GONE = new ApiError('thread not found', 404);
  const TEXT = 'where is my request';

  /** Route `chat` with threads A and B, each read holding a message until `forget`. */
  function forgettingClient() {
    let forgotten = false;
    const message = () => makeMessage({ inbound_text: TEXT });
    return {
      ...twoThreadClient({}),
      readConversationTranscript: vi.fn(
        ({ threadId, cursor }: { threadId: string; cursor?: string }) => {
          if (threadId === THREAD_A) {
            return forgotten
              ? Promise.reject(GONE)
              : Promise.resolve(transcriptPage([message()], { personId: 'p-123' }));
          }
          return Promise.resolve(
            cursor === undefined
              ? transcriptPage([makeMessage({ inbound_text: 'hello' })], { nextCursor: 'c1' })
              : transcriptPage([makeMessage({ message_id: 'm0', inbound_text: 'an old hello' })]),
          );
        },
      ),
      searchConversationMessages: vi.fn(({ cursor }: { cursor?: string }) => {
        if (forgotten) return Promise.resolve(page([]));
        return Promise.resolve(
          cursor === undefined
            ? page([message()], 'c1')
            : page([makeMessage({ message_id: 'm2', inbound_text: 'an older request' })]),
        );
      }),
      listFailedConversationMessages: vi.fn(() =>
        Promise.resolve(page(forgotten ? [] : [message()])),
      ),
      deleteConversationThread: vi.fn((route: string, threadId: string) => {
        forgotten = true;
        return Promise.resolve({
          removed: 1,
          route_name: route,
          thread_id: threadId,
          states_erased: 0,
        });
      }),
      deleteConversationPerson: vi.fn((personId: string) => {
        forgotten = true;
        return Promise.resolve({
          erased: true,
          removed: 1,
          person_id: personId,
          absorbed_person_ids: [],
          states_erased: 0,
        });
      }),
    };
  }

  const actOnA = async (
    user: ReturnType<typeof userEvent.setup>,
    button: string,
    confirm: string,
  ): Promise<void> => {
    await user.click(await screen.findByRole('button', { name: button }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: confirm }));
    await waitFor(() => {
      expect(screen.queryByTestId('conversation-transcript')).toBeNull();
    });
  };

  it.each([
    ['thread delete', `Delete thread ${THREAD_A}`, 'Delete thread'],
    ['person erasure', 'Erase person p-123', 'Erase person'],
  ])(
    'after a %s, neither Back nor a search nor the failed deliveries shows a message of it',
    async (_act, button, confirm) => {
      const user = userEvent.setup();
      const moved = movablePage();
      renderWithLiveUrl(moved.render, {
        client: forgettingClient(),
        initialSearch: {},
        projection: fullProjection(),
      });
      await user.click(await screen.findByRole('tab', { name: 'Failed deliveries' }));
      expect(await screen.findByText(TEXT)).toBeInTheDocument();
      moved.goTo({ route: 'chat', q: 'request' });
      expect(await screen.findByText(TEXT)).toBeInTheDocument();
      moved.goTo({ route: 'chat', thread: THREAD_A });
      expect(await screen.findByText(TEXT)).toBeInTheDocument();
      await actOnA(user, button, confirm);

      moved.goTo({ route: 'chat', thread: THREAD_A });
      expect(screen.queryByText(TEXT)).toBeNull();
      expect(await screen.findByText('No longer available')).toBeInTheDocument();
      moved.goTo({ route: 'chat', q: 'request' });
      expect(screen.queryByText(TEXT)).toBeNull();
      expect(await screen.findByText('No matching messages')).toBeInTheDocument();
      moved.goTo({});
      await user.click(await screen.findByRole('tab', { name: 'Failed deliveries' }));
      expect(screen.queryByText(TEXT)).toBeNull();
    },
  );

  it('a bulk reset reads the search open beside the list anew, from its first page', async () => {
    const user = userEvent.setup();
    const client = forgettingClient();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client,
      initialSearch: { route: 'chat', q: 'request' },
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Load more matches' }));
    expect(await screen.findByText('an older request')).toBeInTheDocument();
    client.searchConversationMessages.mockClear();

    await user.click(await screen.findByRole('checkbox', { name: 'Select all threads' }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (2)' }));
    await user.click(screen.getByRole('button', { name: 'Reset 2 threads' }));

    expect(await screen.findByText('No matching messages')).toBeInTheDocument();
    expect(client.searchConversationMessages.mock.calls.map(([read]) => read.cursor)).toEqual([
      undefined,
    ]);
  });

  it('a bulk reset reads the transcript open beside the list anew, from its newest page', async () => {
    const user = userEvent.setup();
    const client = forgettingClient();
    renderWithLiveUrl((search) => <ConversationsPage search={search} />, {
      client,
      initialSearch: { route: 'chat', thread: THREAD_B },
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Load older messages' }));
    expect(await screen.findByText('an old hello')).toBeInTheDocument();

    await user.click(await screen.findByRole('checkbox', { name: `Select thread ${THREAD_A}` }));
    await user.click(screen.getByRole('button', { name: 'Reset selected (1)' }));
    client.readConversationTranscript.mockClear();
    await user.click(screen.getByRole('button', { name: 'Reset 1 thread' }));

    await waitFor(() => {
      expect(screen.queryByText('an old hello')).toBeNull();
    });
    expect(await screen.findByText('hello')).toBeInTheDocument();
    expect(client.readConversationTranscript.mock.calls.map(([read]) => read.cursor)).toEqual([
      undefined,
    ]);
  });
});

describe('a landing write that ends after its dialog is gone', () => {
  function landingClient(acts: Record<string, unknown>) {
    return {
      ...fullClient(),
      listConversationRoutes: vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 }),
      listConversationConfigs: vi.fn().mockResolvedValue({ items: [makeConfig()], total: 1 }),
      ...acts,
    };
  }

  it("a route delete cancelled then refused shows on the page's line", async () => {
    const user = userEvent.setup();
    const removed = deferred<unknown>();
    renderWithProviders(<ConversationsPage search={{}} />, {
      client: landingClient({ deleteConversationRoute: () => removed.promise }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Delete route chat' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete route' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    removed.reject(new ApiError('route in use', 409));
    expect(
      await screen.findByText('Could not delete route chat: route in use'),
    ).toBeInTheDocument();
  });

  it("a route delete refused while its confirm is open stays in the confirm, and opening a dialog ends the page's line", async () => {
    const user = userEvent.setup();
    const removed = deferred<unknown>();
    let calls = 0;
    renderWithProviders(<ConversationsPage search={{}} />, {
      client: landingClient({
        deleteConversationRoute: () => {
          calls += 1;
          return calls === 1 ? removed.promise : Promise.reject(new ApiError('route in use', 409));
        },
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Delete route chat' }));
    let dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete route' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    removed.reject(new ApiError('route in use', 409));
    expect(
      await screen.findByText('Could not delete route chat: route in use'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete route chat' }));
    expect(screen.queryByText(/^Could not delete route chat/)).toBeNull();
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete route' }));
    expect(await within(dialog).findByText(/route in use/)).toBeInTheDocument();
    expect(screen.queryByText(/^Could not delete route chat/)).toBeNull();
  });

  /** Send the save of route `chat`, answered by `saved`, and press Escape while it runs. */
  async function saveThenEscape(saved: Promise<unknown>) {
    const user = userEvent.setup();
    const createOrReplaceConversationRoute = vi.fn(() => saved);
    renderWithProviders(<ConversationsPage search={{}} />, {
      client: landingClient({ createOrReplaceConversationRoute }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Edit route chat' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => {
      expect(createOrReplaceConversationRoute).toHaveBeenCalled();
    });
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBe(dialog);
    return { user, dialog };
  }

  it('a route save cannot be left while it runs, so its one-time secret is shown', async () => {
    const saved = deferred<unknown>();
    standOn('/conversations');
    const { user } = await saveThenEscape(saved.promise);
    await goBack();
    expect(window.location.pathname).toBe('/conversations');
    saved.resolve({ route_name: 'chat', callback_secret: 'cb-once' });
    expect(await screen.findByText('cb-once')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await goBack();
    expect(window.location.pathname).toBe('/conversations');
    expect(screen.getByText('cb-once')).toBeInTheDocument();
  });

  it('a refused route save shows in its dialog, which can then be left', async () => {
    const saved = deferred<unknown>();
    const { user, dialog } = await saveThenEscape(saved.promise);
    saved.reject(new ApiError('target missing', 422));
    expect(await within(dialog).findByText(/target missing/)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it("a route share cancelled then refused shows on the page's line", async () => {
    const user = userEvent.setup();
    const shared = deferred<unknown>();
    renderWithProviders(<ConversationsPage search={{}} />, {
      client: landingClient({
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
        shareRoute: () => shared.promise,
      }),
      projection: fullProjection(),
    });
    await user.click(await screen.findByRole('button', { name: 'Share route chat' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    shared.reject(new ApiError('sharing is off', 403));
    expect(
      await screen.findByText('Could not share route chat: sharing is off'),
    ).toBeInTheDocument();
  });

  it.each([
    [
      'delete',
      'Delete config agent:assistant',
      'Delete config',
      'delete the config for agent assistant',
    ],
    ['save', 'Edit config agent:assistant', 'Save changes', 'save the config for agent assistant'],
  ] as const)(
    "a config %s whose dialog left then refused shows on the page's line",
    async (_name, open, confirm, about) => {
      const user = userEvent.setup();
      const write = deferred<unknown>();
      renderWithProviders(<ConversationsPage search={{ config: 'agent:assistant' }} />, {
        client: landingClient({
          deleteConversationConfig: () => write.promise,
          setConversationConfig: () => write.promise,
        }),
        projection: fullProjection(),
      });
      await user.click(await screen.findByRole('button', { name: open }));
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: confirm }));
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
      write.reject(new ApiError('config locked', 409));
      expect(await screen.findByText(`Could not ${about}: config locked`)).toBeInTheDocument();
    },
  );
});

describe("ConversationsPage: one thread's pane on two routes", () => {
  it("does not carry the text typed in a linked person's thread to that thread on another route", async () => {
    const thread = 'bridge:@person:per-1';
    const sendConversationThreadMessage = vi.fn();
    const { rerender } = renderWithProviders(
      <ConversationsPage search={{ route: 'chat', thread }} />,
      {
        projection: fullProjection(),
        client: {
          listConversationRoutes: vi.fn().mockResolvedValue({
            items: [makeRoute(), makeRoute({ route_name: 'mail' })],
            total: 2,
          }),
          listConversationThreads: vi
            .fn()
            .mockResolvedValue(page([makeThread({ thread_id: thread })])),
          readConversationTranscript: vi.fn().mockResolvedValue(transcriptPage([makeMessage()])),
          getConversationThreadMode: vi
            .fn()
            .mockResolvedValue({ mode: 'operator', source: 'route' }),
          sendConversationThreadMessage,
        },
      },
    );
    await screen.findByRole('textbox', { name: 'Message' });
    rerender(<ConversationsPage search={{ route: 'mail', thread }} />);
    await userEvent
      .setup()
      .type(await screen.findByRole('textbox', { name: 'Message' }), 'for mail');
    rerender(<ConversationsPage search={{ route: 'chat', thread }} />);
    expect(await screen.findByRole('textbox', { name: 'Message' })).toHaveValue('');
    expect(sendConversationThreadMessage).not.toHaveBeenCalled();
  });
});
