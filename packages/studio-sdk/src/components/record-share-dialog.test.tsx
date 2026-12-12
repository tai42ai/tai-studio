import type { ApiClient } from '@tai42/api-client';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithRefusalReaders } from '../test-listing-refusals';
import {
  RecordShareDialog,
  type RecordShareDialogProps,
  shareRefusalLine,
} from './record-share-dialog';

function renderDialog(
  overrides: Partial<RecordShareDialogProps> = {},
  client: Partial<ApiClient> = {},
) {
  const api = {
    listPrincipals: vi.fn(() => Promise.resolve([{ user_id: 'u-alice', display_name: 'Alice' }])),
    shareRecord: vi.fn(() => Promise.resolve({})),
    unshareRecord: vi.fn(() => Promise.resolve({})),
    ...client,
  };
  const props: RecordShareDialogProps = {
    kind: 'schedule',
    name: 'nightly',
    sharedWith: null,
    onLanded: vi.fn(() => Promise.resolve()),
    onFailed: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  renderWithRefusalReaders(<RecordShareDialog {...props} />, api as Partial<ApiClient>);
  return { props, api };
}

describe('RecordShareDialog', () => {
  it('carries the shared sentence alone where the kind has no lead', () => {
    renderDialog();
    expect(screen.getByRole('dialog', { name: 'Share nightly' })).toHaveAccessibleDescription(
      'Your sessions, files and connections are never shared.',
    );
  });

  it("offers the deployment's principals it reads to pick from", async () => {
    const { api } = renderDialog();
    await waitFor(() => {
      expect(api.listPrincipals).toHaveBeenCalledTimes(1);
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: 'Named people' }));
    await user.click(await screen.findByRole('combobox', { name: 'Add a person' }));
    expect(await screen.findByRole('option', { name: 'Alice (u-alice)' })).toBeInTheDocument();
  });

  it("shares the record with everyone through its kind's share act, reloads, then closes", async () => {
    const { props, api } = renderDialog();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(props.onClose).toHaveBeenCalledTimes(1);
    });
    expect(api.shareRecord).toHaveBeenCalledWith('schedule', 'nightly', '*');
    expect(props.onLanded).toHaveBeenCalledTimes(1);
  });

  it('keeps a refused share open with the route text', async () => {
    const { props } = renderDialog(
      {},
      {
        shareRecord: vi.fn(() =>
          Promise.reject(new Error('file docs/a.md is named by the deployment')),
        ),
      },
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Share' }));
    expect(
      await screen.findByText(/file docs\/a\.md is named by the deployment/),
    ).toBeInTheDocument();
    expect(props.onLanded).not.toHaveBeenCalled();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('tells the host a refused write, for its seat once the dialog is gone', async () => {
    const refusal = new Error('the share store is unavailable');
    const { props } = renderDialog({}, { shareRecord: vi.fn(() => Promise.reject(refusal)) });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(props.onFailed).toHaveBeenCalledExactlyOnceWith({ write: 'share', error: refusal });
    });
  });

  it("unshares a shared record through its kind's unshare act and closes", async () => {
    const { props, api } = renderDialog({ kind: 'agent', name: 'writer', sharedWith: '*' });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Unshare' }));
    await waitFor(() => {
      expect(props.onClose).toHaveBeenCalledTimes(1);
    });
    expect(api.unshareRecord).toHaveBeenCalledWith('agent', 'writer');
  });
});

describe('shareRefusalLine', () => {
  it('names the refused write and the record on the page line', () => {
    const error = new Error('denied');
    expect(shareRefusalLine({ write: 'unshare', error }, 'schedule nightly')).toEqual({
      error,
      scope: 'unshare',
      about: 'unshare schedule nightly',
    });
  });
});
