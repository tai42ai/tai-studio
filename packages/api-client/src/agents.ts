/**
 * The agents family's wire types: the caller's agent templates (`/api/agents*`), the
 * installed agent kinds (`GET /api/agent-kinds`), the installed skills a template may name
 * (`GET /api/skills`) and the deployment's template defaults (`GET /api/agent-defaults`).
 */
import type { z } from 'zod';

import * as openapi from './generated/openapi-schemas';

/** One agent template as the list returns it. */
export const agentSummary = openapi.agentTemplateEntry;

export const agentList = openapi.agentTemplateListing;

export type AgentSummary = z.infer<typeof agentSummary>;
export type AgentListing = z.infer<typeof agentList>;

/** One template's active version with its ownership fields (`GET /api/agents/{name}`). */
export const agentTemplate = openapi.agentTemplateView;
export type AgentTemplate = z.infer<typeof agentTemplate>;

/**
 * The body a new version posts and the create posts beside its `name`: a version's fields
 * less the `files` its save pins. `tools` absent follows the deployment default;
 * `network` absent is the opener's reach.
 */
export const agentTemplateBody = openapi.agentTemplateBodyInput;
export type AgentTemplateBody = z.input<typeof agentTemplateBody>;

/** A template's `tools`: tool names and trailing-`*` patterns, or every tool its owner reads. */
export type AgentTemplateTools = NonNullable<AgentTemplate['tools']>;

/** A network tier a template may ask for. */
export type AgentNetworkTier = NonNullable<AgentTemplate['network']>;

/**
 * One stored folder as a body names it in `skills` or `kind_folders`: the name it is written
 * under and either the folder of stored files it takes (`source`) or, for a skill, the
 * installed skill it takes (`item`). A read adds `files`, the ids its version's save pinned,
 * and an installed skill's resolved `source` and `version`.
 */
export type AgentTemplateFolder = NonNullable<AgentTemplateBody['skills']>[number];

/** One version of a template (`GET /api/agents/{name}/versions`). */
export const agentTemplateVersion = openapi.agentTemplateVersionView;
export type AgentTemplateVersion = z.infer<typeof agentTemplateVersion>;

export const agentTemplateVersionList = openapi.agentTemplateVersionList;

/** The delete's result (`DELETE /api/agents/{name}`). */
export const agentTemplateDeleted = openapi.agentTemplateDeleted;
export type AgentTemplateDeleted = z.infer<typeof agentTemplateDeleted>;

/** One installed agent kind (`GET /api/agent-kinds`). */
export const agentKind = openapi.agentKindEntry;
export type AgentKind = z.infer<typeof agentKind>;

export const agentKindList = openapi.agentKindListing;
export type AgentKindListing = z.infer<typeof agentKindList>;

/** One installed skill, its `name` the `item` a template's skill names (`GET /api/skills`). */
export const installedSkill = openapi.skillEntry;
export type InstalledSkill = z.infer<typeof installedSkill>;

export const installedSkillList = openapi.installedSkillListing;

/** The deployment's default tools and the default agent file's text (`GET /api/agent-defaults`). */
export const agentDefaults = openapi.agentTemplateDefaults;
export type AgentDefaults = z.infer<typeof agentDefaults>;
