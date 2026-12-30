/**
 * The stored files' ownership: each file row's visibility and Disabled badges, the
 * detail's badges, the owner's Share… and Delete (another person's file offers
 * neither), the Delete of a directory holding a file of the caller, and the share it
 * sends.
 */
import { ApiError } from '@tai42/api-client';
import { deferred } from '@tai42/studio-sdk/testing';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { StoragePage } from './StoragePage';
import {
  fullProjection,
  renderWithProviders,
  scopedProjection,
  storedFile,
  type StubApiClient,
} from './test-utils';

const INFO = {
  present: true,
  provider: 'LocalStorage',
  module: 'plugin.storage',
  surfaces: ['storage'],
};

const entry = (id: string) => ({
  kind: 'text' as const,
  id,
  content_type: 'text/plain',
  size: 1,
  content: 'x',
});

function renderStorage(client: StubApiClient, id?: string) {
  return renderWithProviders(<StoragePage search={id === undefined ? {} : { id }} />, {
    client: { getStorageInfo: vi.fn().mockResolvedValue(INFO), ...client },
    projection: fullProjection(),
    navigate: vi.fn(),
  });
}

const FILES = [
  storedFile('mine.md'),
  storedFile('theirs.md', { owner: 'u-other', shared_with: '*', enabled: false }),
];

describe('Storage — ownership', () => {
  it("badges each stored file's visibility and a disabled file", async () => {
    renderStorage({ listStorageResources: vi.fn().mockResolvedValue({ resources: FILES }) });

    const table = await screen.findByRole('table');
    const mine = within(table).getByText('mine.md').closest('tr');
    const theirs = within(table).getByText('theirs.md').closest('tr');
    expect(within(mine as HTMLElement).getByText('Private')).toBeInTheDocument();
    expect(within(theirs as HTMLElement).getByText('Shared')).toBeInTheDocument();
    expect(within(theirs as HTMLElement).getByText('Disabled')).toBeInTheDocument();
  });

  it("offers Share… and Delete on the caller's file and neither on another person's", async () => {
    const listStorageResources = vi.fn().mockResolvedValue({ resources: FILES });
    const readStorageResource = vi.fn((id: string) => Promise.resolve(entry(id)));
    const { unmount } = renderStorage({ listStorageResources, readStorageResource }, 'mine.md');

    const mine = await screen.findByRole('region', { name: 'mine.md' });
    expect(await within(mine).findByRole('button', { name: 'Share mine.md' })).toBeInTheDocument();
    expect(within(mine).getByRole('button', { name: 'Delete mine.md' })).toBeInTheDocument();
    unmount();

    renderStorage({ listStorageResources, readStorageResource }, 'theirs.md');
    const theirs = await screen.findByRole('region', { name: 'theirs.md' });
    expect(await within(theirs).findByText('Disabled')).toBeInTheDocument();
    expect(within(theirs).getByRole('button', { name: 'Download theirs.md' })).toBeInTheDocument();
    expect(
      within(theirs).queryByRole('button', { name: 'Share theirs.md' }),
    ).not.toBeInTheDocument();
    expect(
      within(theirs).queryByRole('button', { name: 'Delete theirs.md' }),
    ).not.toBeInTheDocument();
  });

  it('offers Delete on a directory holding a file of the caller, at any depth, and on no other', async () => {
    renderStorage({
      listStorageResources: vi.fn().mockResolvedValue({
        resources: [
          storedFile('mixed/deep/mine.md'),
          storedFile('mixed/theirs.md', { owner: 'u-other', shared_with: '*' }),
          storedFile('theirs/a.md', { owner: 'u-other', shared_with: '*' }),
        ],
      }),
    });

    const table = await screen.findByRole('table');
    expect(within(table).getByText('theirs')).toBeInTheDocument();
    expect(
      within(table).getByRole('button', { name: 'Delete files under mixed' }),
    ).toBeInTheDocument();
    expect(
      within(table).queryByRole('button', { name: 'Delete files under theirs' }),
    ).not.toBeInTheDocument();
  });

  it('offers an owner whose role only reads storage neither Share… nor Delete, on a file or a directory', async () => {
    renderWithProviders(<StoragePage search={{ id: 'docs/mine.md' }} />, {
      client: {
        getStorageInfo: vi.fn().mockResolvedValue(INFO),
        listStorageResources: vi
          .fn()
          .mockResolvedValue({ resources: [storedFile('docs/mine.md')] }),
        readStorageResource: vi.fn().mockResolvedValue(entry('docs/mine.md')),
      },
      projection: scopedProjection([
        ['GET', '/api/storage/resources'],
        ['GET', '/api/storage/entries/{resource_id:path}'],
        ['GET', '/api/storage/resources/{resource_id:path}/content'],
      ]),
    });

    const mine = await screen.findByRole('region', { name: 'docs/mine.md' });
    expect(
      await within(mine).findByRole('button', { name: 'Download docs/mine.md' }),
    ).toBeInTheDocument();
    expect(await within(mine).findByText('Private')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Share / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Delete / })).not.toBeInTheDocument();
  });

  it("offers no Delete while the stored files' read is unanswered", async () => {
    renderStorage(
      {
        listStorageResources: vi.fn(() => new Promise<never>(() => undefined)),
        readStorageResource: vi.fn((id: string) => Promise.resolve(entry(id))),
      },
      'theirs.md',
    );

    const detail = await screen.findByRole('region', { name: 'theirs.md' });
    expect(
      await within(detail).findByRole('button', { name: 'Download theirs.md' }),
    ).toBeInTheDocument();
    expect(
      within(detail).queryByRole('button', { name: 'Delete theirs.md' }),
    ).not.toBeInTheDocument();
  });

  it("offers no Delete where the stored files' read failed or holds no row of the file", async () => {
    const readStorageResource = vi.fn((id: string) => Promise.resolve(entry(id)));
    const { unmount } = renderStorage(
      {
        listStorageResources: vi.fn().mockRejectedValue(new ApiError('store down', 500)),
        readStorageResource,
      },
      'theirs.md',
    );
    const failed = await screen.findByRole('region', { name: 'theirs.md' });
    expect(await within(failed).findByRole('button', { name: 'Download theirs.md' })).toBeVisible();
    expect(within(failed).queryByRole('button', { name: 'Delete theirs.md' })).toBeNull();
    unmount();

    renderStorage(
      {
        listStorageResources: vi.fn().mockResolvedValue({ resources: [storedFile('mine.md')] }),
        readStorageResource,
      },
      'theirs.md',
    );
    const missing = await screen.findByRole('region', { name: 'theirs.md' });
    expect(
      await within(missing).findByRole('button', { name: 'Download theirs.md' }),
    ).toBeVisible();
    await waitFor(() => {
      expect(within(missing).queryByRole('button', { name: 'Delete theirs.md' })).toBeNull();
    });
  });

  it('shows a failed stored-files read with its Retry, which reads them again', async () => {
    const user = userEvent.setup();
    const listStorageResources = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('store down', 500))
      .mockResolvedValue({ resources: FILES });
    renderStorage({ listStorageResources });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('store down');
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('mine.md')).toBeInTheDocument();
  });

  it('shares a stored file with everyone, then reloads the files', async () => {
    const user = userEvent.setup();
    const shareFile = vi.fn().mockResolvedValue({});
    const listStorageResources = vi.fn().mockResolvedValue({ resources: [storedFile('mine.md')] });
    renderStorage(
      {
        listStorageResources,
        readStorageResource: vi.fn().mockResolvedValue(entry('mine.md')),
        shareFile,
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
      'mine.md',
    );

    await user.click(await screen.findByRole('button', { name: 'Share mine.md' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine.md' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));

    await waitFor(() => {
      expect(shareFile).toHaveBeenCalledWith('mine.md', { with: '*' });
    });
    await waitFor(() => {
      expect(listStorageResources).toHaveBeenCalledTimes(2);
    });
  });

  it('offers Unshare beside the error of a share that landed and answered an error', async () => {
    const user = userEvent.setup();
    let landed = false;
    renderStorage(
      {
        listStorageResources: vi.fn(() =>
          Promise.resolve({
            resources: [storedFile('mine.md', { shared_with: landed ? '*' : null })],
          }),
        ),
        readStorageResource: vi.fn().mockResolvedValue(entry('mine.md')),
        shareFile: vi.fn(() => {
          landed = true;
          return Promise.reject(new ApiError('the gateway timed out', 504));
        }),
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
      'mine.md',
    );

    await user.click(await screen.findByRole('button', { name: 'Share mine.md' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine.md' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));

    expect(await within(dialog).findByText(/the gateway timed out/)).toBeInTheDocument();
    expect(await within(dialog).findByRole('button', { name: 'Unshare' })).toBeInTheDocument();
  });

  it('unshares a shared stored file through its unshare act', async () => {
    const user = userEvent.setup();
    const unshareFile = vi.fn().mockResolvedValue({});
    renderStorage(
      {
        listStorageResources: vi
          .fn()
          .mockResolvedValue({ resources: [storedFile('mine.md', { shared_with: '*' })] }),
        readStorageResource: vi.fn().mockResolvedValue(entry('mine.md')),
        unshareFile,
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
      },
      'mine.md',
    );

    await user.click(await screen.findByRole('button', { name: 'Share mine.md' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine.md' });
    await user.click(within(dialog).getByRole('button', { name: 'Unshare' }));

    await waitFor(() => {
      expect(unshareFile).toHaveBeenCalledExactlyOnceWith('mine.md');
    });
  });
});

describe('Storage — a share refused after its dialog is gone', () => {
  it("a share cancelled then refused shows the refusal under the page's header", async () => {
    const refused = deferred<never>();
    renderStorage(
      {
        listStorageResources: vi.fn().mockResolvedValue({ resources: [storedFile('mine.md')] }),
        readStorageResource: vi.fn().mockResolvedValue(entry('mine.md')),
        listPrincipals: vi.fn().mockResolvedValue([]),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
        shareFile: vi.fn(() => refused.promise),
      },
      'mine.md',
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Share mine.md' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share mine.md' });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Share mine.md' })).toBeNull();

    refused.reject(new ApiError('sharing is off', 403));
    expect(
      await screen.findByText('Could not share file mine.md: sharing is off'),
    ).toBeInTheDocument();
  });
});
