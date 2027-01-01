import type {
  MeLimits,
  Publication,
  PublicationEntry,
  PublicationListing,
  PublishedVersion,
  PublishingFacts,
} from '@tai42/api-client';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { projectionReaching, writeSession } from '../../hooks/test-write-session';
import { renderWithNavigation } from '../test-named-list-utils';
import { stubQuery } from '../test-picker-reads';
import { PublishDialog } from './publish-dialog';
import type { PublishDialogProps } from './publish-dialog-props';

function entry(overrides: Partial<PublicationEntry> = {}): PublicationEntry {
  return {
    name: 'notes',
    kind: 'files',
    owner: 'u-test',
    owner_display_name: 'Alice',
    visibility: 'private',
    shared_with: null,
    enabled: true,
    address: 'https://notes.example.com',
    domain: null,
    live_version: 2,
    files: { count: 2, bytes: 640 },
    test_version: null,
    app_state: null,
    ...overrides,
  };
}

const NOTES = entry();
const RELAY = entry({ name: 'relay', kind: 'app', app_state: 'up' });
const PAGE = entry({ name: 'talk', kind: 'chat', files: null });
const FOREIGN = entry({ name: 'foreign', owner: 'u-other' });

const NOT_LIVE_SWITCH = { name: 'Publish without going live' };
const APP_LINE =
  "The app gets this agent's image and declared packages, and the folder at the same path as here; packages installed by hand in this session are not carried. The folder is replaced at every new version: an app keeps its data outside it, in /workspace/data or in its home, and nothing it keeps there is in a backup.";

function publishedVersion(overrides: Partial<PublishedVersion> = {}): PublishedVersion {
  return {
    address: 'https://notes.example.com',
    body: {
      kind: 'files',
      store: 'k3m9x2p7',
      preview: 'a1b2c3d4',
      files: { count: 1, bytes: 5 },
      source: { kind: 'upload' },
      environment: null,
      start: null,
      port: null,
    },
    created_at: '2026-12-01T10:00:00Z',
    is_live: true,
    is_test: false,
    preview_address: 'https://notes--a1b2c3d4.example.com',
    preview_answers: true,
    version: 3,
    ...overrides,
  };
}

const LIVE_APP = {
  name: 'relay',
  live: { version: 2, body: { kind: 'app', start: 'npm start', port: 3000 } },
} as unknown as Publication;

const facts = (publish_not_live: boolean) => ({
  publishing: stubQuery({ data: { domain: 'example.com' } as unknown as PublishingFacts }),
  publications: stubQuery<PublicationListing>({ data: { items: [NOTES, RELAY, PAGE, FOREIGN] } }),
  limits: stubQuery({ data: { publish_not_live } as unknown as MeLimits }),
});

function renderDialog(overrides: Partial<PublishDialogProps> = {}, { mayHoldBack = false } = {}) {
  const props = {
    title: 'Publish',
    source: { kind: 'choose' },
    ...facts(mayHoldBack),
    usePublication: () => stubQuery({ data: LIVE_APP }),
    publish: vi.fn<PublishDialogProps['publish']>(() => Promise.resolve(publishedVersion())),
    goLive: vi.fn<PublishDialogProps['goLive']>(() => Promise.resolve()),
    onLanded: vi.fn<PublishDialogProps['onLanded']>(() => Promise.resolve()),
    onFailed: vi.fn<PublishDialogProps['onFailed']>(),
    onClose: vi.fn<() => void>(),
    ...overrides,
  } satisfies PublishDialogProps;
  const Session = writeSession({}, { projection: projectionReaching() });
  renderWithNavigation(
    <Session>
      <PublishDialog {...props} />
    </Session>,
  );
  return { props, user: userEvent.setup({ applyAccept: false }) };
}

type User = ReturnType<typeof userEvent.setup>;

const publishButton = () => screen.getByRole('button', { name: 'Publish' });
const kindField = () => screen.getByRole('textbox', { name: 'Kind' });

async function choosePublication(user: User, name: string): Promise<void> {
  // The caller's own publications are told once the session's projection is read.
  await waitFor(() => {
    expect(screen.getByRole('combobox', { name: /Publication/ })).toBeEnabled();
  });
  await user.click(screen.getByRole('combobox', { name: /Publication/ }));
  await user.click(await screen.findByRole('option', { name }));
}

function fileInput(): HTMLInputElement {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) throw new Error('no file input is drawn');
  return input;
}

/** A picked file; a browser gives one picked by itself an empty folder path, which jsdom leaves out. */
function picked(name: string, text: string, folderPath = ''): File {
  return Object.defineProperty(new File([text], name), 'webkitRelativePath', { value: folderPath });
}

describe('PublishDialog — the publication', () => {
  it("offers a new one first, then the caller's own of the kinds that take content", async () => {
    const { user } = renderDialog();
    await waitFor(async () => {
      await user.click(screen.getByRole('combobox', { name: /Publication/ }));
      expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
        'New publication…',
        'notes',
        'relay',
      ]);
    });
  });

  it('asks a new one for its name, under the publish domain, and its kind', () => {
    renderDialog();
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription(
      'Lower-case letters, digits and hyphens, at most 53. The address becomes <name>.example.com.',
    );
    const kinds = screen.getByRole('group', { name: 'Kind' });
    expect(within(kinds).getByRole('radio', { name: 'Files' })).toBeChecked();
    expect(within(kinds).getByRole('radio', { name: 'App' })).not.toBeChecked();
  });

  it('shows the kind of one that is there, and takes no change of it', async () => {
    const { user } = renderDialog();
    await choosePublication(user, 'notes');
    expect(kindField()).toHaveValue('Files');
    expect(kindField()).toHaveAttribute('readonly');
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
  });

  it('shows the one its opener fixes, and takes no change of it', () => {
    renderDialog({ publication: 'notes' });
    const field = screen.getByRole('textbox', { name: 'Publication' });
    expect(field).toHaveValue('notes');
    expect(field).toHaveAttribute('readonly');
    expect(kindField()).toHaveValue('Files');
  });

  it('says so where the one its opener fixes is there no more', () => {
    renderDialog({ publication: 'gone' });
    expect(screen.getByRole('alert')).toHaveTextContent('There is no publication gone.');
    expect(publishButton()).toBeDisabled();
  });
});

describe('PublishDialog — the source', () => {
  it('publishes picked files under a new name', async () => {
    const { props, user } = renderDialog();
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'fresh');
    expect(publishButton()).toBeDisabled();
    const files = [picked('a.html', 'hello'), picked('b.css', 'abc')];
    await user.click(screen.getByRole('button', { name: 'Choose files' }));
    expect(fileInput()).not.toHaveAttribute('webkitdirectory');
    await user.upload(fileInput(), files);
    expect(screen.getByText('2 files, 8 B')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'a.html',
      'b.css',
    ]);
    await user.click(publishButton());
    expect(props.publish).toHaveBeenCalledWith('fresh', {
      kind: 'files',
      files: [
        { path: 'a.html', content: files[0] },
        { path: 'b.css', content: files[1] },
      ],
    });
  });

  it("publishes what a picked folder holds, its own name cut, in the last pick's place", async () => {
    const { props, user } = renderDialog({ publication: 'notes' });
    await user.upload(fileInput(), picked('old.html', 'old'));
    await user.click(screen.getByRole('button', { name: 'Choose a folder' }));
    expect(fileInput()).toHaveAttribute('webkitdirectory');
    const page = picked('index.html', 'hello', 'site/index.html');
    const style = picked('main.css', 'abc', 'site/css/main.css');
    await user.upload(fileInput(), [page, style]);
    await user.click(publishButton());
    expect(props.publish).toHaveBeenCalledWith('notes', {
      files: [
        { path: 'index.html', content: page },
        { path: 'css/main.css', content: style },
      ],
    });
  });

  it('publishes a stored file or folder named in the dialog', async () => {
    const { props, user } = renderDialog({ publication: 'notes' });
    await user.click(screen.getByRole('radio', { name: 'Stored file or folder' }));
    const field = screen.getByRole('textbox', { name: 'Stored file or folder' });
    expect(field).toHaveAccessibleDescription(
      'A file or folder of Storage you can read. The files are copied; later changes to them are not published.',
    );
    await user.type(field, 'notes/a.md');
    await user.click(publishButton());
    expect(props.publish).toHaveBeenCalledWith('notes', { stored: 'notes/a.md' });
  });

  it('publishes the stored file its opener fixes, as files', async () => {
    const { props, user } = renderDialog({ source: { kind: 'stored', stored: 'notes/' } });
    expect(kindField()).toHaveValue('Files');
    expect(screen.queryByRole('group', { name: 'Source' })).toBeNull();
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'fresh');
    await user.click(publishButton());
    expect(props.publish).toHaveBeenCalledWith('fresh', { kind: 'files', stored: 'notes/' });
  });

  it('sends an app to a session where none is its source', async () => {
    const { user } = renderDialog({}, { mayHoldBack: true });
    await user.click(screen.getByRole('radio', { name: 'App' }));
    expect(
      screen.getByText(
        'An app is published from a session: open the session and publish from its workspace.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Source' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(publishButton()).toBeDisabled();
  });
});

describe('PublishDialog — from a session', () => {
  const source = { kind: 'session', session: 'ses-1', path: '' } as const;

  it("publishes a path of the session's workspace, empty at its root", async () => {
    const { props, user } = renderDialog({ source, publication: 'notes' });
    const path = screen.getByRole('textbox', { name: 'Path' });
    expect(path).toHaveAccessibleDescription(
      'A folder or a file of your work in the workspace; the workspace itself is never published.',
    );
    expect(publishButton()).toBeDisabled();
    await user.type(path, 'site');
    await user.click(publishButton());
    expect(props.publish).toHaveBeenCalledWith('notes', { session: 'ses-1', path: 'site' });
  });

  it('asks a new app for its start command and port', async () => {
    const { props, user } = renderDialog({ source: { ...source, path: 'relay' } });
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'fresh');
    await user.click(screen.getByRole('radio', { name: 'App' }));
    expect(screen.getByRole('textbox', { name: 'Path' })).toHaveAccessibleDescription(
      'A folder of the workspace, not one file.',
    );
    expect(screen.getByText(APP_LINE)).toBeInTheDocument();
    expect(publishButton()).toHaveAttribute('aria-disabled', 'true');
    await user.type(screen.getByRole('textbox', { name: 'Start command' }), 'npm start');
    await user.type(screen.getByRole('spinbutton', { name: 'Port' }), '3000');
    await user.click(publishButton());
    expect(props.publish).toHaveBeenCalledWith('fresh', {
      kind: 'app',
      session: 'ses-1',
      path: 'relay',
      start: 'npm start',
      port: 3000,
    });
  });

  it("fills an app's fields from its live version, and sends the ones changed", async () => {
    const { props, user } = renderDialog({
      source: { ...source, path: 'relay' },
      publication: 'relay',
    });
    expect(screen.getByRole('textbox', { name: 'Start command' })).toHaveValue('npm start');
    const port = screen.getByRole('spinbutton', { name: 'Port' });
    expect(port).toHaveValue(3000);
    await user.clear(port);
    expect(publishButton()).toHaveAttribute('aria-disabled', 'true');
    await user.type(port, '4000');
    await user.click(publishButton());
    expect(props.publish).toHaveBeenCalledWith('relay', {
      session: 'ses-1',
      path: 'relay',
      port: 4000,
    });
  });

  it('holds the publish while the live version is not read', () => {
    renderDialog({
      source: { ...source, path: 'relay' },
      publication: 'relay',
      usePublication: () => stubQuery<Publication>({ isError: true, error: new Error('no read') }),
    });
    expect(screen.getByRole('alert')).toHaveTextContent('no read');
    expect(publishButton()).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('PublishDialog — without going live', () => {
  const stored = { source: { kind: 'stored', stored: 'a.html' }, publication: 'notes' } as const;

  it('offers it where the limits grant it alone', () => {
    renderDialog(stored);
    expect(screen.queryByRole('checkbox', NOT_LIVE_SWITCH)).toBeNull();
  });

  it('publishes not live, then goes live on a confirm', async () => {
    const { props, user } = renderDialog(
      {
        ...stored,
        publish: vi.fn(() => Promise.resolve(publishedVersion({ is_live: false }))),
      },
      { mayHoldBack: true },
    );
    const box = screen.getByRole('checkbox', NOT_LIVE_SWITCH);
    expect(box).toHaveAccessibleDescription(
      'Visitors keep the current version. You get a preview link; make it live when it is right.',
    );
    await user.click(box);
    await user.click(publishButton());
    expect(props.publish).toHaveBeenCalledWith('notes', { stored: 'a.html', live: false });
    expect(await screen.findByText('Published v3, not live')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Preview/ })).toHaveAttribute(
      'href',
      'https://notes--a1b2c3d4.example.com/',
    );
    expect(screen.queryByRole('link', { name: /Open/ })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Go live' }));
    const confirm = screen.getByRole('dialog', { name: 'Make v3 live?' });
    await user.click(within(confirm).getByRole('button', { name: 'Go live' }));
    expect(
      await screen.findByText('Published v3 at https://notes.example.com'),
    ).toBeInTheDocument();
    expect(props.goLive).toHaveBeenCalledWith('notes', 3);
    expect(props.onLanded).toHaveBeenCalledTimes(2);
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it("says that a new test copy of an app replaces the one there, and drops it once it's live", async () => {
    const app = publishedVersion({ is_live: false, is_test: true });
    const { user } = renderDialog(
      {
        source: { kind: 'session', session: 'ses-1', path: 'relay' },
        publication: 'relay',
        publish: () => Promise.resolve({ ...app, body: { ...app.body, kind: 'app' } }),
      },
      { mayHoldBack: true },
    );
    expect(screen.getByRole('checkbox', NOT_LIVE_SWITCH)).toHaveAccessibleDescription(
      /An app has one test copy: a new one replaces it\.$/,
    );
    await user.click(publishButton());
    await user.click(await screen.findByRole('button', { name: 'Go live' }));
    const confirm = screen.getByRole('dialog', { name: 'Make v3 live?' });
    await user.click(within(confirm).getByRole('button', { name: 'Go live' }));
    await screen.findByText(/^Published v3 at /);
    expect(screen.queryByRole('link', { name: /Preview/ })).toBeNull();
  });
});

describe('PublishDialog — what came of it', () => {
  const stored = { source: { kind: 'stored', stored: 'a.html' }, publication: 'notes' } as const;

  it('shows the address with its acts in the place of the fields, and stays open', async () => {
    const { props, user } = renderDialog(stored);
    await user.click(publishButton());
    expect(
      await screen.findByText('Published v3 at https://notes.example.com'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open/ })).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('link', { name: 'Publication page' })).toHaveAttribute(
      'href',
      '/publishing?publication=notes',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(props.onLanded).toHaveBeenCalledWith('notes');
    expect(props.onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Copy address' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    await expect(navigator.clipboard.readText()).resolves.toBe('https://notes.example.com');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(props.onClose).toHaveBeenCalledOnce();
  });

  it('gives no preview where none answers', async () => {
    const { user } = renderDialog({
      ...stored,
      publish: () =>
        Promise.resolve(publishedVersion({ preview_answers: false, preview_address: null })),
    });
    await user.click(publishButton());
    await screen.findByText(/^Published v3 at /);
    expect(screen.queryByRole('link', { name: /Preview/ })).toBeNull();
  });

  it("keeps the fields under a refusal in the server's words, and reads again after it", async () => {
    const error = new Error('a.html is not there');
    const { props, user } = renderDialog({ ...stored, publish: () => Promise.reject(error) });
    await user.click(publishButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('a.html is not there');
    expect(publishButton()).toBeEnabled();
    expect(props.onLanded).toHaveBeenCalledWith('notes');
    expect(props.onFailed).toHaveBeenCalledExactlyOnceWith({
      error,
      scope: 'publish',
      about: 'publish notes',
    });
  });

  it('tells its host a refusal once the reads after it have run', async () => {
    let endReads: (value: unknown) => void = () => undefined;
    const { props, user } = renderDialog({
      ...stored,
      publish: () => Promise.reject(new Error('a.html is not there')),
      onLanded: vi.fn(
        () =>
          new Promise((resolve) => {
            endReads = resolve;
          }),
      ),
    });
    await user.click(publishButton());
    await waitFor(() => {
      expect(props.onLanded).toHaveBeenCalledOnce();
    });
    expect(props.onFailed).not.toHaveBeenCalled();
    endReads(undefined);
    await waitFor(() => {
      expect(props.onFailed).toHaveBeenCalledOnce();
    });
  });

  it('tells its host a refused go live, and shows it in the confirm', async () => {
    const error = new Error('v3 is gone');
    const { props, user } = renderDialog({
      ...stored,
      publish: () => Promise.resolve(publishedVersion({ is_live: false })),
      goLive: () => Promise.reject(error),
    });
    await user.click(publishButton());
    await user.click(await screen.findByRole('button', { name: 'Go live' }));
    const confirm = screen.getByRole('dialog', { name: 'Make v3 live?' });
    await user.click(within(confirm).getByRole('button', { name: 'Go live' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent('v3 is gone');
    expect(props.onFailed).toHaveBeenCalledExactlyOnceWith({
      error,
      scope: 'go live',
      about: 'make v3 of publication notes live',
    });
  });
});

describe('PublishDialog — its reads', () => {
  it('says that publishing is off, with "Cancel" alone', () => {
    renderDialog({
      publishing: stubQuery<PublishingFacts>({
        isError: true,
        error: { status: 501, message: 'Set a publish domain.' },
      }),
    });
    expect(screen.getByText('Publishing is not configured')).toBeInTheDocument();
    expect(screen.getByText('Set a publish domain.')).toBeInTheDocument();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Cancel']);
  });

  it('says it alone where the facts were read before publishing went off', () => {
    const off = { isError: true, error: { status: 501, message: 'Set a publish domain.' } };
    const { publishing, publications, limits } = facts(false);
    renderDialog({
      publishing: stubQuery({ data: publishing.data, ...off }),
      publications: stubQuery({ data: publications.data, ...off }),
      limits,
    });
    expect(screen.getByText('Publishing is not configured')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Cancel']);
  });

  it.each([
    ['at its first read', undefined],
    ['when it is read again', { items: [NOTES] }],
  ])('says it alone where only the list says so, %s', (_when, data) => {
    renderDialog({
      publications: stubQuery<PublicationListing>({
        data,
        isError: true,
        error: { status: 501, message: 'Set a publish domain.' },
      }),
    });
    expect(screen.getByText('Publishing is not configured')).toBeInTheDocument();
    expect(screen.getByText('Set a publish domain.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Cancel']);
  });

  it('draws no field while a read is out', () => {
    renderDialog({ limits: stubQuery<MeLimits>({ isPending: true }) });
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Publish' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  it('reads a failed read again on Retry', async () => {
    const publications = stubQuery<PublicationListing>({
      isError: true,
      error: new Error('the list failed'),
    });
    const { user } = renderDialog({ publications });
    expect(screen.getByRole('alert')).toHaveTextContent('the list failed');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(publications.refetch).toHaveBeenCalledOnce();
  });
});
