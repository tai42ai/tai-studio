/** The delete's confirm: what it says, sends and reads again, and where a refusal is told. */
import { type ApiClient, ApiConflictError } from '@tai42/api-client';
import { myLimitsKey, publicationKey, publicationsListKey } from '@tai42/studio-sdk';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DeletePublicationDialog } from './DeletePublicationDialog';
import { publicationVersionsKey } from './keys';
import { renderWithProviders } from './test-utils';

function renderDelete(deletePublication: ApiClient['deletePublication']) {
  const ends = { onDeleted: vi.fn(), onFailed: vi.fn(), onClose: vi.fn() };
  const { queryClient } = renderWithProviders(<DeletePublicationDialog name="notes" {...ends} />, {
    client: { deletePublication },
  });
  return { ...ends, queryClient };
}

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('DeletePublicationDialog', () => {
  it('says what goes with the publication, and keeps it on "Keep it"', async () => {
    const user = userEvent.setup();
    const deletePublication = vi.fn<ApiClient['deletePublication']>();
    const { onClose } = renderDelete(deletePublication);
    expect(await screen.findByRole('dialog', { name: 'Delete notes?' })).toHaveTextContent(
      "Its address stops answering; its versions and files are removed, and an app's sandboxes with them.",
    );
    await user.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(deletePublication).not.toHaveBeenCalled();
  });

  it('deletes it, drops its reads, and reads the list and the limits again', async () => {
    const user = userEvent.setup();
    const deletePublication = vi.fn<ApiClient['deletePublication']>(() =>
      Promise.resolve({ name: 'notes' }),
    );
    const { onDeleted, onFailed, onClose, queryClient } = renderDelete(deletePublication);
    const kept = [publicationsListKey, myLimitsKey, publicationKey('events')];
    const dropped = [publicationKey('notes'), publicationVersionsKey('notes')];
    for (const key of [...kept, ...dropped]) queryClient.setQueryData(key, {});
    await user.click(await screen.findByRole('button', { name: 'Delete publication' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(deletePublication).toHaveBeenCalledExactlyOnceWith('notes');
    expect(onDeleted).toHaveBeenCalledOnce();
    expect(onFailed).not.toHaveBeenCalled();
    expect(dropped.map((key) => queryClient.getQueryState(key))).toEqual([undefined, undefined]);
    expect(kept.map((key) => queryClient.getQueryState(key)?.isInvalidated)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('stays open on a refusal, with its text, and tells the host', async () => {
    const user = userEvent.setup();
    const text = 'a sandbox of this session is being created';
    const refused = new ApiConflictError(text, { error: text });
    const { onDeleted, onFailed, onClose } = renderDelete(() => Promise.reject(refused));
    await user.click(await screen.findByRole('button', { name: 'Delete publication' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(onFailed).toHaveBeenCalledExactlyOnceWith({
      error: refused,
      scope: 'delete publication',
      about: 'delete publication notes',
    });
    expect(onDeleted).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
