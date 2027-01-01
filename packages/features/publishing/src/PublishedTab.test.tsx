/** The Published tab: its states, its filters, who may make a publication, and its dialogs. */
import { type ApiClient, ApiError, type MeLimits } from '@tai42/api-client';
import { FailedRefreshBoundary, type RouteSearch } from '@tai42/studio-sdk';
import { cancelDialog, heldWrite, refocusWindow } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PublishedTab } from './PublishedTab';
import {
  EDITOR,
  publication,
  publicationEntry,
  publishingFacts,
  renderWithProviders,
  VIEWER,
} from './test-utils';

const NO_GRANT = 'Publishing is outside your access — it needs write access to publications.';
const ROWS = [
  publicationEntry(),
  publicationEntry({ name: 'board', kind: 'app', app_state: 'up' }),
  publicationEntry({ name: 'desk', kind: 'chat', files: null }),
];

function renderTab({
  client = {},
  search = {},
  projection = EDITOR,
}: {
  readonly client?: Partial<ApiClient>;
  readonly search?: RouteSearch<'publishing'>;
  readonly projection?: typeof EDITOR;
} = {}) {
  const writeEnds = { opened: vi.fn(), failed: vi.fn(), noted: vi.fn() };
  const rendered = renderWithProviders(
    <FailedRefreshBoundary noun="publications">
      <PublishedTab search={search} writeEnds={writeEnds} />
    </FailedRefreshBoundary>,
    {
      client: {
        listPublications: () => Promise.resolve({ items: ROWS }),
        getPublishing: () => Promise.resolve(publishingFacts()),
        ...client,
      },
      projection,
    },
  );
  return { ...rendered, writeEnds };
}

const shownNames = () =>
  screen.getAllByRole('link', { name: /^Open publication / }).map((link) => link.textContent);
const searchBox = () => screen.findByRole('searchbox', { name: 'Search publications by name' });

afterEach(() => {
  globalThis.sessionStorage.clear();
});

describe('PublishedTab — its states', () => {
  it('is a skeleton while the list is read', () => {
    renderTab({ client: { listPublications: () => new Promise(() => undefined) } });
    expect(screen.getByTestId('publications-loading')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('is the off note alone, in the server’s words, while publishing is off', async () => {
    const text = 'publishing requires TAI_PUBLIC_BASE_URL to be set';
    const off = () => Promise.reject(new ApiError(text, 501, 'publishing-not-configured'));
    renderTab({ client: { listPublications: off, getPublishing: off } });
    expect(await screen.findByText('Publishing is not configured')).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('is the off note alone where only the publishing facts say so, the list still held', async () => {
    const text = 'publishing requires TAI_PUBLIC_BASE_URL to be set';
    const off = () => Promise.reject(new ApiError(text, 501, 'publishing-not-configured'));
    renderTab({ client: { getPublishing: off } });
    expect(await screen.findByText('Publishing is not configured')).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('shows a failed read with Retry', async () => {
    const user = userEvent.setup();
    const listPublications = vi
      .fn<ApiClient['listPublications']>()
      .mockRejectedValueOnce(new ApiError('store down', 503))
      .mockResolvedValue({ items: ROWS });
    renderTab({ client: { listPublications } });
    expect(await screen.findByRole('alert')).toHaveTextContent('store down');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Open publication notes' })).toBeVisible();
  });

  it('says how to make the first one', async () => {
    renderTab({ client: { listPublications: () => Promise.resolve({ items: [] }) } });
    expect(await screen.findByText('No publications yet.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Upload a file or folder, publish one from Storage or from a session, or create a publication here and publish into it later.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(await screen.findByRole('button', { name: 'Publish…' })).toBeInTheDocument();
  });

  it('draws the line in place of both controls for a caller who may not write', async () => {
    renderTab({ projection: VIEWER });
    expect(await screen.findByText(NO_GRANT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New publication…' })).toBeNull();
    expect(shownNames()).toEqual(['notes', 'board', 'desk']);
  });
});

describe('PublishedTab — a caller who may do one of the two', () => {
  it.each([
    ['/api/publications', 'New publication…', 'Publish…'],
    ['/api/publications/{name}/versions', 'Publish…', 'New publication…'],
  ])('with the write of %s alone, is offered "%s" alone', async (path, offered, withheld) => {
    const routes = [...VIEWER.routes, { path, methods: ['POST'] }];
    renderTab({ projection: { ...VIEWER, routes } });
    expect(await screen.findByRole('button', { name: offered })).toBeVisible();
    expect(screen.queryByRole('button', { name: withheld })).toBeNull();
    expect(screen.queryByText(NO_GRANT)).toBeNull();
  });
});

describe('PublishedTab — a list that cannot be read again', () => {
  it('keeps the rows under the failure, and reads again on Retry', async () => {
    const user = userEvent.setup();
    const listPublications = vi
      .fn<ApiClient['listPublications']>()
      .mockResolvedValueOnce({ items: ROWS })
      .mockRejectedValueOnce(new ApiError('store down', 503))
      .mockResolvedValue({ items: ROWS.slice(0, 1) });
    renderTab({ client: { listPublications } });
    expect(await screen.findByRole('link', { name: 'Open publication desk' })).toBeVisible();
    refocusWindow();
    expect(await screen.findByText('Could not refresh publications: store down')).toBeVisible();
    expect(shownNames()).toEqual(['notes', 'board', 'desk']);
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(shownNames()).toEqual(['notes']);
    });
    expect(screen.queryByText('Could not refresh publications: store down')).toBeNull();
  });
});

describe('PublishedTab — its filters', () => {
  it('labels each kind, a page kind by the deployment’s own label', async () => {
    const user = userEvent.setup();
    const { navigate } = renderTab();
    expect(await screen.findByRole('cell', { name: 'Chat' })).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Kind' }));
    expect((await screen.findAllByRole('option')).map((option) => option.textContent)).toEqual([
      'All kinds',
      'Files',
      'App',
      'Chat',
    ]);
    await user.click(screen.getByRole('option', { name: 'Chat' }));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('publishing', { kind: 'chat' });
  });

  it('drops the kind from the address on All kinds', async () => {
    const user = userEvent.setup();
    const { navigate } = renderTab({ search: { kind: 'app', q: 'boa' } });
    const kind = await screen.findByRole('combobox', { name: 'Kind' });
    expect(shownNames()).toEqual(['board']);
    await user.click(kind);
    await user.click(await screen.findByRole('option', { name: 'All kinds' }));
    expect(navigate).toHaveBeenCalledExactlyOnceWith('publishing', { kind: undefined, q: 'boa' });
  });

  it('narrows by name as it is typed, and writes the address on Enter', async () => {
    const user = userEvent.setup();
    const { navigate } = renderTab({ search: { kind: 'files' } });
    await user.type(await searchBox(), 'NOT');
    expect(shownNames()).toEqual(['notes']);
    expect(navigate).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      'publishing',
      { kind: 'files', q: 'NOT' },
      { replace: true },
    );
  });

  it('says that nothing matches and clears the filters', async () => {
    const user = userEvent.setup();
    const { navigate } = renderTab({ search: { q: 'absent' } });
    const nothing = await screen.findByText('No publications match these filters.');
    expect(nothing).toBeInTheDocument();
    const [clear] = screen.getAllByRole('button', { name: 'Clear filters' });
    if (clear === undefined) throw new Error('no Clear filters is drawn');
    await user.click(clear);
    expect(navigate).toHaveBeenCalledWith('publishing', {});
    expect(await searchBox()).toHaveValue('');
    expect(shownNames()).toEqual(['notes', 'board', 'desk']);
  });

  it('keeps the table where the page kinds cannot be read, and reads them again on Retry', async () => {
    const user = userEvent.setup();
    const getPublishing = vi
      .fn<ApiClient['getPublishing']>()
      .mockRejectedValueOnce(new ApiError('facts down', 503))
      .mockResolvedValue(publishingFacts());
    renderTab({ client: { getPublishing } });
    expect(await screen.findByText('facts down')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'chat' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('cell', { name: 'Chat' })).toBeInTheDocument();
  });
});

describe('PublishedTab — its dialogs', () => {
  it('goes to a new publication’s page', async () => {
    const user = userEvent.setup();
    const { navigate, writeEnds } = renderTab({
      client: { createPublication: () => Promise.resolve(publication({ name: 'journal' })) },
    });
    await user.click(await screen.findByRole('button', { name: 'New publication…' }));
    expect(writeEnds.opened).toHaveBeenCalledOnce();
    const dialog = screen.getByRole('dialog', { name: 'New publication' });
    await user.type(await within(dialog).findByRole('textbox', { name: 'Name' }), 'journal');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledExactlyOnceWith('publishing', { publication: 'journal' });
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays on the list when a create lands once its dialog is closed', async () => {
    const user = userEvent.setup();
    const held = heldWrite();
    const { navigate } = renderTab({ client: { createPublication: held.write } });
    await user.click(await screen.findByRole('button', { name: 'New publication…' }));
    const dialog = screen.getByRole('dialog');
    await user.type(await within(dialog).findByRole('textbox', { name: 'Name' }), 'journal');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    await cancelDialog(dialog);
    await held.land(publication({ name: 'journal' }));
    expect(navigate).not.toHaveBeenCalled();
    expect(shownNames()).toEqual(['notes', 'board', 'desk']);
  });

  it('tells the page a create refused once its dialog is closed, and goes nowhere', async () => {
    const user = userEvent.setup();
    let refuse: (error: unknown) => void = () => undefined;
    const { navigate, writeEnds } = renderTab({
      client: {
        createPublication: () =>
          new Promise((_resolve, reject) => {
            refuse = reject;
          }),
      },
    });
    await user.click(await screen.findByRole('button', { name: 'New publication…' }));
    const dialog = screen.getByRole('dialog');
    await user.type(await within(dialog).findByRole('textbox', { name: 'Name' }), 'journal');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    await cancelDialog(dialog);
    const error = new ApiError('store down', 503);
    refuse(error);
    await waitFor(() => {
      expect(writeEnds.failed).toHaveBeenCalledExactlyOnceWith({
        error,
        scope: 'create publication',
        about: 'create publication journal',
      });
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ['Rename…', 'Rename notes'],
    ['Delete…', 'Delete notes?'],
    ['Share…', /notes/],
  ])('opens the dialog of %s over the row, and closes it', async (item, title) => {
    const user = userEvent.setup();
    renderTab({
      client: {
        listPrincipals: () => Promise.resolve([]),
        getMyLimits: () => new Promise(() => undefined),
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Actions for notes' }));
    await user.click(await screen.findByRole('menuitem', { name: item }));
    const dialog = await screen.findByRole('dialog', { name: title });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(dialog).not.toBeInTheDocument();
    });
  });

  it('tells the page a publish refused once its dialog is closed', async () => {
    const user = userEvent.setup();
    const held = heldWrite();
    const { writeEnds } = renderTab({
      client: {
        getMyLimits: () => Promise.resolve({ publish_not_live: false } as MeLimits),
        publishVersion: held.write,
      },
    });
    await user.click(await screen.findByRole('button', { name: 'Publish…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publish' });
    await user.type(await within(dialog).findByRole('textbox', { name: 'Name' }), 'journal');
    await user.click(within(dialog).getByRole('radio', { name: 'Stored file or folder' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Stored file or folder' }), 'big/');
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await cancelDialog(dialog);
    const error = new ApiError('the files are too large', 413);
    await held.refuse(error);
    await waitFor(() => {
      expect(writeEnds.failed).toHaveBeenCalledExactlyOnceWith({
        error,
        scope: 'publish',
        about: 'publish journal',
      });
    });
  });

  it('opens the publish dialog with its source chosen there', async () => {
    const user = userEvent.setup();
    renderTab({ client: { getMyLimits: () => new Promise(() => undefined) } });
    await user.click(await screen.findByRole('button', { name: 'Publish…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publish' });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(dialog).not.toBeInTheDocument();
    });
  });
});
