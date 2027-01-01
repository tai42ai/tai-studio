/**
 * Cross-feature TanStack Query keys.
 *
 * Feature packages cannot import each other — the SDK is their one shared seam — so
 * a query key more than one feature must reference lives here as a single
 * authoritative constant rather than a duplicated literal that could drift.
 *
 * `toolsListKey` is the registered-tool master list. A mutation that changes the
 * registered-tool population — creating, deleting, or rolling back a preset (each
 * binds or tears down a live tool) — invalidates it so the tools page refetches.
 */

/** The registered-tool master list (`GET /api/tools`). */
export const toolsListKey = ['tools'] as const;

/**
 * Each tool's own declarations (`GET /api/tools/tags`): its description, native tags,
 * visibility and badges. A screen that reads them under this key shares its cached read
 * with the Tools screen, which reads them here. The key sits under {@link toolsListKey},
 * so an invalidation of the registered-tool population refreshes it too.
 */
export const toolTagsKey = ['tools', 'tags'] as const;

/**
 * The tool_meta overlay (`GET /api/tool-meta`): the folder tree plus the per-tool
 * display name, tags, folder and visibility rows. Every screen that files or labels
 * tools by the overlay (tools, presets, agents, the schedule picker) reads it under
 * this one key, and every overlay or folder write invalidates it, so a move made on
 * one screen shows on every other without a reload.
 */
export const toolMetaKey = ['tool-meta'] as const;

/**
 * The extension catalog (`GET /api/extensions`). The manifest feature keys its
 * loaded-extensions list on it; a tool's extension-combo save (in the tools feature)
 * invalidates it too — a cross-feature reference that must resolve to one
 * authoritative constant.
 */
export const extensionsQueryKey = ['extensions'] as const;

/**
 * The discovered sub-MCP mounts (`GET /api/sub-mcp`). The settings feature reads
 * this map (its scope mapper lists the mounts) while the manifest feature owns the
 * create/delete controls that mutate it; both must key and invalidate the exact
 * same tuple, so it lives here rather than as a literal duplicated across the two
 * features (which cannot import each other).
 */
export const subMcpKey = ['sub-mcp'] as const;

/** The api-key payloads; read by settings AND the hooks execution-key picker. */
export const tokensPayloadKey = ['auth-tokens-payload'] as const;

/** The installed channel plugins (`GET /api/channels`): the interactions feature's Delivery channels card and the
 * conversations feature's route form read it under this one key. */
export const channelsListKey = ['channels'] as const;

/** The agents in the caller's reach (`GET /api/agents`), the whole listing unfiltered. */
export const agentsListKey = ['agents', 'list'] as const;

/**
 * One agent template's active version (`GET /api/agents/{name}`): the agents feature's editor
 * opens on it, and a save of the template's conversions on the Media formats screen changes it.
 */
export function agentTemplateKey(name: string): readonly ['agents', 'template', string] {
  return ['agents', 'template', name];
}

/**
 * The stored conversation routes (`GET /api/conversations`): the conversations feature's route
 * form opens on a row of it, and a save of a route's conversions on the Media formats screen
 * changes it.
 */
export const conversationRoutesKey = ['conversations', 'routes'] as const;

/**
 * The installed agent kinds (`GET /api/agent-kinds`): the agents feature's kind select, the
 * connections feature's sign-in words, which it takes from each kind's sign-in connector, and
 * the sessions feature's screen of one session.
 */
export const agentKindsKey = ['agents', 'kinds'] as const;

/**
 * The connections the caller reads (`GET /api/connections`): the connections feature's screen,
 * whose acts invalidate it, and the sessions feature's Sign-in row.
 */
export const connectionsKey = ['connections'] as const;

/**
 * The connectors in the caller's reach. A write that adds, changes or removes a connector
 * invalidates it, whichever screen makes the write.
 */
export const connectorsKey = ['connectors'] as const;

/**
 * The variables in the caller's reach (`GET /api/variables`): the variables feature's page, and
 * the connectors feature's picker of what a custom connector reads.
 */
export const variablesKey = ['variables'] as const;

/**
 * The publications in the caller's reach (`GET /api/publications`): the publishing feature's
 * table, the agents feature's apps, and every publish dialog's choice of a publication.
 */
export const publicationsListKey = ['publications', 'list'] as const;

/**
 * One publication (`GET /api/publications/{name}`): its page, and the publish dialog for the
 * live version's start command and port. Its other reads sit under this key.
 */
export function publicationKey(name: string): readonly ['publications', 'detail', string] {
  return ['publications', 'detail', name];
}

/**
 * The deployment's publishing facts (`GET /api/publishing`): the publishing feature's screen,
 * and every publish dialog's publish domain.
 */
export const publishingKey = ['publishing'] as const;

/**
 * Everything the caller owns (`GET /api/ownership/my-things`), the whole listing; one of a kind
 * sits under this key, so invalidating it reaches both.
 */
export const myThingsKey = ['my-things'] as const;

/**
 * The sandbox's identity with its resolved policy, the network ceiling among it
 * (`GET /api/sandbox`).
 */
export const sandboxKey = ['sandbox'] as const;

/**
 * One agent's version history (`GET /api/agents/{name}/versions`): the agents feature's editor
 * and every form that chooses the version a session opens on.
 */
export function agentVersionsKey(name: string): readonly ['agents', 'versions', string] {
  return ['agents', 'versions', name];
}

/**
 * The caller's limits in effect and its counts (`GET /api/me/limits`): the agents feature's
 * count and the sessions feature's. A write that changes a count invalidates it.
 */
export const myLimitsKey = ['me', 'limits'] as const;

/**
 * The caller's own sessions (`GET /api/sessions`), the whole listing; a filtered one sits under
 * this key, so invalidating it reaches both.
 */
export const callerSessionsKey = ['sessions', 'caller'] as const;

/**
 * The deployment's principals (`GET /api/auth/principals`, an administrator's read): the
 * settings feature's principals table and every share dialog's people picker.
 */
export const principalsKey = ['principals'] as const;

/**
 * The directory of every person (`GET /api/auth/members`): the members feature's People table
 * and every "Team things…" dialog's person picker.
 */
export const membersKey = ['members'] as const;

/**
 * The team-things view over a person's or a principal's principals
 * (`GET /api/ownership/team-things`): the "Team things…" dialog the members and settings
 * features open.
 */
export const teamThingsKey = (owners: readonly string[]) => ['team-things', ...owners] as const;

/**
 * The deployment's roles (`GET /api/auth/roles`): the settings feature's Roles tab, the create
 * principal form and the principal action menu's "Change role…".
 */
export const rolesKey = ['auth-roles'] as const;

/**
 * The caller's stored files (`GET /api/storage/resources`): the storage feature's list and
 * detail and the agents feature's skills picker, so an upload shows in each.
 */
export const storedFilesKey = ['storage', 'resources'] as const;

/**
 * The state catalog (`GET /api/states`). The states feature owns it, and every door
 * screen that hosts the state-binding editor (a preset, a route, a hook, a schedule)
 * reads the same catalog to populate the binding's state picker — so both key the one
 * authoritative tuple and a single fetch serves both.
 */
export const statesListKey = ['states', 'list'] as const;

/**
 * The state-template document catalog (`GET /api/state-templates`). Read by the states
 * feature AND every state-binding door screen (the templates a binding attaches),
 * keyed here so the two never fetch the same catalog under diverging tuples.
 */
export const stateTemplatesKey = ['states', 'state-templates'] as const;

/**
 * One state's composite read (declaration + attachments + regimes, `GET /api/states/{name}`).
 * Owned by the states feature; keyed here so a state-binding door's save, which may attach
 * templates, refreshes it.
 */
export function stateDetailKey(name: string): readonly ['states', 'detail', string] {
  return ['states', 'detail', name];
}

/**
 * One state's template attachments (`GET /api/states/{name}/attachments`). Read by the
 * states feature and by every state-binding door screen for the states a binding names
 * (which templates attach on save), keyed here so both share one cache slot.
 */
export function stateAttachmentsKey(name: string): readonly ['states', 'attachments', string] {
  return ['states', 'attachments', name];
}

/**
 * The holders that would refuse detaching `template` from `state`
 * (`GET /api/states/{name}/attachments/{template}/referees`), read by the detach confirm.
 */
export function stateTemplateRefereesKey(
  state: string,
  template: string,
): readonly ['states', 'referees', string, string] {
  return ['states', 'referees', state, template];
}

/**
 * The storage provider's identity and presence (`GET /api/storage`). The storage feature
 * owns it, and every templated-text catalog reads it as the gate on its template list.
 */
export const storageInfoKey = ['storage', 'info'] as const;

/**
 * The stored-template id list (`GET /api/templates`): the storage feature's template
 * door and every templated-text id picker.
 */
export const templateNamesKey = ['templates', 'names'] as const;

/**
 * A tool's declared input/output schema (`GET /api/tools/{name}/schema`): the tools run
 * panel, the presets base-tool read and every state-binding door's field pickers.
 */
export function toolSchemaKey(name: string): readonly ['tool-schema', string] {
  return ['tool-schema', name];
}

/**
 * The preset list (`GET /api/presets`). The presets feature owns it and invalidates it on
 * every preset write; a state-binding door reads it to tell a preset target from a tool.
 */
export const presetsListKey = ['presets', 'list'] as const;

/**
 * A preset's version history (`GET /api/presets/{name}/versions`). The presets feature
 * owns it; a state-binding door reads it for the binding a preset target carries.
 */
export function presetVersionsKey(name: string): readonly ['presets', 'versions', string] {
  return ['presets', 'versions', name];
}

// -- MCP servers (read by the Manifest screen's MCP block)

/**
 * The PRESERVED manifest (`GET /api/manifest/preserved`): `!ENV ${KEY}` markers intact,
 * no resolved secrets. Its own key, never the resolved manifest's, so the two views
 * never collide in the cache.
 */
export const preservedManifestKey = ['manifest', 'preserved'] as const;

/** The mounted MCP servers' live status (`GET /api/mcp-status`). */
export const mcpStatusKey = ['mcp-status'] as const;

/**
 * The fleet-wide failed-MCP roster (`GET /api/mcp-status/failed`). A reload or
 * deregister invalidates it together with {@link mcpStatusKey}, since a re-attached
 * server moves between the two views.
 */
export const mcpFailedKey = ['mcp-status', 'failed'] as const;

/** One server's advertised tools (`GET /api/mcp-status/{title}/advertised-tools`). */
export function mcpAdvertisedToolsKey(
  title: string,
): readonly ['mcp-status', 'advertised-tools', string] {
  return ['mcp-status', 'advertised-tools', title];
}

/** The MCP entry config schema (`GET /api/mcp-config/schema`). */
export const mcpConfigSchemaKey = ['mcp-config-schema'] as const;

/** The extension catalog the MCP tool composer draws from (`GET /api/extensions`). */
export const mcpExtensionsKey = ['mcp-extensions'] as const;

/**
 * The manifest MCP section's `!ENV` marker refs (`GET /api/manifest/mcp-env-refs`):
 * names and set/unset booleans only, never values.
 */
export const mcpEnvRefsKey = ['mcp-env-refs'] as const;

/** The installed marketplace inventory (`GET /api/marketplace/installed`). */
export const installedMarketplacePluginsKey = ['marketplace', 'installed'] as const;

/** One marketplace plugin's detail (`GET /api/marketplace/plugins/{ns}/{name}`), by its ref. */
export function marketplacePluginKey(ref: string): readonly ['marketplace', 'plugin', string] {
  return ['marketplace', 'plugin', ref];
}

/** The deployment env map (`GET /api/config/env` → `{ env, secret_keys }`). */
export const envConfigKey = ['env-config'] as const;

/**
 * The door registry (`GET /api/doors`): the shell's nav builds its Doors group from it and
 * the Doors page lists it, so the two share one read.
 */
export const doorsListKey = ['doors'] as const;
