/**
 * The confirmations of a connection's acts: the disconnect, in its connector's words and with
 * what it takes away, over the one route both take; and the share that replaces another's.
 */
import type { ConnectionView, DisconnectResult, ListedConnector } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DisconnectDialog, ReplaceSharedDialog } from './connection-dialogs';
import { GENERIC_WORDS, signInWords } from './connection-words';
import { connection, connector, makeClient, renderWithProviders } from './test-utils';

const REVOKED: DisconnectResult = {
  connection_id: 'conn-1',
  vendor_revocation: 'revoked',
  vendor_status: 200,
};

describe.each([
  {
    words: GENERIC_WORDS,
    title: 'Disconnect alice@acme.example?',
    line: 'Without another account, your agents lose its tools.',
    act: 'Disconnect',
    pending: 'Disconnecting…',
    failed: 'disconnect',
  },
  {
    words: signInWords(['acme-agent']),
    title: 'Sign out of Acme Files?',
    line: 'This removes your sign-in and revokes its grant at the vendor where the vendor allows it.',
    act: 'Sign out',
    pending: 'Signing out…',
    failed: 'sign out',
  },
])('"$title"', ({ words, title, line, act, pending, failed }) => {
  function open(overrides: Parameters<typeof makeClient>[0]) {
    const end = { onDone: vi.fn(), onFailed: vi.fn() };
    const onClose = vi.fn();
    renderWithProviders(
      <DisconnectDialog
        connection={connection()}
        connector={connector()}
        service="Acme Files"
        words={words}
        end={end}
        onClose={onClose}
      />,
      { client: makeClient(overrides) },
    );
    return { dialog: screen.getByRole('dialog', { name: title }), end, onClose };
  }

  it('says what it removes, and reads its act in flight until the route answers', async () => {
    const answer = deferred<DisconnectResult>();
    const deleteConnection = vi.fn(() => answer.promise);
    const { dialog, end, onClose } = open({ deleteConnection });
    expect(within(dialog).getByText(line)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: act }));
    await waitFor(() => {
      expect(dialog).toHaveTextContent(pending);
    });
    expect(deleteConnection).toHaveBeenCalledExactlyOnceWith('conn-1');
    answer.resolve(REVOKED);
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(end.onDone).toHaveBeenCalledWith(REVOKED);
  });

  it('stays open on a refusal, named by its act', async () => {
    const refusal = new Error('the vendor is down');
    const { dialog, end, onClose } = open({
      deleteConnection: vi.fn().mockRejectedValue(refusal),
      failedReplyRoll: () => ({
        summary: null,
        recycle: {
          recycle: [],
          skipped: [],
          fresh: [],
          recycle_stopped: { kind: 'serve', name: 'serve-a', detail: 'timed out' },
        },
      }),
    });
    fireEvent.click(within(dialog).getByRole('button', { name: act }));
    expect(await within(dialog).findByText('the vendor is down')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('region', { name: `Worker recycle — ${failed}` }),
    ).toBeInTheDocument();
    expect(end.onFailed).toHaveBeenCalledWith({ id: 'conn-1', error: refusal });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("the disconnect's lines", () => {
  const REVOKE = 'Acme Files is told to revoke the grant where it allows it.';
  const TOOLS = 'Without another account, your agents lose its tools.';
  const SHARED = 'Everyone without another account, and whoever names it, loses it.';

  it.each<{
    of: string;
    record: Partial<ConnectionView>;
    held: ListedConnector | null;
    title: string;
    lines: string[];
  }>([
    {
      of: 'an OAuth record, its details by their labels',
      record: { details: { team: 'Red', region: 'eu' } },
      held: connector({ details_labels: [{ key: 'team', label: 'Team' }] }),
      title: 'Disconnect alice@acme.example?',
      lines: ['Team: Red', 'region: eu', TOOLS, REVOKE],
    },
    {
      of: 'a shared record of a key',
      record: { visibility: 'shared', kind: 'form' },
      held: connector(),
      title: 'Disconnect alice@acme.example?',
      lines: [TOOLS, SHARED],
    },
    {
      of: 'a record of a connector with no sub-services, its account not known',
      record: { account_identity: null },
      held: connector({ sub_services: [] }),
      title: 'Disconnect Acme Files?',
      lines: [REVOKE],
    },
    {
      of: 'a revoked record',
      record: { state: 'revoked', visibility: 'shared', details: { team: 'Red' } },
      held: connector(),
      title: 'Disconnect alice@acme.example?',
      lines: ['team: Red'],
    },
    {
      of: 'a record whose connector is not read',
      record: { visibility: 'shared' },
      held: null,
      title: 'Disconnect alice@acme.example?',
      lines: ['Everyone without another connection, and whoever names it, loses it.', REVOKE],
    },
  ])('are those of $of', ({ record, held, title, lines }) => {
    renderWithProviders(
      <DisconnectDialog
        connection={connection(record)}
        connector={held}
        service="Acme Files"
        words={GENERIC_WORDS}
        end={{ onDone: vi.fn(), onFailed: vi.fn() }}
        onClose={vi.fn()}
      />,
      { client: makeClient({}) },
    );
    const dialog = screen.getByRole('dialog', { name: title });
    expect(
      [...dialog.querySelectorAll('p')].map((line) => line.textContent).filter(Boolean),
    ).toEqual(lines);
  });
});

describe('the share that replaces a shared connection', () => {
  it('names whose it replaces and what they read, and shares yours', async () => {
    const shareConnection = vi.fn().mockResolvedValue(connection({ visibility: 'shared' }));
    const onClose = vi.fn();
    renderWithProviders(
      <ReplaceSharedDialog
        connection={connection()}
        noun={{ one: 'account', many: 'accounts' }}
        replaced={connection({
          connection_id: 'theirs',
          owner: 'u-other',
          owner_display_name: 'Bob',
          visibility: 'shared',
          account_identity: 'bob@acme.example',
        })}
        end={{ onDone: vi.fn(), onFailed: vi.fn() }}
        onClose={onClose}
      />,
      { client: makeClient({ shareConnection }) },
    );
    const dialog = screen.getByRole('dialog', { name: 'Replace the shared account?' });
    expect(
      within(dialog).getByText(
        'This replaces the shared account bob@acme.example, owned by Bob: it is revoked, and its owner reads why on their Connectors screen. Everyone without their own account switches to yours.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Share and replace' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(shareConnection).toHaveBeenCalledExactlyOnceWith('conn-1');
  });
});
