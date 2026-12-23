/**
 * Seeding and removing tool-metadata overlay data (`/api/tool-meta`) and presets through
 * the boot key's API, for the explorer suites that need stored folders, filed items and
 * tags. Every create has its remover; the removers record a failure softly, so a cleanup
 * in a `finally` block never hides the test's own failure.
 */
import { type APIRequestContext, expect } from '@playwright/test';

/** The JSON `data` of a successful API response. */
export async function dataOf<T>(
  response: Awaited<ReturnType<APIRequestContext['get']>>,
): Promise<T> {
  expect(response.ok(), `${response.url()} answered ${String(response.status())}`).toBe(true);
  return ((await response.json()) as { data: T }).data;
}

/** The ids of the stored folders named in `names`. */
export async function folderIdsNamed(
  api: APIRequestContext,
  names: readonly string[],
): Promise<string[]> {
  const overlay = await dataOf<{ folders: { id: string; name: string }[] }>(
    await api.get('/api/tool-meta'),
  );
  return overlay.folders.filter((folder) => names.includes(folder.name)).map((f) => f.id);
}

/** Create the root-level folder `name` through the API and return its id. */
export async function createFolder(api: APIRequestContext, name: string): Promise<string> {
  const record = await dataOf<{ id: string }>(
    await api.post('/api/tool-meta/folders', { data: { name, parent_id: null } }),
  );
  return record.id;
}

/** Delete a stored folder. A failure is recorded softly, so it never hides the test's own. */
export async function deleteFolder(api: APIRequestContext, id: string): Promise<void> {
  const response = await api.delete(`/api/tool-meta/folders/${id}`);
  expect
    .soft(response.ok(), `deleting folder ${id} answered ${String(response.status())}`)
    .toBe(true);
}

/** A tool's stored overlay row: the fields a filing test changes. */
export interface OverlayRow {
  readonly tool_name: string;
  readonly folder_id: string | null;
  readonly display_name: string | null;
}

/** Store the overlay fields of `tool` (its folder, tags, display name). */
export async function writeOverlayRow(
  api: APIRequestContext,
  tool: string,
  fields: { readonly folder_id?: string | null; readonly tags?: readonly string[] },
): Promise<void> {
  await dataOf(await api.patch(`/api/tool-meta/tools/${tool}`, { data: fields }));
}

/** Drop the overlay row of `tool` (idempotent). A failure is recorded softly, as above. */
export async function dropOverlayRow(api: APIRequestContext, tool: string): Promise<void> {
  const response = await api.delete(`/api/tool-meta/tools/${tool}`);
  expect
    .soft(response.ok(), `dropping the ${tool} overlay row answered ${String(response.status())}`)
    .toBe(true);
}

/** The stored overlay row of `tool`, or `undefined` where it has none. */
export async function overlayRowOf(
  api: APIRequestContext,
  tool: string,
): Promise<OverlayRow | undefined> {
  const overlay = await dataOf<{ meta: OverlayRow[] }>(await api.get('/api/tool-meta'));
  return overlay.meta.find((row) => row.tool_name === tool);
}

/**
 * Put the folder and display name of `tool` back to those of `row`, the row read before the
 * test filed it; a tool that had no row loses the one the test made. A failure is recorded
 * softly, as above.
 */
export async function restoreOverlayRow(
  api: APIRequestContext,
  tool: string,
  row: OverlayRow | undefined,
): Promise<void> {
  if (row === undefined) return dropOverlayRow(api, tool);
  const response = await api.patch(`/api/tool-meta/tools/${tool}`, {
    data: { folder_id: row.folder_id, display_name: row.display_name },
  });
  expect
    .soft(response.ok(), `restoring the ${tool} overlay row answered ${String(response.status())}`)
    .toBe(true);
}

/** Create the preset `name` over `baseTool`. */
export async function createPreset(
  api: APIRequestContext,
  name: string,
  baseTool: string,
  description: string,
): Promise<void> {
  await dataOf(
    await api.post('/api/presets', { data: { name, base_tool: baseTool, description } }),
  );
}

/** Poll until the preset reads back (the store commits and reloads a beat after the create). */
export async function awaitPreset(api: APIRequestContext, name: string): Promise<void> {
  await expect
    .poll(async () => (await api.get(`/api/presets/${name}`)).status(), { timeout: 10_000 })
    .toBe(200);
}

/** Delete the preset `name`. A failure is recorded softly, as above. */
export async function deletePreset(api: APIRequestContext, name: string): Promise<void> {
  const response = await api.delete(`/api/presets/${name}`);
  expect
    .soft(response.ok(), `deleting preset ${name} answered ${String(response.status())}`)
    .toBe(true);
}
