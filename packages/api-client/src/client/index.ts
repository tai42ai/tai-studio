/** Composition root: assembles the per-resource sub-clients into the client. */
import { holdersFromError, storedPresetFaultFromError } from '../errors';
import { failedReplyRoll } from '../failed-reply-roll';
import type { ApiConfig } from '../http';
import { isMcpNotLoadedError, isMcpStartingError } from '../mcp-failure';
import { servedConstants } from '../schemas';
import { stateMigrationRefusalFromError } from '../state-refusals';
import { isCompletionOwedError, isReloadingError, isWorkerLeavingError } from '../worker-refusal';
import { agentsClient } from './agents-client';
import { authClient } from './auth-client';
import { backendClient } from './backend-client';
import { backupClient } from './backup-client';
import { capabilitiesGetCaps, capabilitiesGetMe } from './capabilities-client';
import { channelsClient } from './channels-client';
import { configClient } from './config-client';
import { connectionsClient } from './connections-client';
import { connectorsClient } from './connectors-client';
import { conversationsClient } from './conversations-client';
import { doorsClient } from './doors-client';
import { hooksClient } from './hooks-client';
import { interactionsClient, interactionsStreamClient } from './interactions-client';
import { limitsClient } from './limits-client';
import { loginClient, logoutClient } from './login-client';
import { manifestClient, manifestSecretEnvClient, mcpServersClient } from './manifest-client';
import { marketplaceClient } from './marketplace-client';
import { mcpConfigSchemaClient } from './mcp-config-schema-client';
import { mediaFormatsClient } from './media-formats-client';
import { notificationsClient } from './notifications-client';
import { observabilityClient } from './observability-client';
import { ownershipClient } from './ownership-client';
import { pluginsClient } from './plugins-client';
import { policyClient } from './policy-client';
import { presetsClient } from './presets-client';
import { profilesClient } from './profiles-client';
import { publicationsClient } from './publications-client';
import { runsClient } from './runs-client';
import { sandboxClient } from './sandbox-client';
import { schedulesClient } from './schedules-client';
import { sessionsClient } from './sessions-client';
import { settingsSchemaClient } from './settings-schema-client';
import { statesClient } from './states-client';
import { storageClient } from './storage-client';
import { subMcpClient } from './sub-mcp-client';
import { systemClient } from './system-client';
import { templatesClient } from './templates-client';
import { toolExtensionsClient } from './tool-extensions-client';
import { toolMetaClient } from './tool-meta-client';
import { toolsClient } from './tools-client';
import { makeTransport } from './transport';
import { triggerLinksClient } from './trigger-links-client';
import { variablesClient } from './variables-client';

export type {
  AddUrlToScopeBody,
  ApiKeyBody,
  ClaimLinkBody,
  InvokeMemberActionBody,
  PinRoutePublicBody,
  RoleCreateBody,
  RoleUpdateBody,
} from './auth-client';
export type {
  ConnectionSettingsBody,
  ConnectWayArgs,
  StartConnectArgs,
  SubServicesBody,
} from './connections-client';
export type { ConnectorCreateBody, ConnectorEditBody, VendorAppBody } from './connectors-client';
export type {
  ConversationMessageReactionBody,
  ConversationMessageSearchQuery,
  ConversationThreadFilters,
  ConversationThreadMessageBody,
  ConversationTranscriptQuery,
} from './conversations-client';
export type { TopicVerifierBody } from './hooks-client';
export { isSafeApiPath } from './login-client';
export type { ApiToolsListsBody, McpToolFilter, SetMcpSecretEnvBody } from './manifest-client';
export type {
  MarketplaceInstallBody,
  MarketplaceInstallPreviewBody,
  MarketplaceSearchQuery,
  MarketplaceUninstallBody,
  MarketplaceUpdateBody,
} from './marketplace-client';
export type { MetricsQuery } from './observability-client';
export type { MyThingsQuery, TeamThingsQuery } from './ownership-client';
export type { ValidateConditionBody } from './policy-client';
export type { CreatePresetBody, SavePresetVersionBody } from './presets-client';
export type { VersionUploadBody, VersionUploadFile } from './publications-client';
export type { RunsPageQuery, RunsQuery } from './runs-client';
export type { SessionsQuery } from './sessions-client';
export type {
  StateAttachBody,
  StateAttachmentBody,
  StateDeclarationBody,
  StateMigrationBody,
  StatePageQuery,
  StateSubjectRef,
  StateTemplateBody,
  StateTemplateInstallBody,
} from './states-client';
export type { StorageUploadBody } from './storage-client';
export type { ToolMetaPatch } from './tool-meta-client';
export type { RunToolArgs, ToolAdminArgs } from './tools-client';
export type { TriggerLinkCreateBody } from './trigger-links-client';

export function createApiClient(config: ApiConfig) {
  const t = makeTransport(config);
  return {
    baseUrl: config.baseUrl ?? '',
    /**
     * The platform constants the contract serves, read instead of re-spelled (`PERSON_KIND`,
     * `MEDIA_ROUTE_PREFIX`, `MEDIA_ID_PATTERN`).
     */
    constants: servedConstants,
    /** The host's authenticated request for a plugin's own routes: the same auth header,
     *  401 handling, error classes and `{ data }` unwrap as every core call. Core routes
     *  use the named methods. */
    request: t.req,
    /** Readers of this client's refusals. They recognise the `ApiError` this client throws, so a
     *  caller that holds no copy of the error classes (a plugin bundle) reads a refusal through
     *  the client that raised it. */
    holdersFromError,
    storedPresetFaultFromError,
    stateMigrationRefusalFromError,
    isMcpStartingError,
    isMcpNotLoadedError,
    isReloadingError,
    isWorkerLeavingError,
    isCompletionOwedError,
    failedReplyRoll,
    ...toolsClient(t),
    ...presetsClient(t),
    ...statesClient(t),
    ...toolMetaClient(t),
    ...storageClient(t),
    ...backendClient(t),
    ...toolExtensionsClient(t),
    ...templatesClient(t),
    ...manifestClient(t),
    ...mcpServersClient(t),
    ...subMcpClient(t),
    ...configClient(t),
    ...profilesClient(t),
    ...manifestSecretEnvClient(t),
    ...connectionsClient(t),
    ...connectorsClient(t),
    ...doorsClient(t),
    ...pluginsClient(t),
    ...interactionsClient(t),
    ...channelsClient(t),
    ...conversationsClient(t),
    ...notificationsClient(t),
    ...agentsClient(t),
    ...limitsClient(t),
    ...ownershipClient(t),
    ...sessionsClient(t),
    ...sandboxClient(t),
    ...publicationsClient(t),
    ...hooksClient(t),
    ...triggerLinksClient(t),
    ...variablesClient(t),
    ...mediaFormatsClient(t),
    ...mcpConfigSchemaClient(t),
    ...settingsSchemaClient(t),
    ...authClient(t),
    ...capabilitiesGetMe(t),
    ...loginClient(t),
    ...capabilitiesGetCaps(t),
    ...logoutClient(t),
    ...policyClient(t),
    ...backupClient(t),
    ...schedulesClient(t),
    ...observabilityClient(t),
    ...runsClient(t),
    ...marketplaceClient(t),
    ...systemClient(t),
    ...interactionsStreamClient(t),
  } as const;
}

export type ApiClient = ReturnType<typeof createApiClient>;
