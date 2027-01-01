/** The publish dialog on the Publishing screen: what it opens on, and the writes it makes. */
import type { ApiClient, MeLimits, PublishedVersion } from '@tai42/api-client';
import { myLimitsKey, publicationsListKey } from '@tai42/studio-sdk';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PublishHere } from './PublishHere';
import {
  publication,
  publicationEntry,
  publicationVersion,
  publishingFacts,
  renderWithProviders,
} from './test-utils';

function published(overrides: Partial<PublishedVersion> = {}): PublishedVersion {
  return {
    ...publicationVersion({ version: 3 }),
    address: 'https://notes.example.com',
    ...overrides,
  };
}

function renderPublish(client: Partial<ApiClient>, fixed?: string) {
  const onClose = vi.fn();
  const { queryClient } = renderWithProviders(
    <PublishHere
      {...(fixed === undefined ? {} : { publication: fixed })}
      onFailed={vi.fn()}
      onClose={onClose}
    />,
    {
      client: {
        getPublishing: () => Promise.resolve(publishingFacts()),
        listPublications: () => Promise.resolve({ items: [publicationEntry()] }),
        getMyLimits: () => Promise.resolve({ publish_not_live: true } as MeLimits),
        ...client,
      },
    },
  );
  return { onClose, queryClient };
}

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('PublishHere', () => {
  it('opens on a new publication with its source to choose', async () => {
    const { onClose } = renderPublish({});
    expect(await screen.findByRole('textbox', { name: 'Name' })).toBeInTheDocument();
    const dialog = screen.getByRole('dialog', { name: 'Publish' });
    expect(within(dialog).getByRole('button', { name: 'Choose files' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Stored file or folder' })).not.toBeChecked();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('publishes into the publication it is given and reads again what that changes', async () => {
    const user = userEvent.setup();
    const publishVersion = vi.fn<ApiClient['publishVersion']>(() => Promise.resolve(published()));
    const listPublications = vi.fn(() => Promise.resolve({ items: [publicationEntry()] }));
    const { queryClient } = renderPublish({ publishVersion, listPublications }, 'notes');
    expect(await screen.findByRole('textbox', { name: 'Publication' })).toHaveValue('notes');
    await user.click(screen.getByRole('radio', { name: 'Stored file or folder' }));
    await user.type(screen.getByRole('textbox', { name: 'Stored file or folder' }), 'reports/');
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(
      await screen.findByText('Published v3 at https://notes.example.com'),
    ).toBeInTheDocument();
    expect(publishVersion).toHaveBeenCalledExactlyOnceWith(
      'notes',
      expect.objectContaining({ stored: 'reports/' }),
    );
    expect(listPublications).toHaveBeenCalledTimes(2);
    expect(queryClient.getQueryState(publicationsListKey)?.isInvalidated).toBe(false);
    expect(queryClient.getQueryState(myLimitsKey)?.dataUpdateCount).toBe(2);
  });

  it('makes a version live that was published without going live', async () => {
    const user = userEvent.setup();
    const publishVersion = vi.fn<ApiClient['publishVersion']>(() =>
      Promise.resolve(published({ is_live: false })),
    );
    const goLive = vi.fn<ApiClient['goLive']>(() => Promise.resolve(publication()));
    renderPublish({ publishVersion, goLive }, 'notes');
    await user.click(await screen.findByRole('radio', { name: 'Stored file or folder' }));
    await user.type(screen.getByRole('textbox', { name: 'Stored file or folder' }), 'reports/');
    await user.click(screen.getByRole('checkbox', { name: 'Publish without going live' }));
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    await user.click(await screen.findByRole('button', { name: 'Go live' }));
    const confirm = await screen.findByRole('dialog', { name: 'Make v3 live?' });
    await user.click(within(confirm).getByRole('button', { name: 'Go live' }));
    await waitFor(() => {
      expect(goLive).toHaveBeenCalledExactlyOnceWith('notes', { version: 3 });
    });
    expect(publishVersion).toHaveBeenCalledExactlyOnceWith(
      'notes',
      expect.objectContaining({ live: false }),
    );
    expect(
      await screen.findByText('Published v3 at https://notes.example.com'),
    ).toBeInTheDocument();
  });

  it('says of an app that it is published from a session', async () => {
    const app = publicationEntry({ name: 'relay', kind: 'app', app_state: 'up' });
    renderPublish({ listPublications: () => Promise.resolve({ items: [app] }) }, 'relay');
    expect(
      await screen.findByText(
        'An app is published from a session: open the session and publish from its workspace.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();
  });
});
