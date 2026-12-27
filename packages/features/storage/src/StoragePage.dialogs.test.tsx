/** Page-level tests for the Storage surface: upload (text + files), the detail's
 * download, and the delete / delete-directory confirms with their invalidations. */
import { type ApiClient, ApiError, apiRoutes, ApiUnauthorizedError } from '@tai42/api-client';
import { type RouteSearch } from '@tai42/studio-sdk';
import { cancelDialog, heldWrite, settleReads } from '@tai42/test-support';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StoragePage } from './StoragePage';
import {
  fullProjection,
  renderWithProviders,
  scopedProjection,
  storedFile,
  type StubApiClient,
} from './test-utils';
import { UploadDialog } from './UploadDialog';

const downloadBlob = vi.hoisted(() => vi.fn());

vi.mock('@tai42/studio-sdk', async (importActual) => {
  const actual = await importActual<typeof import('@tai42/studio-sdk')>();
  return { ...actual, downloadBlob };
});

afterEach(() => {
  vi.clearAllMocks();
  // The explorer persists its list/card choice per surface; clear it so each test
  // starts in the default list view.
  globalThis.localStorage.clear();
});

/** A stub client from a partial method set; an unstubbed call throws, flagging it. */
function stubClient(overrides: Partial<ApiClient>): ApiClient {
  return overrides as ApiClient;
}

const presentInfo = {
  present: true as const,
  provider: 'FsStorage',
  module: 'plugin.storage',
  surfaces: ['storage' as const, 'templates' as const],
};

function textEntry(id: string) {
  return { kind: 'text' as const, id, content_type: 'text/plain', size: 1, content: 'x' };
}

describe('StoragePage', () => {
  it('uploads text content and invalidates the list', async () => {
    const user = userEvent.setup();
    const list = vi
      .fn()
      .mockResolvedValueOnce({ resources: [] })
      .mockResolvedValue({
        resources: [storedFile('note.txt')],
      });
    const upload = vi.fn().mockResolvedValue({ id: 'note.txt', stored: true });
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: list,
      uploadStorageResource: upload,
    });
    renderWithProviders(<StoragePage search={{}} />, { client });

    await screen.findByText('No resources');
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Resource id'), 'note.txt');
    await user.type(within(dialog).getByLabelText('Text content'), 'hello');
    await user.click(within(dialog).getByRole('button', { name: 'Upload' }));

    await waitFor(() => {
      expect(upload).toHaveBeenCalledWith({ id: 'note.txt', content_text: 'hello' });
    });
    await waitFor(() => {
      expect(list).toHaveBeenCalledTimes(2);
    });
  });

  it('uploads a single picked file as base64 in files mode', async () => {
    const user = userEvent.setup();
    const upload = vi.fn().mockResolvedValue({ id: 'a.txt', stored: true });
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: vi.fn().mockResolvedValue({ resources: [] }),
      uploadStorageResource: upload,
    });
    renderWithProviders(<StoragePage search={{}} />, { client });

    await screen.findByText('No resources');
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: 'Files' }));

    // The id is derived from the file name — no separate id field in files mode.
    const file = new File(['abc'], 'a.txt', { type: 'text/plain' });
    await user.upload(within(dialog).getByLabelText('Choose files'), file);

    const submit = within(dialog).getByRole('button', { name: 'Upload' });
    await waitFor(() => {
      expect(submit).toBeEnabled();
    });
    await user.click(submit);

    // `data:text/plain;base64,YWJj` → the door wants only `YWJj`.
    await waitFor(() => {
      expect(upload).toHaveBeenCalledWith({ id: 'a.txt', content_base64: 'YWJj' });
    });
  });

  it('loops the single-item door once per file across a multi-file batch', async () => {
    const user = userEvent.setup();
    const upload = vi.fn().mockResolvedValue({ stored: true });
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: vi.fn().mockResolvedValue({ resources: [] }),
      uploadStorageResource: upload,
    });
    renderWithProviders(<StoragePage search={{}} />, { client });

    await screen.findByText('No resources');
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: 'Files' }));
    await user.upload(within(dialog).getByLabelText('Choose files'), [
      new File(['abc'], 'a.txt', { type: 'text/plain' }),
      new File(['def'], 'b.txt', { type: 'text/plain' }),
    ]);
    const submit = within(dialog).getByRole('button', { name: 'Upload' });
    await waitFor(() => {
      expect(submit).toBeEnabled();
    });
    await user.click(submit);

    await waitFor(() => {
      expect(upload).toHaveBeenCalledTimes(2);
    });
    expect(upload).toHaveBeenCalledWith({ id: 'a.txt', content_base64: 'YWJj' });
    expect(upload).toHaveBeenCalledWith({ id: 'b.txt', content_base64: 'ZGVm' });
  });

  it('blocks the whole batch BEFORE any request when a name already exists', async () => {
    const user = userEvent.setup();
    const upload = vi.fn();
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: vi.fn().mockResolvedValue({
        resources: [storedFile('a.txt')],
      }),
      uploadStorageResource: upload,
    });
    renderWithProviders(<StoragePage search={{}} />, { client });

    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: 'Files' }));
    await user.upload(
      within(dialog).getByLabelText('Choose files'),
      new File(['abc'], 'a.txt', { type: 'text/plain' }),
    );

    // The collision is announced, Upload stays disabled, and nothing is sent.
    expect(await within(dialog).findByText(/already exist/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Upload' })).toBeDisabled();
    expect(upload).not.toHaveBeenCalled();
  });

  it('keeps the dialog open on a PARTIAL failure with the failed file still listed', async () => {
    const user = userEvent.setup();
    const upload = vi
      .fn()
      .mockResolvedValueOnce({ stored: true })
      .mockRejectedValueOnce(new Error('quota exceeded'));
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: vi.fn().mockResolvedValue({ resources: [] }),
      uploadStorageResource: upload,
    });
    renderWithProviders(<StoragePage search={{}} />, { client });

    await screen.findByText('No resources');
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: 'Files' }));
    await user.upload(within(dialog).getByLabelText('Choose files'), [
      new File(['abc'], 'a.txt', { type: 'text/plain' }),
      new File(['def'], 'b.txt', { type: 'text/plain' }),
    ]);
    const submit = within(dialog).getByRole('button', { name: 'Upload' });
    await waitFor(() => {
      expect(submit).toBeEnabled();
    });
    await user.click(submit);

    // close-on-success-only: the dialog stays open and names the failure verbatim.
    expect(await within(dialog).findByText('quota exceeded')).toBeInTheDocument();
    expect(within(dialog).getByText('Uploaded')).toBeInTheDocument();
    expect(within(dialog).getByText('Failed')).toBeInTheDocument();
  });

  it.each(['storage', 'templates'] as const)(
    'stops at the first 401 of a batch through the %s door, sending no further file',
    async (door) => {
      const user = userEvent.setup();
      const upload = vi.fn().mockRejectedValue(new ApiUnauthorizedError());
      const onClose = vi.fn();
      renderWithProviders(
        <UploadDialog door={door} storedNames={[]} onFailed={vi.fn()} onClose={onClose} />,
        {
          client: stubClient({ uploadStorageResource: upload, uploadTemplate: upload }),
        },
      );

      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('radio', { name: 'Files' }));
      await user.upload(within(dialog).getByLabelText('Choose files'), [
        new File(['abc'], 'a.txt', { type: 'text/plain' }),
        new File(['def'], 'b.txt', { type: 'text/plain' }),
      ]);
      await user.click(within(dialog).getByRole('button', { name: 'Upload' }));

      expect(await within(dialog).findByText('unauthorized')).toBeInTheDocument();
      await waitFor(() => {
        expect(within(dialog).getByRole('button', { name: 'Upload' })).toBeEnabled();
      });
      expect(upload).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  it('surfaces a per-file read error on upload and keeps the failed batch through a look at Text', async () => {
    const user = userEvent.setup();
    // A FileReader whose reads always fail, so the per-file upload rejects loudly.
    class ErroringFileReader {
      onerror: (() => void) | null = null;
      onload: (() => void) | null = null;
      readAsDataURL(): void {
        setTimeout(() => this.onerror?.(), 0);
      }
    }
    vi.stubGlobal('FileReader', ErroringFileReader);
    try {
      const client = stubClient({
        getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
        listStorageResources: vi.fn().mockResolvedValue({ resources: [] }),
        uploadStorageResource: vi.fn(),
      });
      renderWithProviders(<StoragePage search={{}} />, { client });

      await screen.findByText('No resources');
      await user.click(screen.getByRole('button', { name: 'Upload' }));
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('radio', { name: 'Files' }));

      const file = new File(['abc'], 'a.txt', { type: 'text/plain' });
      await user.upload(within(dialog).getByLabelText('Choose files'), file);
      await user.click(within(dialog).getByRole('button', { name: 'Upload' }));
      expect(await within(dialog).findByText('Could not read a.txt')).toBeInTheDocument();

      // The batch is Files mode's: Text does not show it, and Files still lists it.
      await user.click(within(dialog).getByRole('radio', { name: 'Text' }));
      expect(within(dialog).queryByText('Could not read a.txt')).not.toBeInTheDocument();
      await user.click(within(dialog).getByRole('radio', { name: 'Files' }));
      expect(within(dialog).getByText('Could not read a.txt')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('renders an upload server error verbatim', async () => {
    const user = userEvent.setup();
    const message = "exactly one of 'content_text' or 'content_base64' is required";
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: vi.fn().mockResolvedValue({ resources: [] }),
      uploadStorageResource: vi.fn().mockRejectedValue(new Error(message)),
    });
    renderWithProviders(<StoragePage search={{}} />, { client });

    await screen.findByText('No resources');
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Resource id'), 'x');
    await user.type(within(dialog).getByLabelText('Text content'), 'y');
    await user.click(within(dialog).getByRole('button', { name: 'Upload' }));

    expect(await within(dialog).findByText(message)).toBeInTheDocument();
  });

  it('downloads a resource through the save helper with the id basename', async () => {
    const user = userEvent.setup();
    const blob = new Blob(['x'], { type: 'application/octet-stream' });
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: vi.fn().mockResolvedValue({
        resources: [storedFile('nested/b.bin')],
      }),
      readStorageResource: vi.fn().mockResolvedValue({
        kind: 'binary',
        id: 'nested/b.bin',
        content_type: null,
        size: 1,
      }),
      downloadStorageResource: vi.fn().mockResolvedValue(blob),
    });
    renderWithProviders(<StoragePage search={{ id: 'nested/b.bin' }} />, { client });

    await user.click(await screen.findByRole('button', { name: 'Download nested/b.bin' }));

    await waitFor(() => {
      expect(downloadBlob).toHaveBeenCalledWith(blob, 'b.bin');
    });
  });

  it('surfaces a download error loudly', async () => {
    const user = userEvent.setup();
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: vi.fn().mockResolvedValue({
        resources: [storedFile('gone')],
      }),
      readStorageResource: vi.fn().mockResolvedValue(textEntry('gone')),
      downloadStorageResource: vi.fn().mockRejectedValue(new Error("resource 'gone' not found")),
    });
    renderWithProviders(<StoragePage search={{ id: 'gone' }} />, { client });

    await user.click(await screen.findByRole('button', { name: 'Download gone' }));

    expect(await screen.findByText("resource 'gone' not found")).toBeInTheDocument();
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('deletes a resource from its detail, invalidates the list and clears the selection', async () => {
    const user = userEvent.setup();
    const navigate = vi.fn();
    const list = vi
      .fn()
      .mockResolvedValueOnce({
        resources: [storedFile('a.txt')],
      })
      .mockResolvedValue({ resources: [] });
    const del = vi.fn().mockResolvedValue({ id: 'a.txt', deleted: true });
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: list,
      readStorageResource: vi.fn().mockResolvedValue(textEntry('a.txt')),
      deleteStorageResource: del,
    });
    renderWithProviders(<StoragePage search={{ id: 'a.txt', q: 'a' }} />, { client, navigate });

    await user.click(await screen.findByRole('button', { name: 'Delete a.txt' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(del).toHaveBeenCalledWith('a.txt');
    });
    await waitFor(() => {
      expect(list).toHaveBeenCalledTimes(2);
    });
    expect(navigate).toHaveBeenCalledWith('storage', { q: 'a' });
  });

  it('keeps a held delete open and lists what still names the object', async () => {
    const user = userEvent.setup();
    const message = "resource 'a.txt' is still referenced — held by:\n  hook 'h1'";
    const refusal = new ApiError(message, 409, 'resource-in-use', undefined, {
      error: message,
      holders: [{ kind: 'hook', tag: 'hooks', name: 'h1', locator: {}, summary: "hook 'h1'" }],
    });
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: vi.fn().mockResolvedValue({
        resources: [storedFile('a.txt')],
      }),
      readStorageResource: vi.fn().mockResolvedValue(textEntry('a.txt')),
      deleteStorageResource: vi.fn().mockRejectedValue(refusal),
    });
    renderWithProviders(<StoragePage search={{ id: 'a.txt' }} />, { client });

    await user.click(await screen.findByRole('button', { name: 'Delete a.txt' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(
      await within(dialog).findByText("resource 'a.txt' is still referenced — held by:"),
    ).toBeInTheDocument();
    const holders = within(dialog).getByRole('list', { name: 'Holders of a.txt' });
    expect(within(holders).getByRole('link', { name: "hook 'h1'" })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeEnabled();
  });

  it('wears the low-emphasis (ghost) style on both the resource and directory Delete actions', async () => {
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: vi.fn().mockResolvedValue({
        resources: [storedFile('reports/x.csv'), storedFile('a.txt')],
      }),
      readStorageResource: vi.fn().mockResolvedValue(textEntry('a.txt')),
    });
    renderWithProviders(<StoragePage search={{ id: 'a.txt' }} />, { client });

    await screen.findByRole('table');
    // Persistent destructive actions stay low-emphasis; the danger emphasis lives in the
    // ConfirmDialog's confirm button.
    const resourceDelete = await screen.findByRole('button', { name: 'Delete a.txt' });
    expect(resourceDelete).toHaveClass('tai-btn-ghost');
    expect(resourceDelete).not.toHaveClass('tai-btn-danger');

    const dirDelete = screen.getByRole('button', { name: 'Delete files under reports' });
    expect(dirDelete).toHaveClass('tai-btn-ghost');
    expect(dirDelete).not.toHaveClass('tai-btn-danger');
  });

  it('deletes a directory from its folder action and invalidates the list', async () => {
    const user = userEvent.setup();
    const list = vi
      .fn()
      .mockResolvedValueOnce({
        resources: [storedFile('reports/x.csv')],
      })
      .mockResolvedValue({ resources: [] });
    const delDir = vi.fn().mockResolvedValue({ dir: 'reports', deleted: true });
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: list,
      deleteStorageDir: delDir,
    });
    renderWithProviders(<StoragePage search={{}} />, { client });

    await screen.findByRole('table');
    // The delete-directory action rides the `reports` folder row for its own prefix.
    await user.click(screen.getByRole('button', { name: 'Delete files under reports' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete files' });
    expect(dialog).toHaveTextContent(
      "Delete your files under reports? Other people's files there stay. This cannot be undone.",
    );
    await user.click(within(dialog).getByRole('button', { name: 'Delete files' }));

    await waitFor(() => {
      expect(delDir).toHaveBeenCalledWith('reports');
    });
    await waitFor(() => {
      expect(list).toHaveBeenCalledTimes(2);
    });
  });

  it.each([
    ['storage', true, "Delete your files under d? Other people's files there stay."],
    ['storage', false, 'Delete every file under d?'],
    ['templates', true, "Delete your files under d? Other people's files there stay."],
    ['templates', false, 'Delete every file under d?'],
  ] as const)(
    'says on the %s door, access control %s, which files a directory delete removes',
    async (surface, accessControl, sentence) => {
      const user = userEvent.setup();
      const client = stubClient({
        getStorageInfo: vi.fn().mockResolvedValue({ ...presentInfo, surfaces: [surface] }),
        listStorageResources: vi.fn().mockResolvedValue({
          resources: [storedFile('d/a.txt'), storedFile('d/b.txt', { owner: 'u-other' })],
        }),
        listTemplates: vi.fn().mockResolvedValue(['d/a.txt', 'd/b.txt']),
      });
      renderWithProviders(<StoragePage search={{}} />, {
        client,
        projection: fullProjection({ access_control_enabled: accessControl }),
      });

      await user.click(await screen.findByRole('button', { name: 'Delete files under d' }));
      const dialog = await screen.findByRole('dialog', { name: 'Delete files' });
      expect(within(dialog).getByText(/^Delete .* under/)).toHaveTextContent(
        `${sentence} This cannot be undone.`,
      );
      expect(within(dialog).getByRole('button', { name: 'Delete files' })).toBeEnabled();
    },
  );

  it('renders a rejected directory delete verbatim in the dialog', async () => {
    const user = userEvent.setup();
    const message = "directory 'reports' could not be removed";
    const client = stubClient({
      getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
      listStorageResources: vi.fn().mockResolvedValue({
        resources: [storedFile('reports/x.csv')],
      }),
      deleteStorageDir: vi.fn().mockRejectedValue(new Error(message)),
    });
    renderWithProviders(<StoragePage search={{}} />, { client });

    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Delete files under reports' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete files' }));

    expect(await within(dialog).findByText(message)).toBeInTheDocument();
  });
});

describe('StoragePage — a write that ends after its dialog was cancelled', () => {
  /** The page over a router whose navigation really moves its search. */
  function openPage(overrides: StubApiClient, initial: RouteSearch<'storage'> = {}) {
    let move: ((next: RouteSearch<'storage'>) => void) | undefined;
    function Page(): ReactNode {
      const [search, setSearch] = useState(initial);
      move = setSearch;
      return <StoragePage search={search} />;
    }
    const navigate = vi.fn((_token: string, next?: RouteSearch<'storage'>) => {
      move?.(next ?? {});
    });
    renderWithProviders(<Page />, {
      client: {
        getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
        listStorageResources: vi.fn().mockResolvedValue({
          resources: [storedFile('a.txt'), storedFile('b.txt'), storedFile('notes/c.txt')],
        }),
        readStorageResource: vi.fn((id: string) => Promise.resolve(textEntry(id))),
        ...overrides,
      },
      projection: fullProjection(),
      navigate,
    });
    return { navigate, user: userEvent.setup({ delay: null, pointerEventsCheck: 0 }) };
  }
  type User = ReturnType<typeof openPage>['user'];

  async function confirm(user: User, opener: string, act: string): Promise<void> {
    await user.click(await screen.findByRole('button', { name: opener }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: act }));
    await cancelDialog(screen.getByRole('dialog'));
  }

  async function openUpload(user: User) {
    await user.click(await screen.findByRole('button', { name: 'Upload' }));
    return within(await screen.findByRole('dialog'));
  }

  async function uploadText(user: User): Promise<void> {
    const dialog = await openUpload(user);
    await user.type(dialog.getByLabelText('Resource id'), 'sent.txt');
    await user.type(dialog.getByLabelText('Text content'), 'sent');
    await user.click(dialog.getByRole('button', { name: 'Upload' }));
    await cancelDialog(screen.getByRole('dialog'));
  }

  it('leaves the upload opened since, and what is typed there, where a text upload lands', async () => {
    const upload = heldWrite();
    const { user } = openPage({ uploadStorageResource: upload.write });
    await uploadText(user);
    const next = await openUpload(user);
    await user.type(next.getByLabelText('Resource id'), 'typed.txt');

    await upload.land({ id: 'sent.txt' });
    expect(screen.getByLabelText('Resource id')).toHaveValue('typed.txt');
  });

  it('leaves the upload opened since, and what is typed there, where a batch of files lands', async () => {
    const upload = heldWrite();
    const { user } = openPage({ uploadStorageResource: upload.write });
    const dialog = await openUpload(user);
    await user.click(dialog.getByRole('radio', { name: 'Files' }));
    await user.upload(dialog.getByLabelText('Choose files'), new File(['x'], 'x.txt'));
    await user.click(dialog.getByRole('button', { name: 'Upload' }));
    await waitFor(() => {
      expect(upload.write).toHaveBeenCalledTimes(1);
    });
    await cancelDialog(screen.getByRole('dialog'));
    const next = await openUpload(user);
    await user.type(next.getByLabelText('Resource id'), 'typed.txt');

    await upload.land({ id: 'x.txt' });
    expect(screen.getByLabelText('Resource id')).toHaveValue('typed.txt');
  });

  it('leaves the person on the resource they opened since where a delete lands', async () => {
    const remove = heldWrite();
    const { user, navigate } = openPage({ deleteStorageResource: remove.write }, { id: 'a.txt' });
    await confirm(user, 'Delete a.txt', 'Delete');
    await user.click(screen.getByRole('link', { name: 'Open b.txt' }));
    await screen.findByRole('heading', { level: 2, name: 'b.txt' });
    navigate.mockClear();

    await remove.land({ id: 'a.txt', deleted: true });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('leaves the person on the resource they opened since where a directory delete lands', async () => {
    const remove = heldWrite();
    const { user, navigate } = openPage({ deleteStorageDir: remove.write }, { id: 'notes/c.txt' });
    await user.click(await screen.findByRole('button', { name: 'All resources' }));
    await confirm(user, 'Delete files under notes', 'Delete files');
    await user.click(screen.getByRole('link', { name: 'Open b.txt' }));
    await screen.findByRole('heading', { level: 2, name: 'b.txt' });
    navigate.mockClear();

    await remove.land({ dir: 'notes', deleted: true });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('leaves the directory confirm opened since where a directory delete lands', async () => {
    const remove = heldWrite();
    const { user } = openPage({ deleteStorageDir: remove.write });
    await confirm(user, 'Delete files under notes', 'Delete files');
    await user.click(screen.getByRole('button', { name: 'Delete files under notes' }));

    await remove.land({ dir: 'notes', deleted: true });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('says a refused delete under the header until the next dialog opens', async () => {
    const remove = heldWrite();
    const { user } = openPage({ deleteStorageResource: remove.write }, { id: 'a.txt' });
    await confirm(user, 'Delete a.txt', 'Delete');

    await remove.refuse(new ApiError('the store is read-only', 409));
    const line = 'Could not delete file a.txt: the store is read-only';
    expect(screen.getByText(line)).toBeInTheDocument();
    await openUpload(user);
    expect(screen.queryByText(line)).not.toBeInTheDocument();
  });

  it('says a refused directory delete under the header', async () => {
    const remove = heldWrite();
    const { user } = openPage({ deleteStorageDir: remove.write });
    await confirm(user, 'Delete files under notes', 'Delete files');

    await remove.refuse(new ApiError('the store is read-only', 409));
    expect(
      screen.getByText('Could not delete the files under notes: the store is read-only'),
    ).toBeInTheDocument();
  });

  it('says a refused text upload under the header', async () => {
    const upload = heldWrite();
    const { user } = openPage({ uploadStorageResource: upload.write });
    await uploadText(user);

    await upload.refuse(new ApiError('the store is read-only', 409));
    expect(
      screen.getByText('Could not upload sent.txt: the store is read-only'),
    ).toBeInTheDocument();
  });

  it('says each refused file of a batch under the header', async () => {
    const first = heldWrite();
    const uploadStorageResource = vi
      .fn()
      .mockImplementationOnce(first.write)
      .mockRejectedValueOnce(new ApiError('too large', 413));
    const { user } = openPage({ uploadStorageResource });
    const dialog = await openUpload(user);
    await user.click(dialog.getByRole('radio', { name: 'Files' }));
    await user.upload(dialog.getByLabelText('Choose files'), [
      new File(['x'], 'x.txt'),
      new File(['y'], 'y.txt'),
    ]);
    await user.click(dialog.getByRole('button', { name: 'Upload' }));
    await waitFor(() => {
      expect(uploadStorageResource).toHaveBeenCalledTimes(1);
    });
    await cancelDialog(screen.getByRole('dialog'));

    await first.refuse(new ApiError('the store is read-only', 409));
    expect(
      await screen.findByText(
        'Could not upload 2 files: x.txt: the store is read-only; y.txt: too large',
      ),
    ).toBeInTheDocument();
  });
});

describe('Storage read through the storage door and written through the templates door', () => {
  const admitted = [
    apiRoutes.get_api_storage_resources,
    apiRoutes.post_api_upload_template,
    apiRoutes.post_api_delete_template,
    apiRoutes.post_api_delete_template_dir,
  ];

  /** The page over a list that holds `before` until a write, then `after`. */
  function openPage(before: string[], after: string[], search: RouteSearch<'storage'> = {}) {
    let held = before;
    const write = () => {
      held = after;
      return Promise.resolve({} as never);
    };
    renderWithProviders(<StoragePage search={search} />, {
      client: stubClient({
        getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
        listStorageResources: vi.fn(() =>
          Promise.resolve({ resources: held.map((id) => storedFile(id)) }),
        ),
        readStorageResource: vi.fn((id: string) => Promise.resolve(textEntry(id))),
        uploadTemplate: vi.fn(write),
        deleteTemplate: vi.fn(write),
        deleteTemplateDir: vi.fn(write),
      }),
      projection: scopedProjection(admitted.map(({ method, path }) => [method, path] as const)),
    });
    return userEvent.setup();
  }

  it('shows an uploaded file in the list', async () => {
    const user = openPage(['a.txt'], ['a.txt', 'b.txt']);
    await screen.findByRole('link', { name: 'Open a.txt' });
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.type(dialog.getByLabelText('Resource id'), 'b.txt');
    await user.type(dialog.getByLabelText('Text content'), 'x');
    await user.click(dialog.getByRole('button', { name: 'Upload' }));
    expect(await screen.findByRole('link', { name: 'Open b.txt' })).toBeInTheDocument();
  });

  it('drops a deleted file from the list', async () => {
    const user = openPage(['a.txt', 'b.txt'], ['b.txt'], { id: 'a.txt' });
    await user.click(await screen.findByRole('button', { name: 'Delete a.txt' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Open a.txt' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Open b.txt' })).toBeInTheDocument();
  });

  it('drops the files of a deleted directory from the list', async () => {
    const user = openPage(['d/a.txt', 'b.txt'], ['b.txt']);
    await user.click(await screen.findByRole('button', { name: 'Delete files under d' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete files' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'd' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Open b.txt' })).toBeInTheDocument();
  });
});

describe('a directory delete beside an open file', () => {
  it('leaves a file outside the directory, and what is typed there, as it is', async () => {
    const user = userEvent.setup();
    const readStorageResource = vi.fn((id: string) => Promise.resolve(textEntry(id)));
    renderWithProviders(<StoragePage search={{ id: 'reports.txt' }} />, {
      client: stubClient({
        getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
        listStorageResources: vi
          .fn()
          .mockResolvedValueOnce({
            resources: [storedFile('reports.txt'), storedFile('reports/x.csv')],
          })
          .mockResolvedValue({ resources: [storedFile('reports.txt')] }),
        readStorageResource,
        deleteStorageDir: vi.fn().mockResolvedValue({ dir: 'reports', deleted: true }),
      }),
    });
    const args = await screen.findByLabelText('Keyword arguments (JSON)');
    await user.clear(args);
    await user.type(args, '7');
    await user.click(screen.getByRole('button', { name: 'Delete files under reports' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete files' }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'reports' })).not.toBeInTheDocument();
    });
    await settleReads();
    expect(screen.getByLabelText('Keyword arguments (JSON)')).toBe(args);
    expect(args).toHaveValue('7');
    expect(readStorageResource).toHaveBeenCalledTimes(1);
  });
});

describe('a batch of files whose stored names are not read', () => {
  const UNCHECKED =
    'The stored names could not be checked. A file whose id is already stored is overwritten.';

  async function chooseFile(overrides: StubApiClient, projection = fullProjection()) {
    const user = userEvent.setup();
    const upload = vi.fn().mockResolvedValue({ stored: true });
    renderWithProviders(<StoragePage search={{}} />, {
      client: stubClient({
        getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
        uploadStorageResource: upload,
        ...overrides,
      }),
      projection,
    });
    await user.click(await screen.findByRole('button', { name: 'Upload' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('radio', { name: 'Files' }));
    await user.upload(dialog.getByLabelText('Choose files'), new File(['abc'], 'a.txt'));
    return { user, dialog, upload, submit: dialog.getByRole('button', { name: 'Upload' }) };
  }

  it('waits while the list is on its way', async () => {
    const { user, dialog, upload, submit } = await chooseFile({
      listStorageResources: vi.fn(() => new Promise<never>(() => undefined)),
    });
    expect(
      dialog.getByText('Checking the stored names. The upload waits for them.'),
    ).toBeInTheDocument();
    expect(submit).toBeDisabled();
    await user.click(submit);
    expect(upload).not.toHaveBeenCalled();
  });

  it('goes on, unchecked and said so, where the list failed', async () => {
    const { user, dialog, upload, submit } = await chooseFile({
      listStorageResources: vi.fn().mockRejectedValue(new ApiError('the list is down', 503)),
    });
    expect(await dialog.findByText(UNCHECKED)).toBeInTheDocument();
    await user.click(submit);
    await waitFor(() => {
      expect(upload).toHaveBeenCalledTimes(1);
    });
  });

  it('goes on, unchecked and said so, where no list is granted', async () => {
    const { method, path } = apiRoutes.post_api_storage_resources;
    const { user, dialog, upload, submit } = await chooseFile(
      {},
      scopedProjection([[method, path]]),
    );
    expect(dialog.getByText(UNCHECKED)).toBeInTheDocument();
    await user.click(submit);
    await waitFor(() => {
      expect(upload).toHaveBeenCalledTimes(1);
    });
  });
});

describe('a second batch while the list is read again after the first', () => {
  async function secondBatch(reread: () => Promise<never>) {
    const user = userEvent.setup();
    const upload = vi.fn().mockResolvedValue({ stored: true });
    renderWithProviders(<StoragePage search={{}} />, {
      client: stubClient({
        getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
        listStorageResources: vi
          .fn()
          .mockResolvedValueOnce({ resources: [] })
          .mockImplementation(reread),
        uploadStorageResource: upload,
      }),
    });
    await screen.findByText('No resources');
    const choose = async () => {
      await user.click(screen.getByRole('button', { name: 'Upload' }));
      const dialog = within(await screen.findByRole('dialog'));
      await user.click(dialog.getByRole('radio', { name: 'Files' }));
      await user.upload(dialog.getByLabelText('Choose files'), new File(['abc'], 'a.txt'));
      return dialog;
    };
    const first = await choose();
    await user.click(first.getByRole('button', { name: 'Upload' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    return { upload, dialog: await choose() };
  }

  it('waits for the list', async () => {
    const { upload, dialog } = await secondBatch(() => new Promise<never>(() => undefined));
    expect(
      dialog.getByText('Checking the stored names. The upload waits for them.'),
    ).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Upload' })).toBeDisabled();
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('says that it overwrites where the list could not be read again', async () => {
    const { dialog } = await secondBatch(() =>
      Promise.reject(new ApiError('the list is down', 503)),
    );
    expect(
      await dialog.findByText(
        'The stored names could not be checked. A file whose id is already stored is overwritten.',
      ),
    ).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Upload' })).toBeEnabled();
  });
});

describe('UploadDialog while an upload runs', () => {
  async function openUpload(upload: ReturnType<typeof heldWrite>['write']) {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    renderWithProviders(<StoragePage search={{}} />, {
      client: stubClient({
        getStorageInfo: vi.fn().mockResolvedValue(presentInfo),
        listStorageResources: vi.fn().mockResolvedValue({ resources: [] }),
        uploadStorageResource: upload,
      }),
    });
    await screen.findByText('No resources');
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    return { user, dialog: screen.getByRole('dialog') };
  }

  /** Neither mode can be picked, and Cancel can. */
  function expectHeld(dialog: HTMLElement): void {
    expect(within(dialog).getByRole('radio', { name: 'Text' })).toBeDisabled();
    expect(within(dialog).getByRole('radio', { name: 'Files' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeEnabled();
  }

  it('says so on the text form, whose mode cannot change', async () => {
    const upload = heldWrite();
    const { user, dialog } = await openUpload(upload.write);
    await user.type(within(dialog).getByLabelText('Resource id'), 'note.txt');
    await user.type(within(dialog).getByLabelText('Text content'), 'hello');
    await user.click(within(dialog).getByRole('button', { name: 'Upload' }));

    expect(within(dialog).getByRole('button', { name: 'Uploading…' })).toBeInTheDocument();
    expectHeld(dialog);
  });

  it('keeps the batch it sends: neither the mode nor the files can change', async () => {
    const upload = heldWrite();
    const { user, dialog } = await openUpload(upload.write);
    await user.click(within(dialog).getByRole('radio', { name: 'Files' }));
    await user.upload(
      within(dialog).getByLabelText('Choose files'),
      new File(['abc'], 'a.txt', { type: 'text/plain' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Upload' }));
    await waitFor(() => {
      expect(upload.write).toHaveBeenCalledTimes(1);
    });

    expect(within(dialog).getByLabelText('Choose files')).toBeDisabled();
    expectHeld(dialog);
  });
});
