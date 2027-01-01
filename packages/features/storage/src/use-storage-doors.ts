/**
 * The Storage screen's doors: which API each action goes through, folded from the
 * caller's capability projection and the surfaces the deployment mounts
 * (`storageInfo.surfaces`). The storage doors win where both reach; the templates
 * doors serve a caller holding only the templates grant.
 *
 * Each write reads the grant of its own route, a templated route by its template; Share… opens
 * both the share and the unshare, so either grant offers it. On the
 * storage door, opening and downloading a file read the list's grant: the projection decides
 * a templated route on one sample path, so it holds neither route for a key fenced to one
 * folder, whose files the server does serve. On the templates door, opening a file reads the
 * grant of the route it sends. The server stays the authority: a refusal shows as a loud
 * error.
 */
import { apiRoutes, type StorageInfo } from '@tai42/api-client';
import { coversWrite, useCapabilities } from '@tai42/studio-sdk';

export type StorageDoor = 'storage' | 'templates';

export interface StorageDoors {
  /** The door the id list loads through. */
  readonly list: StorageDoor | null;
  /** The door one object's detail loads through. */
  readonly entry: StorageDoor | null;
  readonly download: boolean;
  readonly upload: StorageDoor | null;
  /** The door one file's delete goes through. */
  readonly deleteFile: StorageDoor | null;
  /** The door a folder's delete goes through. */
  readonly deleteDir: StorageDoor | null;
  /** Whether a stored file's share or its unshare is reached, on the storage doors alone. */
  readonly share: boolean;
  /** Whether the caller reads the stored files, through either door, and may write publications. */
  readonly publish: boolean;
  readonly render: boolean;
  readonly clearCache: boolean;
  /** Whether the deployment mounts the templates doors. */
  readonly templatesMounted: boolean;
}

export function useStorageDoors(surfaces: StorageInfo['surfaces']): StorageDoors {
  const state = useCapabilities().state;
  const reaches = (
    surface: StorageDoor,
    route: { readonly path: string; readonly method: string },
  ): boolean => surfaces.includes(surface) && coversWrite(state, route.path, route.method);

  const pick = (onStorage: boolean, onTemplates: boolean): StorageDoor | null =>
    onStorage ? 'storage' : onTemplates ? 'templates' : null;

  const listsStorage = reaches('storage', apiRoutes.get_api_storage_resources);
  const entry = pick(listsStorage, reaches('templates', apiRoutes.post_api_template));
  const publish = apiRoutes.post_api_publications_name_versions;

  return {
    list: pick(listsStorage, reaches('templates', apiRoutes.get_api_templates)),
    entry,
    download: listsStorage,
    upload: pick(
      reaches('storage', apiRoutes.post_api_storage_resources),
      reaches('templates', apiRoutes.post_api_upload_template),
    ),
    deleteFile: pick(
      reaches('storage', apiRoutes.delete_api_storage_resources_resource_id),
      reaches('templates', apiRoutes.post_api_delete_template),
    ),
    deleteDir: pick(
      reaches('storage', apiRoutes.delete_api_storage_dirs_dir_path),
      reaches('templates', apiRoutes.post_api_delete_template_dir),
    ),
    share:
      reaches('storage', apiRoutes.post_api_storage_resources_resource_id_share) ||
      reaches('storage', apiRoutes.post_api_storage_resources_resource_id_unshare),
    publish: entry !== null && coversWrite(state, publish.path, publish.method),
    render: reaches('templates', apiRoutes.post_api_render_template),
    clearCache: reaches('templates', apiRoutes.post_api_clear_templates_cache),
    templatesMounted: surfaces.includes('templates'),
  };
}
