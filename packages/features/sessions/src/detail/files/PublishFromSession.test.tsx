/** "Publish…" on the files panel and on a file's row: when it shows, what the dialog opens on, what it sends. */
import { ApiError, type PublishedVersion, type schemas } from '@tai42/api-client';
import { FailedRefreshBoundary } from '@tai42/studio-sdk';
import { cancelDialog, heldWrite, settleReads } from '@tai42/test-support';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  makeSession,
  publishReads,
  renderWithProviders,
  sessionsProjection,
} from '../../test-utils';
import { kindListing } from '../reads/test-utils';
import { useDetailReads } from '../reads/use-detail-reads';
import { useSessionGrants } from '../use-session-grants';
import { FilesPanel } from './FilesPanel';
import { useWorkspaceFiles } from './use-workspace-files';

const AT = '2026-12-02T10:00:00Z';

const TREE: Readonly<Record<string, schemas.WorkspaceListing['entries']>> = {
  '': [{ name: 'notes', kind: 'dir', bytes: 0, modified_at: AT }],
  notes: [{ name: 'b.md', kind: 'file', bytes: 5, modified_at: AT }],
};

const READER = sessionsProjection('GET', 'POST');
const PUBLISHER = {
  ...READER,
  routes: [...READER.routes, { path: '/api/publications/{name}/versions', methods: ['POST'] }],
};

const PUBLISHED: PublishedVersion = {
  version: 1,
  created_at: AT,
  body: {
    kind: 'files',
    store: 'k3m9x2p7',
    preview: 'a1b2c3d4',
    files: { count: 1, bytes: 5 },
    source: { kind: 'session', session: 'ses-1', agent: 'writer', agent_version: 3, path: 'notes' },
    environment: null,
    start: null,
    port: null,
  },
  is_live: true,
  is_test: false,
  preview_answers: false,
  preview_address: null,
  address: 'https://status.example.com',
};

type Fields = Partial<schemas.Session>;

async function renderPanel(
  record: Fields = {},
  projection = PUBLISHER,
  publishVersion = vi.fn((..._args: unknown[]) => Promise.resolve(PUBLISHED)),
) {
  const lineEnds = { opened: vi.fn(), failed: vi.fn(), noted: vi.fn() };
  const listPublications = vi.fn(() => Promise.resolve({ items: [] }));
  let become: (next: Fields) => void = () => undefined;
  function Host(): ReactNode {
    const [fields, setFields] = useState(record);
    become = setFields;
    const { kinds } = useDetailReads('ses-1');
    const { upload, publish } = useSessionGrants();
    return (
      <FailedRefreshBoundary noun="session">
        <FilesPanel
          session={makeSession(fields)}
          kinds={kinds}
          files={useWorkspaceFiles('ses-1')}
          uploadGranted={upload}
          publishGranted={publish}
          lineEnds={lineEnds}
        />
      </FailedRefreshBoundary>
    );
  }
  const unread = () => new Promise<never>(() => undefined);
  renderWithProviders(<Host />, {
    projection,
    client: {
      getSession: unread,
      listConnections: unread,
      listAgentKinds: () => Promise.resolve(kindListing()),
      listSessionDir: (_id, path) => Promise.resolve({ entries: TREE[path] ?? [] }),
      ...publishReads,
      listPublications,
      publishVersion,
    },
  });
  await settleReads();
  return {
    user: userEvent.setup(),
    lineEnds,
    publishVersion,
    listPublications,
    become: async (next: Fields) => {
      act(() => {
        become(next);
      });
      await settleReads();
    },
  };
}

const acts = () => screen.queryAllByRole('button', { name: 'Publish…' });
const panelAct = () => {
  const act = acts().find((button) => button.closest('table') === null);
  if (act === undefined) throw new Error('the panel has no "Publish…"');
  return act;
};
const rowAct = (file: string) =>
  within(screen.getByRole('row', { name: new RegExp(file) })).getByRole('button', {
    name: 'Publish…',
  });
const pathOf = (dialog: HTMLElement) => within(dialog).findByRole('textbox', { name: 'Path' });

describe('"Publish…" shows', () => {
  it.each([
    ['opening', 'running', false],
    ['idle', 'running', true],
    ['running', 'running', true],
    ['idle', 'creating', true],
    ['idle', 'asleep', true],
    ['failed', 'none', true],
    ['expired', 'running', true],
    ['closing', 'running', false],
    ['closed', 'none', false],
  ] as const)('on the panel in %s (%s): %s', async (state, compute, shown) => {
    await renderPanel({ state, compute });
    expect(acts()).toHaveLength(shown ? 1 : 0);
  });

  it("on a file's row, described by the file, and on no folder's", async () => {
    const { user } = await renderPanel();
    expect(
      within(screen.getByRole('table')).queryByRole('button', { name: 'Publish…' }),
    ).toBeNull();
    await user.click(screen.getByRole('button', { name: 'notes' }));
    await screen.findByText('b.md');
    expect(rowAct('b.md')).toHaveAccessibleDescription('b.md');
  });

  it('nowhere for a caller who may not write publications', async () => {
    const { user } = await renderPanel({}, READER);
    await user.click(screen.getByRole('button', { name: 'notes' }));
    await screen.findByText('b.md');
    expect(acts()).toEqual([]);
  });
});

describe('the dialog', () => {
  it('opens at the root as "Publish from this session" with an empty path', async () => {
    const { user } = await renderPanel();
    await user.click(panelAct());
    const dialog = await screen.findByRole('dialog', { name: 'Publish from this session' });
    expect(await pathOf(dialog)).toHaveValue('');
  });

  it("opens on the open folder, and from a file's row on that file", async () => {
    const { user } = await renderPanel();
    await user.click(screen.getByRole('button', { name: 'notes' }));
    await screen.findByText('b.md');
    await user.click(panelAct());
    const folder = await screen.findByRole('dialog', { name: 'Publish notes' });
    expect(await pathOf(folder)).toHaveValue('notes');
    await user.click(within(folder).getByRole('button', { name: 'Cancel' }));
    await user.click(rowAct('b.md'));
    const file = await screen.findByRole('dialog', { name: 'Publish notes/b.md' });
    expect(await pathOf(file)).toHaveValue('notes/b.md');
  });

  it('publishes the path of this session as it was edited, and reads the publications again', async () => {
    const { user, publishVersion, listPublications } = await renderPanel();
    await user.click(panelAct());
    const dialog = await screen.findByRole('dialog');
    await user.type(await pathOf(dialog), 'notes');
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'status');
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(
      await within(dialog).findByText('Published v1 at https://status.example.com'),
    ).toBeInTheDocument();
    expect(publishVersion).toHaveBeenCalledExactlyOnceWith('status', {
      session: 'ses-1',
      path: 'notes',
      kind: 'files',
    });
    expect(listPublications).toHaveBeenCalledTimes(2);
  });

  it("tells the page's line a publish refused once it is closed", async () => {
    const held = heldWrite();
    const { user, lineEnds } = await renderPanel({}, PUBLISHER, held.write);
    await user.click(panelAct());
    expect(lineEnds.opened).toHaveBeenCalledOnce();
    const dialog = await screen.findByRole('dialog');
    await user.type(await pathOf(dialog), 'notes');
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'status');
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    await cancelDialog(dialog);
    const error = new ApiError('the files are too large', 413);
    await held.refuse(error);
    expect(lineEnds.failed).toHaveBeenCalledExactlyOnceWith({
      error,
      scope: 'publish',
      about: 'publish status',
    });
  });

  it('stays open on its file while the sandbox goes asleep', async () => {
    const { user, become } = await renderPanel();
    await user.click(screen.getByRole('button', { name: 'notes' }));
    await screen.findByText('b.md');
    await user.click(rowAct('b.md'));
    await become({ compute: 'asleep' });
    expect(screen.queryByText('b.md')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Publish notes/b.md' })).toBeInTheDocument();
  });
});

it('keeps the focus in the panel when "Publish…" leaves with the state', async () => {
  const { become } = await renderPanel();
  panelAct().focus();
  await become({ state: 'closing' });
  expect(acts()).toEqual([]);
  expect(screen.getByRole('heading', { name: 'Workspace' }).closest('.tai-card')).toContainElement(
    document.activeElement as HTMLElement,
  );
});
