/**
 * The state-template upload: PUTs a parsed state-template document and its optional jq file
 * as the install body. A first upload (replace=false) never overwrites — a name clash (409)
 * comes back as `name-clash`, saying whether the stored template has a jq file, for the
 * caller's Replace confirm. A confirmed replace (replace=true) and every other failure raise.
 */
import { type ApiClient, ApiError, type StateTemplateBody } from '@tai42/api-client';
import { errorMessage, type RouteUnauthorized } from '@tai42/studio-sdk';

import type { UploadJqFile } from './readUploadSelection';

/**
 * One template upload. `jq` is the text of the jq file to install; `null` installs none (a
 * replace removes the stored one); omitted installs none on a first upload and keeps the stored
 * one on a replace.
 */
export interface StateTemplateUpload {
  readonly document: Record<string, unknown>;
  readonly jq?: string | null;
}

export type StateTemplateUploadOutcome =
  { readonly kind: 'installed' } | { readonly kind: 'name-clash'; readonly storedJq: boolean };

/**
 * A first upload that clashed with a stored template, waiting on the operator's Replace
 * confirm: the parsed document, the jq file chosen with it, and whether the stored template
 * has a jq file.
 */
export interface PendingTemplateReplace {
  readonly name: string;
  readonly document: Record<string, unknown>;
  readonly jq?: UploadJqFile;
  readonly storedJq: boolean;
}

/**
 * The stored text of the template's jq file, `null` when it has none. A failure raises as an
 * error naming the template, which the mutation cache does not read as a 401, so the read
 * routes its own.
 */
async function readStoredJq(
  api: ApiClient,
  routeUnauthorized: RouteUnauthorized,
  name: string,
): Promise<string | null> {
  try {
    return (await routeUnauthorized(() => api.getStateTemplate(name))).jq;
  } catch (error) {
    throw new Error(`Could not read the stored template '${name}': ${errorMessage(error)}`, {
      cause: error,
    });
  }
}

export async function uploadStateTemplate(
  api: ApiClient,
  routeUnauthorized: RouteUnauthorized,
  name: string,
  upload: StateTemplateUpload,
  replace: boolean,
): Promise<StateTemplateUploadOutcome> {
  const document = upload.document as unknown as StateTemplateBody;
  // The install body replaces the stored jq file too, so keeping it means sending it back
  // as stored at the moment of the replace.
  const jq =
    replace && upload.jq === undefined
      ? await readStoredJq(api, routeUnauthorized, name)
      : upload.jq;
  try {
    await api.putStateTemplate(name, jq === undefined ? { document } : { document, jq }, replace);
  } catch (error) {
    if (!replace && error instanceof ApiError && error.status === 409) {
      return {
        kind: 'name-clash',
        storedJq: (await readStoredJq(api, routeUnauthorized, name)) !== null,
      };
    }
    throw error;
  }
  return { kind: 'installed' };
}
