/** The sandbox sub-client: the sandbox identity and the resolved policy, the network ceiling among it. */
import { apiRoutes } from '../generated/api-routes';
import { sandboxInfo } from '../schemas/sandbox';
import type { Transport } from './transport';

export function sandboxClient(t: Transport) {
  const { req } = t;
  return {
    getSandbox: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_sandbox.path, sandboxInfo, { signal }),
  };
}
