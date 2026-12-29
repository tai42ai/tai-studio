/** The sandbox sub-client: the sandbox identity with its resolved policy, and the sandbox profiles. */
import { apiRoutes, buildPath } from '../generated/api-routes';
import {
  sandboxInfo,
  sandboxProfile,
  type SandboxProfileCreate,
  sandboxProfileDeleted,
  type SandboxProfileEdit,
  sandboxProfileList,
} from '../schemas/sandbox';
import { sharedRecord, type ShareRequest } from '../schemas/sharing';
import type { Transport } from './transport';

export function sandboxClient(t: Transport) {
  const { req } = t;
  return {
    getSandbox: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_sandbox.path, sandboxInfo, { signal }),
    listSandboxProfiles: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_sandbox_profiles.path, sandboxProfileList, { signal }),
    getSandboxProfile: (name: string, signal?: AbortSignal) =>
      req(buildPath(apiRoutes.get_api_sandbox_profiles_name.path, { name }), sandboxProfile, {
        signal,
      }),
    createSandboxProfile: (body: SandboxProfileCreate) =>
      req(apiRoutes.post_api_sandbox_profiles.path, sandboxProfile, { method: 'POST', body }),
    editSandboxProfile: (name: string, body: SandboxProfileEdit) =>
      req(buildPath(apiRoutes.put_api_sandbox_profiles_name.path, { name }), sandboxProfile, {
        method: 'PUT',
        body,
      }),
    deleteSandboxProfile: (name: string) =>
      req(
        buildPath(apiRoutes.delete_api_sandbox_profiles_name.path, { name }),
        sandboxProfileDeleted,
        { method: 'DELETE' },
      ),
    shareSandboxProfile: (name: string, body: ShareRequest) =>
      req(buildPath(apiRoutes.post_api_sandbox_profiles_name_share.path, { name }), sharedRecord, {
        method: 'POST',
        body,
      }),
    unshareSandboxProfile: (name: string) =>
      req(
        buildPath(apiRoutes.post_api_sandbox_profiles_name_unshare.path, { name }),
        sharedRecord,
        { method: 'POST' },
      ),
  };
}
