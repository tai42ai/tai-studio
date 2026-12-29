/**
 * The route picker's state machine — loading, the loud failure, the empty
 * catalogue, and the rows themselves, including the api-door row that carries no
 * channel identity.
 */
import { ApiError, type ConversationRouteView, type MeProjection } from '@tai42/api-client';
import { refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { RoutesTable } from './RoutesTable';
import {
  fullProjection,
  makeRoute,
  PageWriteEnds,
  renderWithProviders,
  scopedProjection,
  type StubApiClient,
} from './test-utils';

function renderTable(listConversationRoutes: unknown) {
  return renderWithProviders(
    <PageWriteEnds>
      {(ends) => <RoutesTable listRef={createRef<HTMLDivElement>()} line={ends.line} />}
    </PageWriteEnds>,
    {
      client: { listConversationRoutes } as never,
    },
  );
}

/** Render the table under a full (admin) projection, so its write affordances show. */
function renderCrud(client: StubApiClient) {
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

describe('RoutesTable', () => {
  it("keeps the routes over a failed re-read, said on the screen's line", async () => {
    renderTable(
      vi
        .fn()
        .mockResolvedValueOnce({ items: [makeRoute()], total: 1 })
        .mockRejectedValue(new ApiError('routes down', 502)),
    );
    const table = await screen.findByTestId('conversation-routes-table');
    refocusWindow();
    expect(
      await screen.findByText('Could not refresh conversations: routes down'),
    ).toBeInTheDocument();
    expect(within(table).getByText('whatsapp')).toBeInTheDocument();
  });

  it('shows a skeleton while the catalogue loads', () => {
    renderTable(vi.fn().mockReturnValue(new Promise(() => undefined)));
    expect(document.querySelector('.tai-skeleton')).not.toBeNull();
  });

  it('renders a channel row: its medium, the identity it is reached at, and its target', async () => {
    renderTable(vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 }));

    const table = await screen.findByTestId('conversation-routes-table');
    expect(within(table).getByText('whatsapp')).toBeInTheDocument();
    expect(within(table).getByText('+15550000000')).toBeInTheDocument();
    expect(within(table).getByText('Agent · assistant')).toBeInTheDocument();
  });

  it('renders an api-door row with a placeholder where it has no identity', async () => {
    renderTable(
      vi.fn().mockResolvedValue({
        items: [
          makeRoute({
            route_name: 'account',
            door: 'api:conversations-messages',
            our_identity: null,
            callback_url: 'https://sink.example/answers',
            target_kind: 'tool',
            target_name: 'lookup_account',
          }),
        ],
        total: 1,
      }),
    );

    const table = await screen.findByTestId('conversation-routes-table');
    expect(within(table).getByText('api')).toBeInTheDocument();
    // Both the identity (no channel) and the default overlap policy show the placeholder.
    expect(within(table).getAllByText('—')).toHaveLength(2);
    expect(within(table).getByText('lookup_account')).toBeInTheDocument();
  });

  it('shows the overlap placeholder for a default-policy route', async () => {
    renderTable(vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 }));

    const table = await screen.findByTestId('conversation-routes-table');
    // makeRoute carries a real identity, so the only placeholder is the default overlap.
    expect(within(table).getByText('—')).toBeInTheDocument();
  });

  it('summarizes only the non-default parts of an overlap policy', async () => {
    renderTable(
      vi.fn().mockResolvedValue({
        items: [makeRoute({ overlap: { running: 'cancel', deliver: 'all', settle_seconds: 5 } })],
        total: 1,
      }),
    );

    const table = await screen.findByTestId('conversation-routes-table');
    expect(
      within(table).getByText('running: cancel · deliver: all · settle: 5s'),
    ).toBeInTheDocument();
    expect(within(table).queryByText('—')).not.toBeInTheDocument();
  });

  it('summarizes a partially non-default overlap policy, omitting the defaulted parts', async () => {
    renderTable(
      vi.fn().mockResolvedValue({
        items: [makeRoute({ overlap: { running: 'continue', deliver: 'all', settle_seconds: 0 } })],
        total: 1,
      }),
    );

    const table = await screen.findByTestId('conversation-routes-table');
    expect(within(table).getByText('deliver: all')).toBeInTheDocument();
  });

  it('badges a connection the owner cannot use, its refusal in the tooltip', async () => {
    const user = userEvent.setup();
    const refusal = 'connection conn-1 is revoked';
    renderTable(
      vi.fn().mockResolvedValue({
        items: [
          makeRoute({
            connection_id: 'conn-1',
            connection: { connection_id: 'conn-1', account_identity: '+15550000000', refusal },
          }),
        ],
        total: 1,
      }),
    );

    const badge = await screen.findByRole('button', { name: 'Needs your connection' });
    expect(screen.getByText('+15550000000')).toBeInTheDocument();
    await user.hover(badge);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(refusal);
    expect(badge).toHaveAccessibleDescription(refusal);
  });

  it('badges no connection that serves', async () => {
    renderTable(
      vi.fn().mockResolvedValue({
        items: [
          makeRoute({
            connection_id: 'conn-1',
            connection: {
              connection_id: 'conn-1',
              account_identity: '+15550000000',
              refusal: null,
            },
          }),
        ],
        total: 1,
      }),
    );

    expect(await screen.findByText('+15550000000')).toBeInTheDocument();
    expect(screen.queryByText('Needs your connection')).not.toBeInTheDocument();
  });

  it('names the key a route runs as, and its owner where it holds none', async () => {
    renderTable(
      vi.fn().mockResolvedValue({
        items: [
          makeRoute({ route_name: 'keyed', runs_as: 'svc-chat' }),
          makeRoute({ route_name: 'moved', runs_as: null, owner: 'u-new' }),
        ],
        total: 2,
      }),
    );

    const table = await screen.findByTestId('conversation-routes-table');
    const column = within(table)
      .getAllByRole('columnheader')
      .findIndex((header) => header.textContent === 'Runs as');
    const cellOf = (name: string) =>
      within(table)
        .getByRole('link', { name: `Open route ${name}` })
        .closest('tr')?.cells[column];
    expect(cellOf('keyed')).toHaveTextContent('svc-chat');
    expect(cellOf('moved')).toHaveTextContent('u-new');
  });

  it('explains an empty catalogue rather than showing a bare table', async () => {
    renderTable(vi.fn().mockResolvedValue({ items: [], total: 0 }));
    expect(await screen.findByText('No conversation routes')).toBeInTheDocument();
  });

  it('raises a real failure loudly and offers a retry', async () => {
    const user = userEvent.setup();
    const listRoutes = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('backend exploded', 500))
      .mockResolvedValue({ items: [makeRoute()], total: 1 });
    renderTable(listRoutes);

    expect(await screen.findByRole('alert')).toHaveTextContent('backend exploded');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
  });

  it('reads a 403 as a capability boundary, not a failure', async () => {
    renderTable(vi.fn().mockRejectedValue(new ApiError('forbidden', 403)));

    expect(await screen.findByText('Not available to this session')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reads a 404 as gone, with no retry to offer', async () => {
    renderTable(vi.fn().mockRejectedValue(new ApiError('not found', 404)));

    expect(await screen.findByText('No longer available')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('treats a non-ApiError rejection as a plain loud failure', async () => {
    renderTable(vi.fn().mockRejectedValue(new Error('network down')));
    expect(await screen.findByRole('alert')).toHaveTextContent('network down');
  });
});

describe('RoutesTable — CRUD', () => {
  it('opens the blank create dialog from the Create route button', async () => {
    const user = userEvent.setup();
    renderCrud({ listConversationRoutes: vi.fn().mockResolvedValue({ items: [], total: 0 }) });

    await user.click(await screen.findByRole('button', { name: 'Create route' }));
    expect(await screen.findByRole('textbox', { name: 'Route name' })).toBeInTheDocument();

    // Cancel closes the dialog.
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: 'Route name' })).not.toBeInTheDocument();
    });
  });

  it('opens the edit dialog prefilled from a row', async () => {
    const user = userEvent.setup();
    renderCrud({
      listConversationRoutes: vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 }),
    });

    await user.click(await screen.findByRole('button', { name: 'Edit route chat' }));
    // The name rides in as a read-only const field.
    expect(await screen.findByDisplayValue('chat')).toBeDisabled();

    // Cancel closes the edit dialog.
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByDisplayValue('chat')).not.toBeInTheDocument();
    });
  });

  it('wears the low-emphasis (ghost) style on the row Delete, not filled danger', async () => {
    renderCrud({
      listConversationRoutes: vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 }),
    });

    // Row-level destructive actions stay low-emphasis; the danger emphasis lives in the
    // ConfirmDialog's confirm button, not on the persistent row control.
    const rowDelete = await screen.findByRole('button', { name: 'Delete route chat' });
    expect(rowDelete).toHaveClass('tai-btn-ghost');
    expect(rowDelete).not.toHaveClass('tai-btn-danger');
  });

  it('deletes a route behind the confirm dialog and refreshes the list', async () => {
    const user = userEvent.setup();
    const deleteConversationRoute = vi
      .fn()
      .mockResolvedValue({ removed: true, route_name: 'chat' });
    const listConversationRoutes = vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 });
    renderCrud({ listConversationRoutes, deleteConversationRoute });

    await user.click(await screen.findByRole('button', { name: 'Delete route chat' }));
    // The house confirm dialog states the destructive consequence.
    expect(screen.getByText(/drops the routing row/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete route' }));
    await waitFor(() => {
      expect(deleteConversationRoute).toHaveBeenCalledWith('chat');
    });
    // Success refetches the list (invalidation) — a second read fires.
    await waitFor(() => {
      expect(listConversationRoutes.mock.calls.length).toBeGreaterThan(1);
    });
  });

  it('surfaces a delete failure loudly and keeps the confirm dialog open', async () => {
    const user = userEvent.setup();
    const deleteConversationRoute = vi.fn().mockRejectedValue(new ApiError('route is busy', 409));
    renderCrud({
      listConversationRoutes: vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 }),
      deleteConversationRoute,
    });

    await user.click(await screen.findByRole('button', { name: 'Delete route chat' }));
    await user.click(screen.getByRole('button', { name: 'Delete route' }));

    expect(await screen.findByText('route is busy')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete route' })).toBeInTheDocument();
  });

  it("does not leak a failed delete error into a different route's confirm", async () => {
    const user = userEvent.setup();
    const deleteConversationRoute = vi.fn().mockRejectedValue(new ApiError('route is busy', 409));
    renderCrud({
      listConversationRoutes: vi.fn().mockResolvedValue({
        items: [makeRoute({ route_name: 'alpha' }), makeRoute({ route_name: 'beta' })],
        total: 2,
      }),
      deleteConversationRoute,
    });

    // A delete on route alpha fails; the confirm keeps the error up.
    await user.click(await screen.findByRole('button', { name: 'Delete route alpha' }));
    await user.click(screen.getByRole('button', { name: 'Delete route' }));
    expect(await screen.findByText('route is busy')).toBeInTheDocument();

    // Cancel out, then open the delete confirm for a DIFFERENT route.
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByText(/drops the routing row/)).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Delete route beta' }));

    // The confirm reopened for beta carrying no stale error from alpha's attempt.
    expect(screen.getByText(/drops the routing row/)).toBeInTheDocument();
    expect(screen.queryByText('route is busy')).not.toBeInTheDocument();
  });

  it('cancels a pending delete without calling the API', async () => {
    const user = userEvent.setup();
    const deleteConversationRoute = vi.fn();
    renderCrud({
      listConversationRoutes: vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 }),
      deleteConversationRoute,
    });

    await user.click(await screen.findByRole('button', { name: 'Delete route chat' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByText(/drops the routing row/)).not.toBeInTheDocument();
    });
    expect(deleteConversationRoute).not.toHaveBeenCalled();
  });
});

describe('RoutesTable — write gating (projection ⊆ gate)', () => {
  it('withdraws create, edit, share and delete for a read-only projection', async () => {
    // A scoped, non-admin projection reaches no route write door, so every control that
    // could only 403 on submit is withdrawn — the read table itself stays visible.
    renderWithProviders(
      <PageWriteEnds>
        {(ends) => <RoutesTable listRef={createRef<HTMLDivElement>()} line={ends.line} />}
      </PageWriteEnds>,
      {
        client: {
          listConversationRoutes: vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 }),
        },
        projection: scopedProjection(),
      },
    );

    // The row (a read surface) renders…
    expect(await screen.findByRole('link', { name: 'Open route chat' })).toBeInTheDocument();
    // …but no write affordance is offered.
    expect(screen.queryByRole('button', { name: 'Create route' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit route chat' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share route chat' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete route chat' })).not.toBeInTheDocument();
  });

  it('offers create, edit and delete for a full (admin) projection', async () => {
    renderCrud({
      listConversationRoutes: vi.fn().mockResolvedValue({ items: [makeRoute()], total: 1 }),
    });

    expect(await screen.findByRole('button', { name: 'Edit route chat' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create route' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete route chat' })).toBeInTheDocument();
  });
});

describe('RoutesTable — the create grant', () => {
  const FIRST =
    'A route binds an inbound door — a channel medium or the authed API — to the agent or tool that answers it.';
  const INVITATION = 'Create one to start monitoring conversations.';
  const CREATE_LINE = 'Creating a conversation route is outside your access.';

  function renderAs(projection: MeProjection, items: ConversationRouteView[] = []) {
    renderWithProviders(
      <PageWriteEnds>
        {(ends) => <RoutesTable listRef={createRef<HTMLDivElement>()} line={ends.line} />}
      </PageWriteEnds>,
      {
        client: {
          listConversationRoutes: vi.fn().mockResolvedValue({ items, total: items.length }),
        },
        projection,
      },
    );
  }

  it('an empty table invites a caller who may create one', async () => {
    renderAs(fullProjection());
    expect(await screen.findByText('No conversation routes')).toBeInTheDocument();
    expect(await screen.findByText(`${FIRST} ${INVITATION}`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create route' })).toBeInTheDocument();
    expect(screen.queryByText(CREATE_LINE)).not.toBeInTheDocument();
  });

  it('an empty table invites no caller who may not, and says why', async () => {
    renderAs(scopedProjection());
    expect(await screen.findByText(CREATE_LINE)).toBeInTheDocument();
    expect(await screen.findByText('No conversation routes')).toBeInTheDocument();
    expect(screen.getByText(FIRST)).toBeInTheDocument();
  });

  it('says creating is outside the access over a table with rows too', async () => {
    renderAs(scopedProjection(), [makeRoute()]);
    expect(await screen.findByTestId('conversation-routes-table')).toBeInTheDocument();
    expect(await screen.findByText(CREATE_LINE)).toBeInTheDocument();
  });
});
