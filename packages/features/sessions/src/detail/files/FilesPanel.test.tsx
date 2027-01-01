/**
 * The files panel inside a host that holds its files, over the detail's kinds read: a body per
 * state and compute, the directories, the downloads, the three uploads and every refusal.
 */
import { ApiError, type schemas, type WorkspaceEntry } from '@tai42/api-client';
import { FailedRefreshBoundary, formatTimestamp } from '@tai42/studio-sdk';
import { refocusWindow, settleReads, unheldLineEnds } from '@tai42/test-support';
import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { makeSession, renderWithProviders } from '../../test-utils';
import { EMPTY_TIMELINE } from '../fold';
import { kindListing } from '../reads/test-utils';
import { useDetailReads } from '../reads/use-detail-reads';
import { StateLine } from '../state/StateLine';
import { FilesPanel } from './FilesPanel';
import { useWorkspaceFiles } from './use-workspace-files';

const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock('@tai42/studio-sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tai42/studio-sdk')>()),
  downloadBlob,
}));

const AT = '2026-12-02T10:00:00Z';
const SKILLS = '.demo/skills';
const ASLEEP_LINE = 'The workspace is asleep. Listing it wakes the sandbox.';
const OFF_LINE = 'The sandbox is off. Listing the workspace starts it.';

const dir = (name: string): WorkspaceEntry => ({ name, kind: 'dir', bytes: 0, modified_at: AT });
const file = (name: string, bytes = 1536): WorkspaceEntry => ({
  name,
  kind: 'file',
  bytes,
  modified_at: AT,
});

/** The workspace the stubs serve, its listings by directory. */
let tree: Record<string, WorkspaceEntry[]>;

type Calls = 'listSessionDir' | 'putSessionFile' | 'getSessionFile' | 'listAgentKinds';
let api: Record<Calls, Mock>;

/** A promise the test settles by hand. */
function held<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  downloadBlob.mockReset();
  tree = { '': [dir('notes'), file('a.md')], notes: [file('b.md', 5)], [SKILLS]: [dir('review')] };
  api = {
    listSessionDir: vi.fn((_id: string, path: string) =>
      Promise.resolve({ entries: tree[path] ?? [] }),
    ),
    putSessionFile: vi.fn((_id: string, path: string) => Promise.resolve({ path, bytes: 1 })),
    getSessionFile: vi.fn(() => Promise.resolve(new Blob(['a']))),
    listAgentKinds: vi.fn(() => Promise.resolve(kindListing())),
  };
});

type Fields = Partial<schemas.Session>;

async function renderPanel(record: Fields = {}) {
  let become: (next: Fields) => void = () => undefined;
  function Host(): ReactNode {
    const [fields, setFields] = useState(record);
    become = setFields;
    const { kinds } = useDetailReads('ses-1');
    const files = useWorkspaceFiles('ses-1');
    const session = makeSession(fields);
    return (
      <FailedRefreshBoundary noun="session">
        <StateLine
          session={session}
          timeline={EMPTY_TIMELINE}
          pending={{}}
          uploading={files.uploading}
        />
        <FilesPanel
          session={session}
          kinds={kinds}
          files={files}
          uploadGranted
          publishGranted={false}
          lineEnds={unheldLineEnds}
        />
      </FailedRefreshBoundary>
    );
  }
  const unread = () => new Promise<never>(() => undefined);
  const view = renderWithProviders(<Host />, {
    client: { ...api, getSession: unread, listConnections: unread },
  });
  await settleReads();
  return {
    ...view,
    user: userEvent.setup(),
    remount: async () => {
      view.rerender(<p>Elsewhere</p>);
      view.rerender(<Host />);
      await settleReads();
    },
    become: async (next: Fields) => {
      act(() => {
        become(next);
      });
      await settleReads();
    },
  };
}

const button = (name: string) => screen.getByRole('button', { name });
const queryButton = (name: string) => screen.queryByRole('button', { name });
const listed = () => api.listSessionDir.mock.calls.map(([, path]) => path as string);
const put = () => api.putSessionFile.mock.calls.map(([, path]) => path as string);
const uploadRows = () =>
  within(screen.getByRole('list', { name: 'Uploads' }))
    .getAllByRole('listitem')
    .map((row) => row.textContent);

/** Pick files through the act named `name`, as the dialog it opens answers. */
async function pick(name: string, paths: string[]) {
  const input = button(name).nextElementSibling;
  if (!(input instanceof HTMLInputElement)) throw new Error(`${name} has no input`);
  const files = paths.map((path) =>
    Object.defineProperty(
      new File([path], path.slice(path.lastIndexOf('/') + 1)),
      'webkitRelativePath',
      {
        value: path.includes('/') ? path : '',
      },
    ),
  );
  fireEvent.change(input, { target: { files } });
  await settleReads();
}

describe('the body by state and compute', () => {
  it('lists the workspace at once while the sandbox is up', async () => {
    await renderPanel();
    expect(screen.getByRole('heading', { name: 'Workspace' })).toBeInTheDocument();
    expect(listed()).toEqual(['']);
    const rows = screen.getAllByRole('row').map((row) =>
      within(row)
        .getAllByRole(row.querySelector('th') === null ? 'cell' : 'columnheader')
        .map((cell) => cell.textContent),
    );
    expect(rows).toEqual([
      ['Name', 'Size', 'Modified', ''],
      ['notes', '—', formatTimestamp(AT), ''],
      ['a.md', '1.5 KB', formatTimestamp(AT), 'Download'],
    ]);
  });

  it.each([
    ['opening', 'running', 'The workspace is being prepared.'],
    ['opening', 'none', 'The workspace is being prepared.'],
    ['idle', 'creating', 'The sandbox is starting…'],
    ['closing', 'running', 'The workspace was removed with the close.'],
    ['closed', 'none', 'The workspace was removed with the close.'],
    ['idle', 'asleep', ASLEEP_LINE],
    ['expired', 'asleep', ASLEEP_LINE],
    ['idle', 'none', OFF_LINE],
    ['failed', 'none', OFF_LINE],
    ['expired', 'none', OFF_LINE],
  ] as const)('says in %s (%s) its line and sends no read', async (state, compute, line) => {
    await renderPanel({ state, compute });
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(queryButton('List files') !== null).toBe(line === ASLEEP_LINE || line === OFF_LINE);
    expect(button('Refresh')).toHaveAttribute('aria-disabled', 'true');
    expect(listed()).toEqual([]);
  });

  it.each(['opening', 'creating'] as const)(
    'loads the listing once a session that is %s is up',
    async (was) => {
      const { become } = await renderPanel(
        was === 'opening' ? { state: 'opening' } : { compute: 'creating' },
      );
      await become({});
      expect(screen.getByText('a.md')).toBeInTheDocument();
      expect(listed()).toEqual(['']);
    },
  );

  it('says a directory that holds nothing', async () => {
    tree[''] = [];
    await renderPanel();
    expect(screen.getByText('This folder is empty.')).toBeInTheDocument();
  });

  it('shows a refused opening read with "Retry"', async () => {
    api.listSessionDir.mockRejectedValueOnce(new ApiError('the transfer was interrupted', 503));
    const { user } = await renderPanel();
    expect(screen.getByRole('alert')).toHaveTextContent('the transfer was interrupted');
    await user.click(button('Retry'));
    expect(await screen.findByText('a.md')).toBeInTheDocument();
  });

  it('keeps the listing through a refused "Refresh", said in the one line', async () => {
    const { user } = await renderPanel();
    api.listSessionDir.mockRejectedValueOnce(new ApiError('the transfer was interrupted', 503));
    await user.click(button('Refresh'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not refresh session: the transfer was interrupted',
    );
    expect(screen.getByText('a.md')).toBeInTheDocument();
  });
});

/** The person comes back to the window, then the network comes back. */
async function comeBack(): Promise<void> {
  refocusWindow();
  await settleReads();
  act(() => {
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
  });
  await settleReads();
}

describe('coming back to a workspace listed while its sandbox was up', () => {
  it('lists nothing by itself, since the sandbox may sleep by now; "Refresh" lists', async () => {
    const { user } = await renderPanel();
    await comeBack();
    expect(listed()).toEqual(['']);
    expect(screen.getByText('a.md')).toBeInTheDocument();
    await user.click(button('Refresh'));
    await settleReads();
    expect(listed()).toEqual(['', '']);
  });
});

describe('a workspace whose sandbox is down', () => {
  const ASLEEP = { compute: 'asleep' } as const;

  it('is listed at the press of "List files", waking it until the answer', async () => {
    const answer = held<schemas.WorkspaceListing>();
    api.listSessionDir.mockReturnValueOnce(answer.promise);
    const { user, become } = await renderPanel(ASLEEP);
    await user.click(button('List files'));
    expect(screen.getByText('Waking the sandbox…')).toBeInTheDocument();
    expect(document.body).not.toHaveFocus();
    await become({ compute: 'creating' });
    expect(screen.getByText('Waking the sandbox…')).toBeInTheDocument();
    await become({});
    expect(screen.getByText('Waking the sandbox…')).toBeInTheDocument();
    answer.resolve({ entries: [file('woken.md')] });
    expect(await screen.findByText('woken.md')).toBeInTheDocument();
    expect(listed()).toEqual(['']);
  });

  it('says one that was off is starting until the answer', async () => {
    const answer = held<schemas.WorkspaceListing>();
    api.listSessionDir.mockReturnValueOnce(answer.promise);
    const { user, become } = await renderPanel({ compute: 'none' });
    await user.click(button('List files'));
    for (const compute of ['none', 'creating', 'running'] as const) {
      await become({ compute });
      expect(screen.getByText('The sandbox is starting…')).toBeInTheDocument();
      expect(screen.queryByText('Waking the sandbox…')).toBeNull();
    }
    answer.resolve({ entries: [file('started.md')] });
    expect(await screen.findByText('started.md')).toBeInTheDocument();
    expect(listed()).toEqual(['']);
  });

  it('shows an answer that lands before the record says the sandbox is up', async () => {
    const { user, become } = await renderPanel(ASLEEP);
    await user.click(button('List files'));
    expect(await screen.findByText('a.md')).toBeInTheDocument();
    await become({});
    expect(listed()).toEqual(['']);
  });

  it('holds "Refresh" with the focus on it as it goes asleep: no press, the focus kept', async () => {
    const { user, become } = await renderPanel();
    const refresh = button('Refresh');
    refresh.focus();
    await become(ASLEEP);
    expect(refresh).toHaveAttribute('aria-disabled', 'true');
    expect(refresh).not.toHaveAttribute('disabled');
    expect(refresh).toHaveFocus();
    await user.click(refresh);
    await user.keyboard('{Enter}');
    expect(refresh).toHaveFocus();
    expect(listed()).toEqual(['']);
  });

  it('asks again after it slept again, showing nothing it listed before', async () => {
    const { user, become } = await renderPanel();
    await become(ASLEEP);
    expect(screen.getByText(ASLEEP_LINE)).toBeInTheDocument();
    expect(listed()).toEqual(['']);
    api.listSessionDir.mockReturnValueOnce(new Promise(() => undefined));
    await user.click(button('List files'));
    expect(screen.getByText('Waking the sandbox…')).toBeInTheDocument();
    expect(screen.queryByText('a.md')).toBeNull();
  });

  it('shows why it did not wake, and is read again once it is up', async () => {
    api.listSessionDir.mockRejectedValueOnce(
      new ApiError('session ses-1 failed to wake: no host', 409),
    );
    const { user, become } = await renderPanel(ASLEEP);
    await user.click(button('List files'));
    expect(await screen.findByRole('alert')).toHaveTextContent('failed to wake: no host');
    expect(button('Retry')).toBeInTheDocument();
    await become({ compute: 'creating' });
    expect(screen.getByText('The sandbox is starting…')).toBeInTheDocument();
    await become({});
    expect(screen.getByText('a.md')).toBeInTheDocument();
    expect(listed()).toEqual(['', '']);
  });
});

describe('an asked listing of a sandbox that is down', () => {
  const refused = () =>
    api.listSessionDir.mockRejectedValue(
      new ApiError('session ses-1 failed to wake: no host', 409),
    );

  it.each([
    ['refused', refused, 'session ses-1 failed to wake: no host'],
    ['answered', () => undefined, 'a.md'],
  ])('is read once where it was %s: no focus or reconnect asks again', async (_, how, shown) => {
    how();
    const { user } = await renderPanel({ compute: 'asleep' });
    await user.click(button('List files'));
    expect(await screen.findByText(shown)).toBeInTheDocument();
    await comeBack();
    expect(listed()).toEqual(['']);
    expect(screen.getByText(shown)).toBeInTheDocument();
  });

  it('waits for the person again after a remount', async () => {
    refused();
    const { user, remount } = await renderPanel({ compute: 'asleep' });
    await user.click(button('List files'));
    await screen.findByRole('alert');
    await remount();
    expect(screen.getByText(ASLEEP_LINE)).toBeInTheDocument();
    expect(listed()).toEqual(['']);
  });

  it('is asked again by "Retry"', async () => {
    api.listSessionDir.mockRejectedValueOnce(new ApiError('no host', 409));
    const { user } = await renderPanel({ compute: 'asleep' });
    await user.click(button('List files'));
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('a.md')).toBeInTheDocument();
    expect(listed()).toEqual(['', '']);
  });

  it('is read again by "Refresh" alone once the sandbox is up', async () => {
    const { user, become } = await renderPanel({ compute: 'asleep' });
    await user.click(button('List files'));
    await become({});
    await comeBack();
    expect(listed()).toEqual(['']);
    await user.click(button('Refresh'));
    await settleReads();
    expect(listed()).toEqual(['', '']);
  });
});

describe('the directories', () => {
  it('open from the listing and from the path, the focus kept in the panel', async () => {
    const { user } = await renderPanel();
    const path = screen.getByRole('navigation', { name: 'Workspace path' });
    await user.click(button('notes'));
    expect(await screen.findByText('b.md')).toBeInTheDocument();
    expect(within(path).getByRole('button', { name: 'notes' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(document.body).not.toHaveFocus();
    await user.click(within(path).getByRole('button', { name: '/workspace' }));
    expect(await screen.findByText('a.md')).toBeInTheDocument();
    expect(within(path).queryByRole('button', { name: 'notes' })).toBeNull();
  });
});

describe('"Download"', () => {
  it('saves the file of the open directory under its name', async () => {
    const answer = held<Blob>();
    api.getSessionFile.mockReturnValueOnce(answer.promise);
    const { user } = await renderPanel();
    await user.click(button('notes'));
    await screen.findByText('b.md');
    await user.click(button('Download'));
    await user.click(await screen.findByRole('button', { name: 'Downloading…' }));
    expect(api.getSessionFile).toHaveBeenCalledOnce();
    const blob = new Blob(['b']);
    answer.resolve(blob);
    await waitFor(() => {
      expect(downloadBlob).toHaveBeenCalledWith(blob, 'b.md');
    });
    expect(api.getSessionFile).toHaveBeenCalledWith('ses-1', 'notes/b.md');
  });

  it('shows a refusal in its row until the next press', async () => {
    api.getSessionFile.mockRejectedValueOnce(new ApiError('a.md is not in the workspace', 404));
    const { user } = await renderPanel();
    await user.click(button('Download'));
    expect(await screen.findByRole('alert')).toHaveTextContent('a.md is not in the workspace');
    await user.click(button('Download'));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });
});

describe('the uploads', () => {
  const UPLOADS = ['Upload files…', 'Upload folder…', 'Upload skills…'];

  it.each([
    ['opening', true],
    ['idle', true],
    ['failed', true],
    ['expired', false],
    ['closing', false],
    ['closed', false],
  ] as const)('are offered in %s: %s', async (state, offered) => {
    await renderPanel({ state });
    for (const name of UPLOADS) expect(queryButton(name) !== null).toBe(offered);
    expect(screen.queryByText(/^Upload skills takes/) !== null).toBe(offered);
  });

  it('open the picker, of a directory for a folder and for the skills', async () => {
    const { user, container } = await renderPanel();
    const inputs = [...container.querySelectorAll<HTMLInputElement>('input[type="file"]')];
    expect(inputs.map((input) => input.hasAttribute('webkitdirectory'))).toEqual([
      false,
      true,
      true,
    ]);
    const opened = inputs.map((input) => vi.spyOn(input, 'click'));
    for (const name of UPLOADS) await user.click(button(name));
    for (const click of opened) expect(click).toHaveBeenCalledOnce();
  });

  it('put files into the open directory, one at a time, and list it again', async () => {
    const first = held<unknown>();
    const { user } = await renderPanel();
    await user.click(button('notes'));
    await screen.findByText('b.md');
    api.putSessionFile.mockReturnValueOnce(first.promise);
    await pick('Upload files…', ['c.md', 'd.md']);
    expect(uploadRows()).toEqual(['c.md — Uploading…', 'd.md — Uploading…']);
    expect(put()).toEqual(['notes/c.md']);
    for (const name of UPLOADS) expect(button(name)).toHaveAttribute('aria-disabled', 'true');
    const before = listed().length;
    const listing = held<schemas.WorkspaceListing>();
    api.listSessionDir.mockReturnValueOnce(listing.promise);
    first.resolve({});
    await waitFor(() => {
      expect(uploadRows()).toEqual(['c.mdDone', 'd.mdDone']);
    });
    expect(put()).toEqual(['notes/c.md', 'notes/d.md']);
    expect(listed().slice(before)).toEqual(['notes']);
    listing.resolve({ entries: [file('c.md'), file('d.md')] });
    await waitFor(() => {
      expect(screen.queryByRole('list', { name: 'Uploads' })).toBeNull();
    });
    for (const name of UPLOADS) expect(button(name)).not.toHaveAttribute('aria-disabled');
  });

  it('keep their done rows through the listing after an earlier pick', async () => {
    await renderPanel();
    const [earlier, own] = [held<schemas.WorkspaceListing>(), held<schemas.WorkspaceListing>()];
    const last = held<unknown>();
    api.listSessionDir.mockReturnValueOnce(earlier.promise).mockReturnValueOnce(own.promise);
    await pick('Upload files…', ['c.md']);
    expect(uploadRows()).toEqual(['c.mdDone']);
    api.putSessionFile.mockResolvedValueOnce({}).mockReturnValueOnce(last.promise);
    await pick('Upload files…', ['d.md', 'e.md']);
    earlier.resolve({ entries: [] });
    await settleReads();
    expect(uploadRows()).toEqual(['d.mdDone', 'e.md — Uploading…']);
    last.resolve({});
    await settleReads();
    expect(uploadRows()).toEqual(['d.mdDone', 'e.mdDone']);
    own.resolve({ entries: [] });
    await waitFor(() => {
      expect(screen.queryByRole('list', { name: 'Uploads' })).toBeNull();
    });
  });

  it('keep their done rows where they end before the listing after an earlier pick', async () => {
    await renderPanel();
    const own = held<schemas.WorkspaceListing>();
    api.listSessionDir
      .mockReturnValueOnce(new Promise(() => undefined))
      .mockReturnValueOnce(own.promise);
    await pick('Upload files…', ['c.md']);
    await pick('Upload files…', ['d.md']);
    expect(uploadRows()).toEqual(['d.mdDone']);
    own.resolve({ entries: [] });
    await waitFor(() => {
      expect(screen.queryByRole('list', { name: 'Uploads' })).toBeNull();
    });
  });

  it('refuse a second pick while one runs', async () => {
    api.putSessionFile.mockReturnValueOnce(new Promise(() => undefined));
    const { user, container } = await renderPanel();
    await pick('Upload files…', ['c.md']);
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null) throw new Error('no input');
    const click = vi.spyOn(input, 'click');
    await user.click(button('Upload files…'));
    expect(click).not.toHaveBeenCalled();
  });

  it('put a folder under its own name in the open directory', async () => {
    const { user } = await renderPanel();
    await user.click(button('notes'));
    await screen.findByText('b.md');
    await pick('Upload folder…', ['mine/a.md', 'mine/deep/b.md']);
    expect(put()).toEqual(['notes/mine/a.md', 'notes/mine/deep/b.md']);
  });

  it('keep a refused file alone, with its text and "Retry"', async () => {
    const { user } = await renderPanel();
    api.putSessionFile.mockRejectedValueOnce(new ApiError('path leaves the workspace', 400));
    await pick('Upload files…', ['c.md', 'd.md']);
    await waitFor(() => {
      expect(uploadRows()).toEqual(['c.mdpath leaves the workspaceRetry']);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('path leaves the workspace');
    await user.click(button('Retry'));
    await waitFor(() => {
      expect(screen.queryByRole('list', { name: 'Uploads' })).toBeNull();
    });
    expect(put()).toEqual(['c.md', 'd.md', 'c.md']);
    expect(document.body).not.toHaveFocus();
  });

  it('offer no "Retry" once the session takes no files', async () => {
    const { become } = await renderPanel();
    api.putSessionFile.mockRejectedValueOnce(new ApiError('session ses-1 expired', 409));
    await pick('Upload files…', ['c.md']);
    await become({ state: 'expired' });
    expect(uploadRows()).toEqual(['c.mdsession ses-1 expired']);
  });

  it('keeps the focus in the panel when the uploads leave with the state', async () => {
    const { become } = await renderPanel();
    button('Upload files…').focus();
    await become({ state: 'closing' });
    expect(queryButton('Upload files…')).toBeNull();
    expect(document.body).not.toHaveFocus();
    expect(
      screen.getByRole('heading', { name: 'Workspace' }).closest('.tai-card'),
    ).toContainElement(document.activeElement as HTMLElement);
  });

  it('keep the listing where the read after them is refused', async () => {
    await renderPanel();
    api.listSessionDir.mockRejectedValueOnce(new ApiError('the transfer was interrupted', 503));
    await pick('Upload files…', ['c.md']);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not refresh session:');
    expect(screen.getByText('a.md')).toBeInTheDocument();
  });

  it.each([
    ['asleep', 'Waking the sandbox for the upload…'],
    ['none', 'Starting the sandbox for the upload…'],
  ] as const)('bring up a sandbox that is down (%s) and send no listing', async (compute, line) => {
    api.putSessionFile.mockReturnValueOnce(new Promise(() => undefined));
    await renderPanel({ compute });
    await pick('Upload files…', ['c.md']);
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(listed()).toEqual([]);
  });
});

describe('"Upload skills…"', () => {
  const LINE = `Upload skills takes the folder that holds your skills and puts what it holds in ${SKILLS}.`;

  it('puts what the folder holds where the kind reads skills, then opens it', async () => {
    const answer = held<unknown>();
    const { user } = await renderPanel();
    await user.click(button('notes'));
    api.putSessionFile.mockReturnValueOnce(answer.promise);
    await pick('Upload skills…', ['mine/review/SKILL.md']);
    expect(uploadRows()).toEqual([`${SKILLS}/review/SKILL.md — Uploading…`]);
    expect(put()).toEqual([`${SKILLS}/review/SKILL.md`]);
    answer.resolve({});
    expect(await screen.findByRole('button', { name: 'review' })).toBeInTheDocument();
    expect(listed().at(-1)).toBe(SKILLS);
    expect(button('skills')).toHaveAttribute('aria-current', 'page');
  });

  it('is described by the line that names the directory', async () => {
    await renderPanel();
    expect(button('Upload skills…')).toHaveAccessibleDescription(LINE);
  });

  it.each([
    ['loads', () => new Promise(() => undefined)],
    ['failed its opening', () => Promise.reject(new ApiError('kinds are away', 503))],
    ['names no such kind', () => Promise.resolve({ items: [], total: 0 })],
  ])('is disabled, without its line, while the kinds read %s', async (_how, read) => {
    api.listAgentKinds.mockImplementation(read);
    await renderPanel();
    expect(button('Upload skills…')).toBeDisabled();
    expect(button('Upload files…')).toBeEnabled();
    expect(screen.queryByText(/^Upload skills takes/)).toBeNull();
  });

  it('stays on the directory it holds through a failed re-read of the kinds', async () => {
    const { queryClient } = await renderPanel();
    api.listAgentKinds.mockRejectedValue(new ApiError('kinds are away', 503));
    await act(() => queryClient.invalidateQueries({ queryKey: ['agents', 'kinds'] }));
    await settleReads();
    expect(button('Upload skills…')).toBeEnabled();
    expect(screen.getByText(/^Upload skills takes/)).toBeInTheDocument();
  });
});
