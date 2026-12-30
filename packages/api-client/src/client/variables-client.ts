/** The variables' listing, create, value replace, delete and sharing sub-client. */
import { apiRoutes, buildPath } from '../generated/api-routes';
import { sharedRecord, type ShareRequest } from '../schemas/sharing';
import { variable, type VariableCreate, variableDeleted, variableList } from '../schemas/variables';
import type { Transport } from './transport';

export function variablesClient(t: Transport) {
  const { req } = t;
  return {
    listVariables: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_variables.path, variableList, { signal }),
    createVariable: (body: VariableCreate) =>
      req(apiRoutes.post_api_variables.path, variable, { method: 'POST', body }),
    replaceVariable: (name: string, value: string) =>
      req(buildPath(apiRoutes.put_api_variables_name.path, { name }), variable, {
        method: 'PUT',
        body: { value },
      }),
    deleteVariable: (name: string) =>
      req(buildPath(apiRoutes.delete_api_variables_name.path, { name }), variableDeleted, {
        method: 'DELETE',
      }),
    shareVariable: (name: string, body: ShareRequest) =>
      req(buildPath(apiRoutes.post_api_variables_name_share.path, { name }), sharedRecord, {
        method: 'POST',
        body,
      }),
    unshareVariable: (name: string) =>
      req(buildPath(apiRoutes.post_api_variables_name_unshare.path, { name }), sharedRecord, {
        method: 'POST',
      }),
  };
}
