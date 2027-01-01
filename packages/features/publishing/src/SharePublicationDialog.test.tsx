/** The share dialog over a publication: the acts it sends, what is read again, and its refusal. */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { publicationKey, publicationsListKey } from '@tai42/studio-sdk';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SharePublicationDialog } from './SharePublicationDialog';
import { publication, renderWithProviders } from './test-utils';

function renderShare(client: Partial<ApiClient>, sharedWith: '*' | null = null) {
  const ends = { onFailed: vi.fn(), onClose: vi.fn() };
  const { queryClient } = renderWithProviders(
    <SharePublicationDialog name="notes" sharedWith={sharedWith} {...ends} />,
    {
      client: {
        listPrincipals: () => Promise.resolve([]),
        getMyLimits: () =>
          Promise.resolve({ share_with_everyone: true } as Awaited<
            ReturnType<ApiClient['getMyLimits']>
          >),
        ...client,
      },
    },
  );
  const reads = [publicationsListKey, publicationKey('notes')];
  for (const key of reads) queryClient.setQueryData(key, {});
  const readAgain = () => reads.map((key) => queryClient.getQueryState(key)?.isInvalidated);
  return { ...ends, readAgain };
}

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('SharePublicationDialog', () => {
  it('shares the publication, then reads the list and the publication again', async () => {
    const user = userEvent.setup();
    const sharePublication = vi.fn<ApiClient['sharePublication']>(() =>
      Promise.resolve(publication()),
    );
    const { onClose, readAgain } = renderShare({ sharePublication });
    expect(await screen.findByRole('dialog', { name: 'Share notes' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(sharePublication).toHaveBeenCalledExactlyOnceWith('notes', { with: '*' });
    expect(readAgain()).toEqual([true, true]);
  });

  it('returns a shared publication to private', async () => {
    const user = userEvent.setup();
    const unsharePublication = vi.fn<ApiClient['unsharePublication']>(() =>
      Promise.resolve(publication()),
    );
    const { onClose, readAgain } = renderShare({ unsharePublication }, '*');
    await user.click(await screen.findByRole('button', { name: 'Unshare' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledOnce();
    });
    expect(unsharePublication).toHaveBeenCalledExactlyOnceWith('notes');
    expect(readAgain()).toEqual([true, true]);
  });

  it('stays open on a refusal and names the publication to the host', async () => {
    const user = userEvent.setup();
    const refused = new ApiError('the store is down', 503);
    const { onFailed, onClose } = renderShare({ sharePublication: () => Promise.reject(refused) });
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('the store is down');
    expect(onFailed).toHaveBeenCalledExactlyOnceWith({
      error: refused,
      scope: 'share',
      about: 'share publication notes',
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
