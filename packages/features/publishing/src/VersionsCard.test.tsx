/** The versions card: its table by kind, its states, and what its owner's acts open and send. */
import {
  type ApiClient,
  ApiError,
  type MeLimits,
  type Publication,
  type PublicationVersion,
} from '@tai42/api-client';
import { FailedRefreshBoundary, useCapabilities, type WriteLineEnds } from '@tai42/studio-sdk';
import { cancelDialog, heldWrite } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  publication,
  publicationEntry,
  publicationVersion,
  publishingFacts,
  type RenderOptions,
  renderWithProviders,
  VIEWER,
} from './test-utils';
import { VersionsCard } from './VersionsCard';

const CREATED = publicationVersion({
  version: 1,
  is_live: false,
  preview_answers: false,
  preview_address: null,
  body: { files: null, source: null, preview: null },
});
const OLDER = publicationVersion({
  version: 2,
  is_live: false,
  body: { source: { kind: 'stored', stored: 'reports' } },
});
const LIVE = publicationVersion({ version: 3 });

function lineEnds() {
  return {
    opened: vi.fn<WriteLineEnds['opened']>(),
    failed: vi.fn<WriteLineEnds['failed']>(),
    noted: vi.fn<WriteLineEnds['noted']>(),
  };
}

function renderCard({
  versions = [CREATED, OLDER, LIVE],
  record = publication(),
  client = {},
  projection,
}: {
  readonly versions?: PublicationVersion[];
  readonly record?: Publication;
  readonly client?: Partial<ApiClient>;
  readonly projection?: RenderOptions['projection'];
} = {}) {
  const ends = lineEnds();
  const listPublicationVersions = vi.fn(() => Promise.resolve(versions));
  function Page() {
    const [left, setLeft] = useState(false);
    const { state } = useCapabilities();
    return (
      <FailedRefreshBoundary noun="publication">
        <button
          type="button"
          data-testid="leave"
          onClick={() => {
            setLeft(true);
          }}
        />
        <output>{state.status}</output>
        {left ? null : <VersionsCard publication={record} lineEnds={ends} />}
      </FailedRefreshBoundary>
    );
  }
  renderWithProviders(<Page />, {
    client: { listPublicationVersions, ...client },
    ...(projection === undefined ? {} : { projection }),
  });
  return { ends, listPublicationVersions };
}

const rowOf = (version: string) =>
  screen.findByRole('row', { name: new RegExp(String.raw`^${version}(?!\d)`) });

const openGoLive = async (version: string) => {
  const row = await rowOf(version);
  await userEvent.setup().click(await within(row).findByRole('button', { name: 'Go live…' }));
};

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('VersionsCard', () => {
  it('lists the versions newest first, with where each came from and its files', async () => {
    renderCard();
    const table = await screen.findByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Version', 'Written', 'What', 'Files', 'Actions']);
    const cells = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell'))
      .map(([version, , what, files]) => [version, what, files].map((cell) => cell?.textContent));
    expect(cells).toEqual([
      ['v3Live', 'Uploaded', '2 files, 640 B'],
      ['v2', 'Published from Storage: reports', '2 files, 640 B'],
      ['v1', 'Created', '—'],
    ]);
  });

  it('shows how each version of an app starts, and marks the test version', async () => {
    const app = { kind: 'app', start: 'node server.js', port: 8080 };
    renderCard({
      record: publication({ kind: 'app' }),
      versions: [
        publicationVersion({ version: 1, body: app }),
        publicationVersion({ version: 2, is_live: false, is_test: true, body: app }),
      ],
    });
    const row = await rowOf('v2');
    expect(screen.getByRole('columnheader', { name: 'Start' })).toBeInTheDocument();
    expect(row).toHaveTextContent('v2Test');
    expect(row).toHaveTextContent('node server.js, port 8080');
  });

  it('opens the preview of a version that answers in a new tab', async () => {
    renderCard();
    const preview = within(await rowOf('v2')).getByRole('link', { name: /Preview/ });
    expect(preview).toHaveAttribute('href', 'https://notes--a1b2c3d4.example.com/');
    expect(preview).toHaveAttribute('target', '_blank');
    expect(preview).toHaveAccessibleDescription('v2');
    expect(within(await rowOf('v1')).queryByRole('link')).toBeNull();
  });

  it('offers the go live on every version with files but the live one', async () => {
    renderCard();
    expect(
      await within(await rowOf('v2')).findByRole('button', { name: 'Go live…' }),
    ).toHaveAccessibleDescription('v2');
    expect(screen.getAllByRole('button', { name: 'Go live…' })).toHaveLength(1);
  });

  it.each([
    [
      'files',
      'Upload a file or folder, publish from Storage or from a session, or ask an agent to.',
    ],
    ['app', 'Publish a folder of a session as this app, or ask an agent to.'],
  ])('says how to publish first while a publication of %s has no files', async (kind, next) => {
    renderCard({ record: publication({ kind }), versions: [{ ...CREATED, is_live: true }] });
    const empty = await screen.findByText('Nothing published yet.');
    expect(empty.parentElement).toHaveTextContent(next);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows a failed read with its retry', async () => {
    const listPublicationVersions = vi
      .fn<ApiClient['listPublicationVersions']>()
      .mockRejectedValueOnce(new ApiError('the store is down', 500))
      .mockResolvedValue([LIVE]);
    renderCard({ client: { listPublicationVersions } });
    expect(await screen.findByRole('alert')).toHaveTextContent('the store is down');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });
});

describe("the owner's acts", () => {
  it('makes a version live once confirmed, and reads the versions again', async () => {
    const goLive = vi.fn<ApiClient['goLive']>().mockResolvedValue(publication());
    const { ends, listPublicationVersions } = renderCard({ client: { goLive } });
    await openGoLive('v2');
    expect(ends.opened).toHaveBeenCalledOnce();
    expect(goLive).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Make v2 live?' });
    await userEvent.setup().click(within(dialog).getByRole('button', { name: 'Go live' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(goLive).toHaveBeenCalledExactlyOnceWith('notes', { version: 2 });
    await waitFor(() => {
      expect(listPublicationVersions).toHaveBeenCalledTimes(2);
    });
  });

  it('keeps a refusal in the confirm while it is open, and reads the versions again', async () => {
    const goLive = vi.fn<ApiClient['goLive']>().mockRejectedValue(new ApiError('v2 is gone', 409));
    const { ends, listPublicationVersions } = renderCard({ client: { goLive } });
    await openGoLive('v2');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Go live' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('v2 is gone');
    expect(ends.failed).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(listPublicationVersions).toHaveBeenCalledTimes(2);
    });
  });

  it("tells the page's line a refusal that lands once the card is gone", async () => {
    let refuse: (reason: unknown) => void = () => undefined;
    const goLive = vi.fn<ApiClient['goLive']>(
      () =>
        new Promise((_resolve, reject) => {
          refuse = reject;
        }),
    );
    const { ends } = renderCard({ client: { goLive } });
    await openGoLive('v2');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Go live' }));
    await userEvent.setup({ pointerEventsCheck: 0 }).click(screen.getByTestId('leave'));
    const refusal = new ApiError('v2 is gone', 409);
    refuse(refusal);
    await waitFor(() => {
      expect(ends.failed).toHaveBeenCalledExactlyOnceWith({
        error: refusal,
        scope: 'go live',
        about: 'make v2 of publication notes live',
      });
    });
  });

  it("tells the page's line a publish refused once its dialog is closed", async () => {
    const user = userEvent.setup();
    const held = heldWrite();
    const { ends } = renderCard({
      client: {
        getPublishing: () => Promise.resolve(publishingFacts()),
        listPublications: () => Promise.resolve({ items: [publicationEntry()] }),
        getMyLimits: () => Promise.resolve({ publish_not_live: false } as MeLimits),
        publishVersion: held.write,
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Publish…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publish' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Stored file or folder' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Stored file or folder' }), 'big/');
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await cancelDialog(dialog);
    const error = new ApiError('the files are too large', 413);
    await held.refuse(error);
    await waitFor(() => {
      expect(ends.failed).toHaveBeenCalledExactlyOnceWith({
        error,
        scope: 'publish',
        about: 'publish notes',
      });
    });
  });

  it('opens the publish dialog for this publication', async () => {
    const never = () => new Promise<never>(() => undefined);
    renderCard({
      client: {
        getPublishing: never,
        listPublications: never,
        getMyLimits: never,
        getPublication: never,
      },
    });
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Publish…' }));
    expect(await screen.findByRole('dialog', { name: 'Publish' })).toBeInTheDocument();
    await userEvent.setup().keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it.each([
    ['someone else owns the publication', { record: publication({ owner: 'u-bob' }) }],
    ['their access only reads', { projection: VIEWER }],
  ])('are not offered where %s', async (_case, options) => {
    renderCard(options);
    const table = await screen.findByRole('table');
    expect(await screen.findByText('ready')).toBeInTheDocument();
    expect(within(table).getAllByRole('link', { name: /Preview/ })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Publish|Go live/ })).toBeNull();
  });
});
