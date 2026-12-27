/**
 * Behavioural tests for the trigger-links section: the table (a permanent row, the
 * non-empty-params Badge and its negative pins), the loud list-error surface, and
 * revoke behind a confirm dialog (cancel is a no-op, confirm calls the API +
 * invalidates, and a rejected revoke keeps the row and shows a loud error — the kill
 * switch never fails silently). Rendered with an admin projection so the write
 * controls are present.
 */
import { ApiError } from '@tai42/api-client';
import { cancelDialog, refocusWindow, unheldLineEnds } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  clickWhenInteractable,
  fullProjection,
  openSelect,
  renderWithProviders,
  scopedProjection,
  type StubApiClient,
  triggerLink,
} from './test-utils';
import { TopicVerifierForm } from './TopicVerifierForm';
import { TopicVerifiers } from './TopicVerifiers';
import { TriggerLinksList } from './TriggerLinksList';

describe('TriggerLinksList — table', () => {
  it('renders a permanent row and a params Badge only for a NON-empty tool_kwargs', async () => {
    const client: StubApiClient = {
      listTriggerLinks: vi.fn().mockResolvedValue({
        items: [
          triggerLink({ name: 'with-params', tool_kwargs: { priority: 'high' } }),
          triggerLink({ name: 'perma-empty', tool_kwargs: {} }),
          triggerLink({ name: 'perma-null', tool_kwargs: null }),
        ],
        total: 3,
      }),
    };
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client,
      projection: fullProjection(),
    });

    const withParams = (await screen.findByText('with-params')).closest('tr');
    // Every table is inside a `ScrollRegion`: a bare table on a 320 px page
    // widens the document instead of scrolling inside its own box.
    for (const table of document.querySelectorAll('table')) {
      expect(table.closest('.tai-scroll-region')).not.toBeNull();
    }
    expect(within(withParams as HTMLElement).getByText('params')).toBeInTheDocument();

    // `{}` and `null` both read as param-less — no Badge on those rows.
    const emptyRow = screen.getByText('perma-empty').closest('tr');
    const nullRow = screen.getByText('perma-null').closest('tr');
    expect(within(emptyRow as HTMLElement).queryByText('params')).not.toBeInTheDocument();
    expect(within(nullRow as HTMLElement).queryByText('params')).not.toBeInTheDocument();

    // A null expiry renders as "Permanent".
    expect(within(emptyRow as HTMLElement).getByText('Permanent')).toBeInTheDocument();
    // The hash prefix is shown (never a raw token).
    expect(screen.getAllByText('abc123def456').length).toBeGreaterThan(0);
  });

  it('shows the owner under Runs as for a link stored with no runs_as', async () => {
    const client: StubApiClient = {
      listTriggerLinks: vi.fn().mockResolvedValue({
        items: [triggerLink({ name: 'plain-token', owner: 'deployment', runs_as: null })],
        total: 1,
      }),
    };
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client,
      projection: fullProjection(),
    });

    const row = (await screen.findByText('plain-token')).closest('tr');
    expect(within(row as HTMLElement).getAllByRole('cell')[2]).toHaveTextContent('deployment');
  });

  it("shows every row's execution key and trigger-auth door, never a blank", async () => {
    const client: StubApiClient = {
      listTriggerLinks: vi.fn().mockResolvedValue({
        items: [
          triggerLink({ name: 'plain-token' }),
          triggerLink({
            name: 'keyed-token',
            runs_as: 'svc-least-privilege',
            trigger_auth: 'token+api_key',
          }),
          triggerLink({
            name: 'signed',
            trigger_auth: 'verifier',
          }),
        ],
        total: 3,
      }),
    };
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client,
      projection: fullProjection(),
    });

    const plain = (await screen.findByText('plain-token')).closest('tr');
    expect(within(plain as HTMLElement).getByText('svc-events')).toBeInTheDocument();
    expect(within(plain as HTMLElement).getByText('QR token')).toBeInTheDocument();

    const keyed = screen.getByText('keyed-token').closest('tr');
    expect(within(keyed as HTMLElement).getByText('svc-least-privilege')).toBeInTheDocument();
    expect(within(keyed as HTMLElement).getByText('QR token + api key')).toBeInTheDocument();

    const signed = screen.getByText('signed').closest('tr');
    expect(within(signed as HTMLElement).getByText('Verifier-signed')).toBeInTheDocument();

    // By index, not by text: a swapped key/door pair still satisfies a text lookup.
    const plainCells = within(plain as HTMLElement).getAllByRole('cell');
    expect(plainCells[2]).toHaveTextContent('svc-events');
    expect(plainCells[3]).toHaveTextContent('QR token');

    // Headers, in order — a header/body mismatch would silently mislabel the table.
    const headers = within((plain as HTMLElement).closest('table') as HTMLElement).getAllByRole(
      'columnheader',
    );
    expect(headers.map((h) => h.textContent)).toEqual([
      'Name',
      'Topic',
      'Runs as',
      'Trigger auth',
      'Expiry',
      'Params',
      'Hash',
      'Visibility',
      '',
    ]);
  });

  it('renders a loud error state when the list query rejects', async () => {
    const client: StubApiClient = {
      listTriggerLinks: vi.fn().mockRejectedValue(new Error('boom: links failed')),
    };
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client,
      projection: fullProjection(),
    });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('boom: links failed');
  });

  it("keeps the links over a failed re-read, said on the screen's line", async () => {
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client: {
        listTriggerLinks: vi
          .fn()
          .mockResolvedValueOnce({ items: [triggerLink({ name: 'qr-door' })], total: 1 })
          .mockRejectedValue(new ApiError('links down', 502)),
      },
      projection: fullProjection(),
    });
    expect(await screen.findByText('qr-door')).toBeInTheDocument();
    refocusWindow();
    expect(await screen.findByText('Could not refresh hooks: links down')).toBeInTheDocument();
    expect(screen.getByText('qr-door')).toBeInTheDocument();
  });

  it('shows the empty state when there are no links', async () => {
    const client: StubApiClient = {
      listTriggerLinks: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client,
      projection: fullProjection(),
    });
    expect(await screen.findByText('No trigger links')).toBeInTheDocument();
  });
});

describe('TriggerLinksList — revoke', () => {
  it('does NOT revoke when the confirm dialog is cancelled; the row stays', async () => {
    const user = userEvent.setup({ delay: null });
    const deleteTriggerLink = vi.fn();
    const client: StubApiClient = {
      listTriggerLinks: vi.fn().mockResolvedValue({ items: [triggerLink()], total: 1 }),
      deleteTriggerLink,
    };
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(
      await screen.findByRole('button', { name: 'Revoke trigger link wall-poster' }),
    );
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(deleteTriggerLink).not.toHaveBeenCalled();
    expect(screen.getByText('wall-poster')).toBeInTheDocument();
  });

  it('revokes behind the confirm dialog and invalidates the list', async () => {
    const user = userEvent.setup({ delay: null });
    const listTriggerLinks = vi.fn().mockResolvedValue({ items: [triggerLink()], total: 1 });
    const deleteTriggerLink = vi.fn().mockResolvedValue({ removed: true, name: 'wall-poster' });
    const client: StubApiClient = { listTriggerLinks, deleteTriggerLink };
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(
      await screen.findByRole('button', { name: 'Revoke trigger link wall-poster' }),
    );
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Revoke link' }));

    await waitFor(() => {
      expect(deleteTriggerLink).toHaveBeenCalledWith('wall-poster');
    });
    // Invalidation refetches the list: the first call was the initial load.
    await waitFor(() => {
      expect(listTriggerLinks.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('keeps the row and shows a loud error when the revoke rejects', async () => {
    const user = userEvent.setup({ delay: null });
    const deleteTriggerLink = vi.fn().mockRejectedValue(new ApiError('unknown trigger link', 404));
    const client: StubApiClient = {
      listTriggerLinks: vi.fn().mockResolvedValue({ items: [triggerLink()], total: 1 }),
      deleteTriggerLink,
    };
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client,
      projection: fullProjection(),
    });

    await user.click(
      await screen.findByRole('button', { name: 'Revoke trigger link wall-poster' }),
    );
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialog).getByRole('button', { name: 'Revoke link' }));

    expect(await screen.findByText('unknown trigger link')).toBeInTheDocument();
    // The row survives a failed revoke.
    expect(screen.getByText('wall-poster')).toBeInTheDocument();
  });

  it("resets the mutation on open, so one row's failed revoke does not leak its error into the next row's dialog", async () => {
    const user = userEvent.setup({ delay: null });
    // The revoke fails for the first row; the second row never submits.
    const deleteTriggerLink = vi
      .fn()
      .mockRejectedValue(new ApiError('revoke of link-a forbidden', 403));
    const client: StubApiClient = {
      listTriggerLinks: vi.fn().mockResolvedValue({
        items: [triggerLink({ name: 'link-a' }), triggerLink({ name: 'link-b' })],
        total: 2,
      }),
      deleteTriggerLink,
    };
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client,
      projection: fullProjection(),
    });

    // Row A: open the confirm, revoke, and it fails loudly — the row survives.
    await user.click(await screen.findByRole('button', { name: 'Revoke trigger link link-a' }));
    const dialogA = await screen.findByRole('dialog');
    await clickWhenInteractable(user, within(dialogA).getByRole('button', { name: 'Revoke link' }));
    expect(await screen.findByText('revoke of link-a forbidden')).toBeInTheDocument();
    expect(screen.getByText('link-a')).toBeInTheDocument();

    // Cancel A's dialog.
    await cancelDialog(dialogA);

    // Row B: opening the confirm must reset the mutation — A's stale error must NOT
    // leak into the freshly-opened dialog before any action is taken.
    await user.click(screen.getByRole('button', { name: 'Revoke trigger link link-b' }));
    const dialogB = await screen.findByRole('dialog');
    expect(within(dialogB).queryByText('revoke of link-a forbidden')).not.toBeInTheDocument();
    expect(within(dialogB).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('TriggerLinksList — a verifier write on the same page', () => {
  /** The links' read: the first link's door, then the one the write leaves it with. */
  function doors(before: 'token' | 'out-of-service', after: 'token' | 'out-of-service') {
    const linksOf = (door: typeof before) => ({
      items: [triggerLink({ topic: 'events.created', trigger_auth: door })],
      total: 1,
    });
    return vi.fn().mockResolvedValueOnce(linksOf(before)).mockResolvedValue(linksOf(after));
  }

  it('binding a verifier reads the links again', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(
      <>
        <TriggerLinksList lineEnds={unheldLineEnds} />
        <TopicVerifierForm />
      </>,
      {
        client: {
          listTriggerLinks: doors('token', 'out-of-service'),
          listHooks: vi.fn().mockResolvedValue({ items: [], total: 0, topic_verifiers: {} }),
          listHookVerifiers: vi.fn().mockResolvedValue(['shared_secret']),
          setTopicVerifier: vi.fn().mockResolvedValue({}),
        },
        projection: fullProjection(),
      },
    );
    expect(await screen.findByText('QR token')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Topic'), 'events.created');
    await openSelect(user, 'Verifier');
    await user.click(await screen.findByRole('option', { name: 'shared_secret' }));
    await user.click(screen.getByRole('button', { name: 'Bind verifier' }));

    expect(await screen.findByText('Out of service')).toBeInTheDocument();
  });

  it('unbinding a verifier reads the links again', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(
      <>
        <TriggerLinksList lineEnds={unheldLineEnds} />
        <TopicVerifiers
          verifiers={{ 'events.created': { verifier: 'shared_secret', config: {} } }}
          lineEnds={unheldLineEnds}
        />
      </>,
      {
        client: {
          listTriggerLinks: doors('out-of-service', 'token'),
          deleteTopicVerifier: vi.fn().mockResolvedValue({}),
        },
        projection: fullProjection(),
      },
    );
    expect(await screen.findByText('Out of service')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unbind verifier from events.created' }));
    const dialog = await screen.findByRole('dialog');
    await clickWhenInteractable(
      user,
      within(dialog).getByRole('button', { name: 'Unbind verifier' }),
    );

    expect(await screen.findByText('QR token')).toBeInTheDocument();
  });
});

describe('TriggerLinksList — low-emphasis row destructive control', () => {
  it('wears the ghost style on the per-row Revoke, not filled danger', async () => {
    const client: StubApiClient = {
      listTriggerLinks: vi.fn().mockResolvedValue({
        items: [triggerLink({ name: 'link-a' })],
        total: 1,
      }),
    };
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client,
      projection: fullProjection(),
    });

    // The kill switch is a routine row action: low-emphasis in the table, with the danger
    // emphasis reserved for the confirm dialog's Revoke button.
    const rowRevoke = await screen.findByRole('button', { name: 'Revoke trigger link link-a' });
    expect(rowRevoke).toHaveClass('tai-btn-ghost');
    expect(rowRevoke).not.toHaveClass('tai-btn-danger');
  });
});

describe('TriggerLinksList — the create grant', () => {
  const INVITATION =
    'Create a trigger link to fire a hook topic from a scannable QR or shared URL.';
  const CREATE_LINE = 'Creating a trigger link is outside your access.';

  function renderLinks(items: ReturnType<typeof triggerLink>[], mayCreate: boolean) {
    renderWithProviders(<TriggerLinksList lineEnds={unheldLineEnds} />, {
      client: { listTriggerLinks: vi.fn().mockResolvedValue({ items, total: items.length }) },
      projection: scopedProjection({
        routes: [
          { path: '/api/hooks/trigger-links', methods: mayCreate ? ['GET', 'POST'] : ['GET'] },
        ],
      }),
    });
  }

  it('an empty list invites a caller who may create one', async () => {
    renderLinks([], true);
    expect(await screen.findByText('No trigger links')).toBeInTheDocument();
    expect(screen.getByText(INVITATION)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create trigger link' })).toBeInTheDocument();
    expect(screen.queryByText(CREATE_LINE)).not.toBeInTheDocument();
  });

  it('an empty list invites no caller who may not, and says why', async () => {
    renderLinks([], false);
    expect(await screen.findByText('No trigger links')).toBeInTheDocument();
    expect(screen.queryByText(INVITATION)).not.toBeInTheDocument();
    expect(screen.getByText(CREATE_LINE)).toBeInTheDocument();
  });

  it('says creating is outside the access over a list with links too', async () => {
    renderLinks([triggerLink()], false);
    expect(await screen.findByText('wall-poster')).toBeInTheDocument();
    expect(screen.getByText(CREATE_LINE)).toBeInTheDocument();
  });
});
