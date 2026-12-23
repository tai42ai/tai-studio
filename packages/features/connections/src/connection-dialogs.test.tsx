/**
 * The disconnect's confirmation, in its connector's words, over the one route both take.
 */
import type { DisconnectResult } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DisconnectDialog } from './connection-dialogs';
import { GENERIC_WORDS, signInWords } from './connection-words';
import { connection, makeClient, renderWithProviders } from './test-utils';

const REVOKED: DisconnectResult = {
  connection_id: 'conn-1',
  upstream_revoke_outcome: 'success',
  upstream_revoke_status: 200,
};

describe.each([
  {
    words: GENERIC_WORDS,
    title: 'Disconnect Acme Files?',
    line: 'This removes the connection and revokes its grant at the vendor where the vendor allows it.',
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
