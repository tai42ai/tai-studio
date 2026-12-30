/**
 * The route rows' ownership: each row's visibility and Disabled badges, the owner's
 * Edit / Share… / Delete (another person's route offers none), the share it sends,
 * and how a session target reads against the caller's sessions.
 */
import { ApiError } from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { RoutesTable } from './RoutesTable';
import {
  fullProjection,
  makeRoute,
  makeSession,
  PageWriteEnds,
  renderWithProviders,
  type StubApiClient,
} from './test-utils';

function renderRoutes(client: StubApiClient) {
  return renderWithProviders(
    <PageWriteEnds>
      {(ends) => <RoutesTable listRef={createRef<HTMLDivElement>()} line={ends.line} />}
    </PageWriteEnds>,
    {
      client,
      projection: fullProjection(),
    },
  );
}

const listing = (...items: ReturnType<typeof makeRoute>[]) =>
  vi.fn().mockResolvedValue({ items, total: items.length });

const rowOf = async (name: string): Promise<HTMLElement> => {
  const link = await screen.findByRole('link', { name: `Open route ${name}` });
  const row = link.closest('tr');
  if (row === null) throw new Error(`no row for ${name}`);
  return row;
};

describe('RoutesTable — ownership', () => {
  it("badges each row's visibility and a disabled route", async () => {
    renderRoutes({
      listConversationRoutes: listing(
        makeRoute({ route_name: 'mine', shared_with: null }),
        makeRoute({ route_name: 'team', shared_with: '*', enabled: false }),
      ),
    });

    expect(within(await rowOf('mine')).getByText('Private')).toBeInTheDocument();
    const team = await rowOf('team');
    expect(within(team).getByText('Shared')).toBeInTheDocument();
    expect(within(team).getByText('Disabled')).toBeInTheDocument();
  });

  it("offers Edit, Share… and Delete on the caller's route and none on another person's", async () => {
    renderRoutes({
      listConversationRoutes: listing(
        makeRoute({ route_name: 'mine' }),
        makeRoute({ route_name: 'theirs', owner: 'u-other', shared_with: '*' }),
      ),
    });

    const mine = await rowOf('mine');
    for (const act of ['Edit', 'Share', 'Delete']) {
      expect(within(mine).getByRole('button', { name: `${act} route mine` })).toBeInTheDocument();
    }
    expect(within(await rowOf('theirs')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shares a route with everyone through its share door, then reloads the routes', async () => {
    const user = userEvent.setup();
    const shareRoute = vi.fn().mockResolvedValue({});
    const listConversationRoutes = listing(makeRoute({ route_name: 'mine' }));
    renderRoutes({
      listConversationRoutes,
      shareRoute,
      listPrincipals: vi.fn().mockResolvedValue([]),
      getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
    });

    await user.click(await screen.findByRole('button', { name: 'Share route mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));

    await waitFor(() => {
      expect(shareRoute).toHaveBeenCalledWith('mine', { with: '*' });
    });
    await waitFor(() => {
      expect(listConversationRoutes).toHaveBeenCalledTimes(2);
    });
  });

  it('reads a route as shared after a share that landed and answered an error', async () => {
    const user = userEvent.setup();
    let landed = false;
    renderRoutes({
      listConversationRoutes: vi.fn(() =>
        Promise.resolve({
          items: [makeRoute({ route_name: 'mine', shared_with: landed ? '*' : null })],
          total: 1,
          unreadable: 0,
        }),
      ),
      shareRoute: vi.fn(() => {
        landed = true;
        return Promise.reject(new ApiError('the gateway timed out', 504));
      }),
      listPrincipals: vi.fn().mockResolvedValue([]),
      getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
    });

    await user.click(await screen.findByRole('button', { name: 'Share route mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(await within(dialog).findByText(/the gateway timed out/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(within(await rowOf('mine')).getByText('Shared')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Share route mine' }));
    const reopened = await screen.findByRole('dialog', { name: 'Share mine' });
    expect(within(reopened).getByRole('button', { name: 'Unshare' })).toBeInTheDocument();
  });

  it('unshares a shared route through its unshare act', async () => {
    const user = userEvent.setup();
    const unshareRoute = vi.fn().mockResolvedValue({});
    renderRoutes({
      listConversationRoutes: listing(makeRoute({ route_name: 'mine', shared_with: '*' })),
      unshareRoute,
      listPrincipals: vi.fn().mockResolvedValue([]),
      getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
    });

    await user.click(await screen.findByRole('button', { name: 'Share route mine' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine' });
    await user.click(within(dialog).getByRole('button', { name: 'Unshare' }));

    await waitFor(() => {
      expect(unshareRoute).toHaveBeenCalledExactlyOnceWith('mine');
    });
  });
});

describe('RoutesTable — session targets', () => {
  it("reads the caller's session by its agent and version, and an ended one as Closed", async () => {
    renderRoutes({
      listConversationRoutes: listing(
        makeRoute({ route_name: 'live', target_kind: 'session', target_name: 'ses-1' }),
        makeRoute({ route_name: 'gone', target_kind: 'session', target_name: 'ses-2' }),
      ),
      listSessions: vi.fn().mockResolvedValue({
        items: [makeSession(), makeSession({ id: 'ses-2', agent_version: 1, state: 'closed' })],
        total: 2,
      }),
    });

    expect(
      await within(await rowOf('live')).findByText('Session · assistant v3'),
    ).toBeInTheDocument();
    const gone = await rowOf('gone');
    expect(within(gone).getByRole('link', { name: 'Session · assistant v1' })).toBeInTheDocument();
    expect(within(gone).getByText('Closed')).toBeInTheDocument();
  });

  it("reads a transferred route's session the caller does not hold as not theirs, needing theirs", async () => {
    renderRoutes({
      listConversationRoutes: listing(
        makeRoute({
          route_name: 'handed',
          target_kind: 'session',
          target_name: 'ses-9',
          transferred_at: '2026-12-01T09:00:00Z',
          transferred_by: 'u-admin',
        }),
      ),
      listSessions: vi.fn().mockResolvedValue({ items: [makeSession()], total: 1 }),
    });

    const row = await rowOf('handed');
    expect(await within(row).findByText('Session · not yours')).toBeInTheDocument();
    expect(within(row).getByText('Needs your session')).toBeInTheDocument();
  });

  it("reads the caller's own route whose session the retention removed as not theirs, the same class", async () => {
    renderRoutes({
      listConversationRoutes: listing(
        makeRoute({ route_name: 'removed', target_kind: 'session', target_name: 'ses-gone' }),
      ),
      listSessions: vi.fn().mockResolvedValue({ items: [makeSession()], total: 1 }),
    });

    const row = await rowOf('removed');
    expect(await within(row).findByText('Session · not yours')).toBeInTheDocument();
    expect(within(row).getByText('Needs your session')).toBeInTheDocument();
    expect(within(row).queryByText('Closed')).not.toBeInTheDocument();
  });

  it('shows a failed sessions read with its Retry, which reads the sessions again', async () => {
    const user = userEvent.setup();
    const listSessions = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('sessions backend down', 500))
      .mockResolvedValue({ items: [makeSession()], total: 1 });
    renderRoutes({
      listConversationRoutes: listing(
        makeRoute({ route_name: 'live', target_kind: 'session', target_name: 'ses-1' }),
      ),
      listSessions,
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('sessions backend down');
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(
      await within(await rowOf('live')).findByText('Session · assistant v3'),
    ).toBeInTheDocument();
  });

  it("reads no one's sessions while no route of the caller's targets one", async () => {
    const listSessions = vi.fn();
    renderRoutes({
      listConversationRoutes: listing(
        makeRoute({ route_name: 'agent' }),
        makeRoute({
          route_name: 'theirs',
          owner: 'u-other',
          target_kind: 'session',
          target_name: 'ses-5',
        }),
      ),
      listSessions,
    });

    expect(within(await rowOf('theirs')).getByText('Session')).toBeInTheDocument();
    expect(listSessions).not.toHaveBeenCalled();
  });
});
