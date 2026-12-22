/** What each grant offers on the Storage screen: every act reads the route it sends, so a key
 * admitting one act is offered that act and no other. */
import { apiRoutes } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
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
    .queryAllByRole('button', { name: /^(Upload|Download |Share |Delete )/ })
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
    ['downloads', [apiRoutes.get_api_storage_resources_resource_id_content], [`Download ${ID}`]],
    ['shares', [apiRoutes.post_api_storage_resources_resource_id_share], [`Share ${ID}`]],
    ['file deletes', [apiRoutes.delete_api_storage_resources_resource_id], [`Delete ${ID}`]],
    ['folder deletes', [apiRoutes.delete_api_storage_dirs_dir_path], ['Delete files under d']],
  ] as const)('a key admitting the reads and %s', async (_name, admitted, offered) => {
    expect(
      await offeredActs(client, [
        apiRoutes.get_api_storage_resources,
        apiRoutes.get_api_storage_entries_resource_id,
        ...admitted,
      ]),
    ).toEqual(offered);
  });

  it('a key admitting the list and not the entry is told so, and sends no read', async () => {
    const readStorageResource = vi.fn();
    renderWithProviders(<StoragePage search={{ id: ID }} />, {
      client: { ...client, readStorageResource },
      projection: scopedProjection([['GET', apiRoutes.get_api_storage_resources.path]]),
    });

    expect(await screen.findByText(/^Opening a stored object needs/)).toBeInTheDocument();
    expect(readStorageResource).not.toHaveBeenCalled();
  });
});

describe('Storage — one delete per grant, on the templates door', () => {
  it.each([
    ['file deletes', apiRoutes.post_api_delete_template, `Delete ${ID}`],
    ['folder deletes', apiRoutes.post_api_delete_template_dir, 'Delete files under d'],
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
    ).toEqual([offered]);
  });
});
