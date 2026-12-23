/**
 * The destructive per-thread actions: the delete-thread door on every thread, the
 * GDPR erase-person door only when the thread's transcript names a person (its served
 * `person_id`; a transcript that reads 404 names none), the confirm
 * gating (a cancel calls nothing), the error path (a failure keeps the confirm open),
 * the reset-on-open (a reopened confirm carries no stale error), a failure that lands
 * after its confirm was cancelled (shown under the actions while the person is on the
 * thread), and the leave-to-list navigation on success. The actions render under the
 * page's ends of the acts, as the Conversations page hands them down.
 */
import { ApiConflictError, ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { cancelDialog } from '@tai42/test-support';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  fullProjection,
  makeRoute,
  page,
  PageWriteEnds,
  renderWithProviders,
  scopedProjection,
  type StubApiClient,
  transcriptPage,
} from './test-utils';
import { ThreadActions } from './ThreadActions';

const ROUTE = 'relay';
const THREAD = 'relay/+15551234567';
const PERSON_THREAD = 'bridge:@person:p-123';

/** A transcript read whose first page names `personId` (or no person). */
function transcriptOf(personId: string | null): StubApiClient['readConversationTranscript'] {
  return vi.fn().mockResolvedValue(transcriptPage([], { personId }));
}

/** The transcript read the person thread's actions resolve its person through. */
const personTranscript = transcriptOf('p-123');

/** The actions on `threadId`, under the page's ends of the acts for that thread. */
function actionsOnThread(threadId: string): ReactElement {
  return (
    <PageWriteEnds route={ROUTE} thread={threadId}>
      {(ends) => (
        <ThreadActions route={ROUTE} threadId={threadId} q={undefined} ends={ends.threadActs} />
      )}
    </PageWriteEnds>
  );
}

/** Render the actions under a full (admin) projection, so both destructive doors show. The
 *  ordinary thread's transcript names no person; the person thread's names `p-123`. */
function renderActions(threadId: string, client: StubApiClient = {}) {
  return renderWithProviders(actionsOnThread(threadId), {
    client: {
      readConversationTranscript:
        threadId === PERSON_THREAD ? personTranscript : transcriptOf(null),
      ...client,
    },
    projection: fullProjection(),
  });
}

describe('ThreadActions — ordinary thread', () => {
  it('offers delete-thread but not erase-person', async () => {
    renderActions(THREAD);
    expect(
      await screen.findByRole('button', { name: `Delete thread ${THREAD}` }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Erase person/ })).toBeNull();
  });

  it('dismisses the delete confirm on Escape without deleting', async () => {
    const user = userEvent.setup();
    const deleteConversationThread = vi.fn();
    renderActions(THREAD, { deleteConversationThread });

    await user.click(await screen.findByRole('button', { name: `Delete thread ${THREAD}` }));
    expect(await screen.findByRole('button', { name: 'Delete thread' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Delete thread' })).not.toBeInTheDocument();
    });
    expect(deleteConversationThread).not.toHaveBeenCalled();
  });

  it('deletes the thread behind the confirm and leaves for the route list', async () => {
    const user = userEvent.setup();
    const deleteConversationThread = vi
      .fn()
      .mockResolvedValue({ removed: 2, route_name: ROUTE, thread_id: THREAD });
    const { navigate } = renderActions(THREAD, { deleteConversationThread });

    await user.click(await screen.findByRole('button', { name: `Delete thread ${THREAD}` }));
    expect(screen.getByText(/forgets its transcript/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete thread' }));
    await waitFor(() => {
      expect(deleteConversationThread).toHaveBeenCalledWith(ROUTE, THREAD, { force: false });
    });
    // The thread it named is gone: the pane leaves for the route's list.
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('conversations', { route: ROUTE });
    });
  });

  it('cancels a pending delete without calling the API', async () => {
    const user = userEvent.setup();
    const deleteConversationThread = vi.fn();
    renderActions(THREAD, { deleteConversationThread });

    await user.click(await screen.findByRole('button', { name: `Delete thread ${THREAD}` }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByText(/forgets its transcript/)).not.toBeInTheDocument();
    });
    expect(deleteConversationThread).not.toHaveBeenCalled();
  });

  it('surfaces a delete failure and keeps the confirm open', async () => {
    const user = userEvent.setup();
    const deleteConversationThread = vi
      .fn()
      .mockRejectedValue(new ApiError('the thread store is unavailable', 503));
    renderActions(THREAD, { deleteConversationThread });

    await user.click(await screen.findByRole('button', { name: `Delete thread ${THREAD}` }));
    await user.click(screen.getByRole('button', { name: 'Delete thread' }));

    expect(await screen.findByText('the thread store is unavailable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete thread' })).toBeInTheDocument();
  });

  it("turns a refused close's 409 into its line over Close with force, which deletes with force", async () => {
    const user = userEvent.setup();
    const busy = 'a turn is running; close with force to stop it';
    const deleteConversationThread = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiConflictError(busy, { error: busy, code: 'close_refused' }, 'close_refused'),
      )
      .mockResolvedValueOnce({ removed: 3 });
    const { navigate } = renderActions(THREAD, { deleteConversationThread });

    await user.click(await screen.findByRole('button', { name: `Delete thread ${THREAD}` }));
    await user.click(screen.getByRole('button', { name: 'Delete thread' }));

    expect(await screen.findByText(busy)).toBeInTheDocument();
    expect(screen.queryByText(/forgets its transcript/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close with force' }));

    await waitFor(() => {
      expect(deleteConversationThread).toHaveBeenLastCalledWith(ROUTE, THREAD, { force: true });
    });
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('conversations', { route: ROUTE });
    });
  });

  it("shows a 409 that is no refused close as the delete's failure, with no Close with force", async () => {
    const user = userEvent.setup();
    const inFlight = `conversation thread '${THREAD}' has a turn in flight; retry once it drains`;
    const deleteConversationThread = vi
      .fn()
      .mockRejectedValue(new ApiConflictError(inFlight, { error: inFlight }));
    renderActions(THREAD, { deleteConversationThread });

    await user.click(await screen.findByRole('button', { name: `Delete thread ${THREAD}` }));
    await user.click(screen.getByRole('button', { name: 'Delete thread' }));

    expect(await screen.findByText(inFlight, { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/forgets its transcript/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete thread' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close with force' })).toBeNull();
    expect(deleteConversationThread).toHaveBeenCalledTimes(1);
  });

  it('reopens the confirm clean after a failed attempt (no stale error)', async () => {
    const user = userEvent.setup();
    const deleteConversationThread = vi.fn().mockRejectedValue(new ApiError('busy', 503));
    renderActions(THREAD, { deleteConversationThread });

    await user.click(await screen.findByRole('button', { name: `Delete thread ${THREAD}` }));
    await user.click(screen.getByRole('button', { name: 'Delete thread' }));
    expect(await screen.findByText('busy')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByText(/forgets its transcript/)).not.toBeInTheDocument();
    });
    await user.click(await screen.findByRole('button', { name: `Delete thread ${THREAD}` }));

    expect(screen.getByText(/forgets its transcript/)).toBeInTheDocument();
    expect(screen.queryByText('busy')).not.toBeInTheDocument();
  });

  it('a cancelled delete that the server then rejects shows the failure under the actions', async () => {
    const user = userEvent.setup();
    const answer = deferred<unknown>();
    renderActions(THREAD, { deleteConversationThread: vi.fn().mockReturnValue(answer.promise) });

    await user.click(await screen.findByRole('button', { name: `Delete thread ${THREAD}` }));
    await user.click(screen.getByRole('button', { name: 'Delete thread' }));
    await cancelDialog(screen.getByRole('dialog'));

    act(() => {
      answer.reject(new ApiError('the thread store is unavailable', 503));
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('the thread store is unavailable');
  });

  it('a cancelled delete that the server then refuses as a busy close shows the refusal under the actions', async () => {
    const user = userEvent.setup();
    const busy = 'a turn is running; close with force to stop it';
    const answer = deferred<unknown>();
    renderActions(THREAD, { deleteConversationThread: vi.fn().mockReturnValue(answer.promise) });

    await user.click(await screen.findByRole('button', { name: `Delete thread ${THREAD}` }));
    await user.click(screen.getByRole('button', { name: 'Delete thread' }));
    await cancelDialog(screen.getByRole('dialog'));

    act(() => {
      answer.reject(
        new ApiConflictError(busy, { error: busy, code: 'close_refused' }, 'close_refused'),
      );
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(busy);
  });
});

describe('ThreadActions — person thread', () => {
  it('offers both delete-thread and the GDPR erase-person action', async () => {
    renderActions(PERSON_THREAD);
    expect(
      await screen.findByRole('button', { name: `Delete thread ${PERSON_THREAD}` }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Erase person p-123' })).toBeInTheDocument();
  });

  it('erases the person behind a confirm stating the full blast radius', async () => {
    const user = userEvent.setup();
    const deleteConversationPerson = vi
      .fn()
      .mockResolvedValue({ person_id: 'p-123', removed: 5, erased: true });
    const { navigate } = renderActions(PERSON_THREAD, { deleteConversationPerson });

    await user.click(await screen.findByRole('button', { name: 'Erase person p-123' }));
    // The confirm copy states the truth plainly: GDPR, every route.
    expect(screen.getByText(/right-to-erasure/)).toBeInTheDocument();
    expect(screen.getByText(/every route/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Erase person' }));
    await waitFor(() => {
      expect(deleteConversationPerson).toHaveBeenCalledWith('p-123');
    });
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('conversations', { route: ROUTE });
    });
  });

  it('surfaces an erase failure and keeps the confirm open', async () => {
    const user = userEvent.setup();
    const deleteConversationPerson = vi
      .fn()
      .mockRejectedValue(new ApiError('person has a turn in flight', 409));
    renderActions(PERSON_THREAD, { deleteConversationPerson });

    await user.click(await screen.findByRole('button', { name: 'Erase person p-123' }));
    await user.click(screen.getByRole('button', { name: 'Erase person' }));

    expect(await screen.findByText('person has a turn in flight')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Erase person' })).toBeInTheDocument();
  });

  it('a cancelled erase that the server then rejects shows the failure under the actions', async () => {
    const user = userEvent.setup();
    const answer = deferred<unknown>();
    renderActions(PERSON_THREAD, {
      deleteConversationPerson: vi.fn().mockReturnValue(answer.promise),
    });

    await user.click(await screen.findByRole('button', { name: 'Erase person p-123' }));
    await user.click(screen.getByRole('button', { name: 'Erase person' }));
    await cancelDialog(screen.getByRole('dialog'));

    act(() => {
      answer.reject(new ApiError('person has a turn in flight', 409));
    });

    expect(await screen.findByRole('alert')).toHaveTextContent('person has a turn in flight');
  });

  it('a cancelled erase that the server then completes leaves to the list and does not close a confirm opened since', async () => {
    const user = userEvent.setup();
    const answer = deferred<unknown>();
    const { navigate } = renderActions(PERSON_THREAD, {
      deleteConversationPerson: vi.fn().mockReturnValue(answer.promise),
    });

    await user.click(await screen.findByRole('button', { name: 'Erase person p-123' }));
    await user.click(screen.getByRole('button', { name: 'Erase person' }));
    await cancelDialog(screen.getByRole('dialog'));
    await user.click(screen.getByRole('button', { name: `Delete thread ${PERSON_THREAD}` }));
    expect(screen.getByText(/forgets its transcript/)).toBeInTheDocument();

    act(() => {
      answer.resolve({ person_id: 'p-123', removed: 5, erased: true });
    });

    await waitFor(() => {
      expect(navigate).toHaveBeenCalledWith('conversations', { route: ROUTE });
    });
    expect(screen.getByText(/forgets its transcript/)).toBeInTheDocument();
  });
});

describe('ThreadActions — the served person', () => {
  it('offers erase-person for whatever person the transcript serves, whatever the thread id', async () => {
    renderActions(THREAD, { readConversationTranscript: transcriptOf('p-777') });
    expect(await screen.findByRole('button', { name: 'Erase person p-777' })).toBeInTheDocument();
  });

  it('hides erase-person on a person thread whose transcript reads 404', async () => {
    renderActions(PERSON_THREAD, {
      readConversationTranscript: vi.fn().mockRejectedValue(new ApiError('not found', 404)),
    });
    expect(
      await screen.findByRole('button', { name: `Delete thread ${PERSON_THREAD}` }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Erase person/ })).toBeNull();
    });
  });
});

describe('ThreadActions — write gating (projection ⊆ gate)', () => {
  // The card holds only the two destructive doors, so under a scoped projection it
  // renders nothing at all. A scoped projection that lists neither templated DELETE
  // route withdraws the whole card.
  // (The full-projection case — both doors offered — is the default the tests above ride.)
  async function renderScoped(threadId: string) {
    // A spy `getMe` so the fetch can be awaited: the card is empty both while loading
    // and when scoped, so the assertions must run AFTER the 'ready' state has flushed,
    // or an empty DOM would pass whether or not the gate actually withdrew the doors.
    // Passing `projection` seeds the session key that makes `CapabilityProvider` fetch;
    // the client's own `getMe` (this spy) then overrides the harness default.
    const getMe = vi.fn().mockResolvedValue(scopedProjection());
    const rendered = renderWithProviders(actionsOnThread(threadId), {
      client: { getMe, readConversationTranscript: personTranscript },
      projection: scopedProjection(),
    });
    await waitFor(() => {
      expect(getMe).toHaveBeenCalledTimes(1);
    });
    // Flush the resolved projection into the capability state, so what renders now is
    // the scoped-ready result, not the transient loading one.
    await act(async () => {
      await Promise.resolve();
    });
    return rendered;
  }

  it('withdraws delete-thread for a read-only projection (ordinary thread)', async () => {
    const { container } = await renderScoped(THREAD);
    expect(screen.queryByRole('button', { name: `Delete thread ${THREAD}` })).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it('withdraws both delete-thread and erase-person for a read-only projection (person thread)', async () => {
    const { container } = await renderScoped(PERSON_THREAD);
    expect(screen.queryByRole('button', { name: `Delete thread ${PERSON_THREAD}` })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Erase person p-123' })).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });
});

const DELETE_LINE =
  'Delete this thread? This forgets its transcript on every route it spans. Where a route targets an agent, the thread’s current session there is closed. Other sessions are not touched, and any other memory of the conversation may stay. It cannot be undone.';

const ERASE_LINE =
  'Erase this person entirely? This is a GDPR right-to-erasure action. It forgets the person’s aggregated conversation, deletes their person record, and removes every channel address linked to them — across every route they have ever written under. Where a route targets an agent, the current session of each of the person’s threads there is closed. Other sessions and threads someone else also wrote in are not touched and keep what the person wrote, and any other memory of the conversations may stay. It cannot be undone.';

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

describe.each(ROUTES_READS)('ThreadActions — the confirms’ one line on %s', (_, readRoutes) => {
  it('shows the delete confirm’s one line, reading nothing to choose it', async () => {
    const user = userEvent.setup();
    const listConversationRoutes = vi.fn().mockImplementation(readRoutes);
    renderActions(THREAD, { listConversationRoutes, deleteConversationThread: vi.fn() });

    await user.click(await screen.findByRole('button', { name: `Delete thread ${THREAD}` }));

    expect(within(screen.getByRole('dialog')).getByText(DELETE_LINE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close with force' })).toBeNull();
    expect(listConversationRoutes).not.toHaveBeenCalled();
  });

  it('shows the erase confirm’s one line, with no Close with force, reading nothing to choose it', async () => {
    const user = userEvent.setup();
    const listConversationRoutes = vi.fn().mockImplementation(readRoutes);
    renderActions(PERSON_THREAD, { listConversationRoutes, deleteConversationPerson: vi.fn() });

    await user.click(await screen.findByRole('button', { name: 'Erase person p-123' }));

    expect(within(screen.getByRole('dialog')).getByText(ERASE_LINE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close with force' })).toBeNull();
    expect(listConversationRoutes).not.toHaveBeenCalled();
  });
});
