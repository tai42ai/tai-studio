/** Publish… on a stored file and on a folder: the dialog it opens and the publish it sends. */
import { ApiError } from '@tai42/api-client';
import { cancelDialog, heldWrite } from '@tai42/test-support';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { StoragePage } from './StoragePage';
import { renderWithProviders, storedFile } from './test-utils';

const ID = 'site/index.html';

const PUBLISHED = {
  version: 1,
  created_at: '2026-01-01T00:00:00Z',
  body: {
    kind: 'files',
    files: { count: 1, bytes: 1 },
    source: { kind: 'stored', stored: ID },
  },
  is_live: true,
  is_test: false,
  preview_answers: false,
  preview_address: null,
  address: 'https://alice-notes.example.com',
};

function renderStorage(
  id: string | undefined,
  publishVersion = vi.fn().mockResolvedValue(PUBLISHED),
) {
  const listPublications = vi.fn().mockResolvedValue({ items: [] });
  renderWithProviders(<StoragePage search={id === undefined ? {} : { id }} />, {
    client: {
      getStorageInfo: vi.fn().mockResolvedValue({
        present: true,
        provider: 'LocalStorage',
        module: 'plugin.storage',
        surfaces: ['storage'],
      }),
      listStorageResources: vi.fn().mockResolvedValue({ resources: [storedFile(ID)] }),
      readStorageResource: vi.fn().mockResolvedValue({
        kind: 'text',
        id: ID,
        content_type: 'text/html',
        size: 1,
        content: 'x',
      }),
      getPublishing: vi.fn().mockResolvedValue({
        domain: 'example.com',
        source: 'setting',
        scheme: 'https',
        platform_host: 'studio.example.com',
        kinds: [],
      }),
      listPublications,
      getMyLimits: vi.fn().mockResolvedValue({ publish_not_live: false }),
      publishVersion,
    },
  });
  return { publishVersion, listPublications };
}

const SOURCES = [
  ['a stored file', ID, ID],
  ['a folder', undefined, 'site'],
] as const;

describe('Storage — Publish…', () => {
  it.each(SOURCES)('publishes %s as a files publication', async (_name, id, stored) => {
    const user = userEvent.setup();
    const { publishVersion, listPublications } = renderStorage(id);

    await user.click(await screen.findByRole('button', { name: `Publish ${stored}` }));
    const dialog = await screen.findByRole('dialog', { name: `Publish ${stored}` });
    await user.type(await within(dialog).findByRole('textbox', { name: /^Name/ }), 'alice-notes');
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));

    expect(await within(dialog).findByText(/^Published v1 at/)).toBeInTheDocument();
    expect(publishVersion).toHaveBeenCalledExactlyOnceWith('alice-notes', {
      stored,
      kind: 'files',
    });
    expect(listPublications).toHaveBeenCalledTimes(2);

    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each(SOURCES)(
    'says on the page that %s was refused once its dialog is closed',
    async (_name, id, stored) => {
      const user = userEvent.setup();
      const held = heldWrite();
      renderStorage(id, held.write);

      await user.click(await screen.findByRole('button', { name: `Publish ${stored}` }));
      const dialog = await screen.findByRole('dialog', { name: `Publish ${stored}` });
      await user.type(await within(dialog).findByRole('textbox', { name: /^Name/ }), 'alice-notes');
      await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
      await cancelDialog(dialog);
      await held.refuse(new ApiError('the files are too large', 413));
      expect(
        await screen.findByText('Could not publish alice-notes: the files are too large'),
      ).toBeVisible();
    },
  );
});
