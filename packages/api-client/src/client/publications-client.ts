/** The publications sub-client: the records, their versions and settings, and the deployment's publishing facts. */
import { type ApiPathTemplate, apiRoutes, buildPath } from '../generated/api-routes';
import type {
  PublicationCreate,
  PublicationRename,
  PublicationSettingsSave,
  ShareRequest,
  VersionGoLive,
  VersionPublish,
} from '../schemas';
import * as s from '../schemas';
import type { Transport } from './transport';

/** One uploaded file and its path in the version. */
export interface VersionUploadFile {
  readonly path: string;
  readonly content: Blob;
}

/** A publish of uploaded files. */
export interface VersionUploadBody extends Pick<
  VersionPublish,
  'live' | 'kind' | 'start' | 'port'
> {
  readonly files: readonly VersionUploadFile[];
}

/** The form an upload is sent as: a text part per option given, then the files, each named by its path. */
function uploadForm({ files, live, kind, start, port }: VersionUploadBody): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries({ live, kind, start, port })) {
    if (value !== undefined && value !== null) form.append(name, String(value));
  }
  for (const { path, content } of files) form.append('file', content, path);
  return form;
}

export function publicationsClient(t: Transport) {
  const { req } = t;
  const publicationPath = (route: ApiPathTemplate, name: string) => buildPath(route, { name });
  return {
    listPublications: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_publications.path, s.publicationListing, { signal }),
    createPublication: (body: PublicationCreate) =>
      req(apiRoutes.post_api_publications.path, s.publication, { method: 'POST', body }),
    getPublication: (name: string, signal?: AbortSignal) =>
      req(publicationPath(apiRoutes.get_api_publications_name.path, name), s.publication, {
        signal,
      }),
    deletePublication: (name: string) =>
      req(
        publicationPath(apiRoutes.delete_api_publications_name.path, name),
        s.publicationDeleted,
        { method: 'DELETE' },
      ),
    listPublicationVersions: (name: string, signal?: AbortSignal) =>
      req(
        publicationPath(apiRoutes.get_api_publications_name_versions.path, name),
        s.publicationVersions,
        { signal },
      ),
    /** Publish a version, making the publication where none has the name and the body gives a `kind`. */
    publishVersion: (name: string, body: VersionPublish | VersionUploadBody) =>
      req(
        publicationPath(apiRoutes.post_api_publications_name_versions.path, name),
        s.publishedVersion,
        { method: 'POST', body: 'files' in body ? uploadForm(body) : body },
      ),
    goLive: (name: string, body: VersionGoLive) =>
      req(publicationPath(apiRoutes.post_api_publications_name_live.path, name), s.publication, {
        method: 'POST',
        body,
      }),
    renamePublication: (name: string, body: PublicationRename) =>
      req(publicationPath(apiRoutes.post_api_publications_name_rename.path, name), s.publication, {
        method: 'POST',
        body,
      }),
    savePublicationSettings: (name: string, body: PublicationSettingsSave) =>
      req(
        publicationPath(apiRoutes.put_api_publications_name_settings.path, name),
        s.savedPublicationSettings,
        { method: 'PUT', body },
      ),
    sharePublication: (name: string, body: ShareRequest) =>
      req(publicationPath(apiRoutes.post_api_publications_name_share.path, name), s.publication, {
        method: 'POST',
        body,
      }),
    unsharePublication: (name: string) =>
      req(publicationPath(apiRoutes.post_api_publications_name_unshare.path, name), s.publication, {
        method: 'POST',
      }),
    getPublicationApp: (name: string, signal?: AbortSignal) =>
      req(publicationPath(apiRoutes.get_api_publications_name_app.path, name), s.publicationApp, {
        signal,
      }),
    getPublishing: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_publishing.path, s.publishingFacts, { signal }),
  };
}
