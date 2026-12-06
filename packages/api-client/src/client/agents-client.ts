/** The agents family's sub-client: the caller's agent templates, the installed kinds and the template defaults. */
import {
  agentDefaults,
  agentKindList,
  agentList,
  agentTemplate,
  type AgentTemplateBody,
  agentTemplateDeleted,
  agentTemplateVersionList,
} from '../agents';
import { apiRoutes, buildPath } from '../generated/api-routes';
import { type ShareAudience, sharedRecord } from '../schemas/sharing';
import type { Transport } from './transport';

export function agentsClient(t: Transport) {
  const { req } = t;
  return {
    listAgents: (signal?: AbortSignal) => req(apiRoutes.get_api_agents.path, agentList, { signal }),
    getAgent: (name: string, signal?: AbortSignal) =>
      req(buildPath(apiRoutes.get_api_agents_name.path, { name }), agentTemplate, { signal }),
    createAgent: (name: string, body: AgentTemplateBody) =>
      req(apiRoutes.post_api_agents.path, agentTemplate, {
        method: 'POST',
        body: { name, ...body },
      }),
    // The whole document; it becomes the active version.
    saveAgentVersion: (name: string, body: AgentTemplateBody) =>
      req(buildPath(apiRoutes.post_api_agents_name_versions.path, { name }), agentTemplate, {
        method: 'POST',
        body,
      }),
    listAgentVersions: (name: string, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_agents_name_versions.path, { name }),
        agentTemplateVersionList,
        { signal },
      ),
    rollbackAgent: (name: string, version: number) =>
      req(buildPath(apiRoutes.post_api_agents_name_rollback.path, { name }), agentTemplate, {
        method: 'POST',
        body: { version },
      }),
    deleteAgent: (name: string) =>
      req(buildPath(apiRoutes.delete_api_agents_name.path, { name }), agentTemplateDeleted, {
        method: 'DELETE',
      }),
    shareAgent: (name: string, audience: ShareAudience) =>
      req(buildPath(apiRoutes.post_api_agents_name_share.path, { name }), sharedRecord, {
        method: 'POST',
        body: { with: audience },
      }),
    unshareAgent: (name: string) =>
      req(buildPath(apiRoutes.post_api_agents_name_unshare.path, { name }), sharedRecord, {
        method: 'POST',
      }),
    listAgentKinds: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_agent_kinds.path, agentKindList, { signal }),
    getAgentDefaults: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_agent_defaults.path, agentDefaults, { signal }),
  };
}
