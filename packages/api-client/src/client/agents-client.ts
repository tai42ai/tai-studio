/** Agent listing sub-client. */
import { agentList } from '../agents';
import { apiRoutes } from '../generated/api-routes';
import type { Transport } from './transport';

export function agentsClient(t: Transport) {
  const { req } = t;
  return {
    listAgents: (signal?: AbortSignal) => req(apiRoutes.get_api_agents.path, agentList, { signal }),
  };
}
