/** What each grant offers on the Storage screen: every write reads the route it sends, so a key
 * admitting one is offered that one and no other, "Share…" standing for a share and an unshare;
 * on the storage door, opening and downloading read the list's grant. */
import { ApiError, apiRoutes } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { StoragePage } from './StoragePage';
import {
  renderWithProviders,
  scopedProjection,
  storedFile,
  type StubApiClient,
} from './test-utils';

const ID = 'd/m.md';
const INFO = { present: true as const, provider: 'LocalStorage', module: 'plugin.storage' };
const ENTRY = { kind: 'text' as const, id: ID, content_type: 'text/plain', size: 1, content: 'x' };

interface Route {
  readonly method: string;
  readonly path: string;
}

/** The names of the acts drawn now. */
const drawnActs = (): string[] =>
  screen
    .queryAllByRole('button', { name: /^(Upload|Download |Share |Publish |Delete )/ })
    .map((button) => button.getAttribute('aria-label') ?? button.textContent);

/** The acts offered to a session admitting `routes`: on the open file, then on its folder's row. */
async function offeredActs(client: StubApiClient, routes: readonly Route[]): Promise<string[]> {
  const options = {
    client,
    projection: scopedProjection(routes.map(({ method, path }) => [method, path] as const)),
  };
  const file = renderWithProviders(<StoragePage search={{ id: ID }} />, options);
  const detail = await screen.findByRole('region', { name: ID });
  await within(detail).findByRole('heading', { name: 'Content' });
  await screen.findByRole('link', { name: `Open ${ID}` });
  const onFile = drawnActs();
  file.unmount();

  renderWithProviders(<StoragePage search={{}} />, options);
  await within(await screen.findByRole('table')).findByText('d');
  return [...new Set([...onFile, ...drawnActs()])];
}

describe('Storage — one act per grant, on the storage door', () => {
  const client: StubApiClient = {
    getStorageInfo: vi.fn().mockResolvedValue({ ...INFO, surfaces: ['storage'] }),
    listStorageResources: vi.fn().mockResolvedValue({ resources: [storedFile(ID)] }),
    readStorageResource: vi.fn().mockResolvedValue(ENTRY),
  };

  it.each([
    ['nothing else', [], []],
    ['uploads', [apiRoutes.post_api_storage_resources], ['Upload']],
    ['shares', [apiRoutes.post_api_storage_resources_resource_id_share], [`Share ${ID}`]],
    ['unshares', [apiRoutes.post_api_storage_resources_resource_id_unshare], [`Share ${ID}`]],
    ['file deletes', [apiRoutes.delete_api_storage_resources_resource_id], [`Delete ${ID}`]],
    ['folder deletes', [apiRoutes.delete_api_storage_dirs_dir_path], ['Delete files under d']],
    ['publishes', [apiRoutes.post_api_publications_name_versions], [`Publish ${ID}`, 'Publish d']],
  ] as const)('a key admitting the list and %s', async (_name, admitted, offered) => {
    const acts = await offeredActs(client, [apiRoutes.get_api_storage_resources, ...admitted]);
    expect(new Set(acts)).toEqual(new Set([`Download ${ID}`, ...offered]));
  });

  it('a key admitting the list and unshares unshares a shared file', async () => {
    const user = userEvent.setup();
    const unshareFile = vi.fn().mockResolvedValue({});
    const list = apiRoutes.get_api_storage_resources;
    const unshare = apiRoutes.post_api_storage_resources_resource_id_unshare;
    renderWithProviders(<StoragePage search={{ id: ID }} />, {
      client: {
        ...client,
        listStorageResources: vi
          .fn()
          .mockResolvedValue({ resources: [storedFile(ID, { shared_with: '*' })] }),
        listPrincipals: vi.fn().mockRejectedValue(new ApiError('outside your access', 403)),
        getMyLimits: vi.fn().mockResolvedValue({ share_with_everyone: true }),
        unshareFile,
      },
      projection: scopedProjection([
        [list.method, list.path],
        [unshare.method, unshare.path],
      ]),
    });

    await user.click(await screen.findByRole('button', { name: `Share ${ID}` }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Unshare' }),
    );
    expect(unshareFile).toHaveBeenCalledExactlyOnceWith(ID);
  });

  const LIST_ONLY = scopedProjection([['GET', apiRoutes.get_api_storage_resources.path]]);
  const OPENING_LINE = /^Opening a stored object needs/;

  it('a key admitting the list alone opens and downloads a file', async () => {
    const user = userEvent.setup();
    const readStorageResource = vi.fn().mockResolvedValue({ ...ENTRY, content: 'the body' });
    const downloadStorageResource = vi.fn().mockRejectedValue(new Error('download refused'));
    renderWithProviders(<StoragePage search={{ id: ID }} />, {
      client: { ...client, readStorageResource, downloadStorageResource },
      projection: LIST_ONLY,
    });

    expect(await screen.findByText('the body')).toBeInTheDocument();
    expect(readStorageResource).toHaveBeenCalledWith(ID, expect.anything());
    expect(screen.queryByText(OPENING_LINE)).not.toBeInTheDocument();
    await screen.findByRole('link', { name: `Open ${ID}` });
    expect(drawnActs()).toEqual([`Download ${ID}`]);

    await user.click(screen.getByRole('button', { name: `Download ${ID}` }));
    expect(downloadStorageResource).toHaveBeenCalledWith(ID);
    expect(await screen.findByText('download refused')).toBeInTheDocument();
  });

  it("a key admitting the list alone reads the server's refusal of a file", async () => {
    renderWithProviders(<StoragePage search={{ id: ID }} />, {
      client: {
        ...client,
        readStorageResource: vi.fn().mockRejectedValue(new ApiError('not in your folder', 403)),
      },
      projection: LIST_ONLY,
    });

    expect(await screen.findByText('not in your folder')).toBeInTheDocument();
    expect(screen.queryByText(OPENING_LINE)).not.toBeInTheDocument();
  });
});

describe('Storage — one act per grant, on the templates door', () => {
  it.each([
    ['file deletes', apiRoutes.post_api_delete_template, [`Delete ${ID}`]],
    ['folder deletes', apiRoutes.post_api_delete_template_dir, ['Delete files under d']],
    ['publishes', apiRoutes.post_api_publications_name_versions, [`Publish ${ID}`, 'Publish d']],
  ] as const)('a key admitting the reads and %s', async (_name, admitted, offered) => {
    const client: StubApiClient = {
      getStorageInfo: vi.fn().mockResolvedValue({ ...INFO, surfaces: ['templates'] }),
      listTemplates: vi.fn().mockResolvedValue([ID]),
      getTemplate: vi.fn().mockResolvedValue({ ...ENTRY, schema: {}, schema_error: null }),
    };
    expect(
      await offeredActs(client, [
        apiRoutes.get_api_templates,
        apiRoutes.post_api_template,
        admitted,
      ]),
    ).toEqual(offered);
  });
});

describe('Storage — the upload grant', () => {
  const INVITATION = 'The storage provider holds no objects yet. Upload one to get started.';
  const NO_OBJECTS = 'The storage provider holds no objects yet.';
  const UPLOAD_LINE = 'Uploading is outside your access.';
  const LIST = apiRoutes.get_api_storage_resources;
  const TEMPLATES = apiRoutes.get_api_templates;

  function renderList(routes: readonly Route[], ids: readonly string[] = []) {
    renderWithProviders(<StoragePage search={{}} />, {
      client: {
        getStorageInfo: vi.fn().mockResolvedValue({ ...INFO, surfaces: ['storage', 'templates'] }),
        listStorageResources: vi
          .fn()
          .mockResolvedValue({ resources: ids.map((id) => storedFile(id)) }),
        listTemplates: vi.fn().mockResolvedValue(ids),
      },
      projection: scopedProjection(routes.map(({ method, path }) => [method, path] as const)),
    });
  }

  it.each([
    ['storage', [LIST, apiRoutes.post_api_storage_resources]],
    ['templates', [TEMPLATES, apiRoutes.post_api_upload_template]],
  ] as const)('an empty %s list invites a caller who may upload', async (_door, routes) => {
    renderList(routes);
    expect(await screen.findByText('No resources')).toBeInTheDocument();
    expect(screen.getByText(INVITATION)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload' })).toBeInTheDocument();
    expect(screen.queryByText(UPLOAD_LINE)).not.toBeInTheDocument();
  });

  it.each([
    ['storage', LIST],
    ['templates', TEMPLATES],
  ] as const)('an empty %s list invites no caller who may not', async (_door, list) => {
    renderList([list]);
    expect(await screen.findByText('No resources')).toBeInTheDocument();
    expect(screen.getByText(NO_OBJECTS)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Upload' })).not.toBeInTheDocument();
  });

  it('says uploading is outside the access under the header, over a list with files too', async () => {
    renderList([LIST], [ID]);
    const line = await screen.findByText(UPLOAD_LINE);
    await screen.findByRole('table');
    const heading = screen.getByRole('heading', { level: 1, name: 'Storage' });
    expect(heading.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      line.compareDocumentPosition(screen.getByText('Provider')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('says nothing of uploading where no list is served', async () => {
    renderList([]);
    expect(await screen.findByText('Storage is not served here')).toBeInTheDocument();
    expect(screen.queryByText(UPLOAD_LINE)).not.toBeInTheDocument();
  });
});
