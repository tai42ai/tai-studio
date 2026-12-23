/**
 * The agents family's sub-client: the caller's agent templates, the installed kinds, the
 * installed skills and the template defaults.
 */
import {
  agentDefaults,
  agentKindList,
  agentList,
  agentTemplate,
  type AgentTemplateBody,
  type AgentTemplateCreate,
  agentTemplateDeleted,
  type AgentTemplateRename,
  type AgentTemplateTags,
  agentTemplateValidation,
  agentTemplateVersion,
  agentTemplateVersionList,
  agentTemplateVersionTags,
  installedSkillList,
} from '../agents';
import { apiRoutes, buildPath } from '../generated/api-routes';
import { sharedRecord, type ShareRequest } from '../schemas/sharing';
import type { Transport } from './transport';

export function agentsClient(t: Transport) {
  const { req } = t;
  return {
    listAgents: (signal?: AbortSignal) => req(apiRoutes.get_api_agents.path, agentList, { signal }),
    getAgent: (name: string, signal?: AbortSignal) =>
      req(buildPath(apiRoutes.get_api_agents_name.path, { name }), agentTemplate, { signal }),
    createAgent: (body: AgentTemplateCreate) =>
      req(apiRoutes.post_api_agents.path, agentTemplate, {
        method: 'POST',
        body,
      }),
    // Checks a draft against what a create or a new version refuses; writes nothing.
    validateAgent: (body: AgentTemplateBody) =>
      req(apiRoutes.post_api_agents_validate.path, agentTemplateValidation, {
        method: 'POST',
        body,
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
    getAgentVersion: (name: string, version: number, signal?: AbortSignal) =>
      req(
        buildPath(apiRoutes.get_api_agents_name_versions_version.path, {
          name,
          version: String(version),
        }),
        agentTemplateVersion,
        { signal },
      ),
    // Replaces the version's tags.
    setAgentTags: (name: string, version: number, body: AgentTemplateTags) =>
      req(
        buildPath(apiRoutes.put_api_agents_name_versions_version_tags.path, {
          name,
          version: String(version),
        }),
        agentTemplateVersionTags,
        { method: 'PUT', body },
      ),
    rollbackAgent: (name: string, version: number) =>
      req(buildPath(apiRoutes.post_api_agents_name_rollback.path, { name }), agentTemplate, {
        method: 'POST',
        body: { version },
      }),
    renameAgent: (name: string, body: AgentTemplateRename) =>
      req(buildPath(apiRoutes.post_api_agents_name_rename.path, { name }), agentTemplate, {
        method: 'POST',
        body,
      }),
    shareAgent: (name: string, body: ShareRequest) =>
      req(buildPath(apiRoutes.post_api_agents_name_share.path, { name }), sharedRecord, {
        method: 'POST',
        body,
      }),
    unshareAgent: (name: string) =>
      req(buildPath(apiRoutes.post_api_agents_name_unshare.path, { name }), sharedRecord, {
        method: 'POST',
      }),
    deleteAgent: (name: string) =>
      req(buildPath(apiRoutes.delete_api_agents_name.path, { name }), agentTemplateDeleted, {
        method: 'DELETE',
      }),
    listAgentKinds: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_agent_kinds.path, agentKindList, { signal }),
    listSkills: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_skills.path, installedSkillList, { signal }),
    getAgentDefaults: (signal?: AbortSignal) =>
      req(apiRoutes.get_api_agent_defaults.path, agentDefaults, { signal }),
  };
}
