/**
 * @tai42/api-client — the typed transport for the tai42-skeleton HTTP API.
 *
 * One zod schema per consumed endpoint; every response is
 * validated and every failure throws. No caching of its own — server state
 * lives in TanStack Query in the feature packages.
 */
export type {
  AgentDefaults,
  AgentKind,
  AgentKindListing,
  AgentListing,
  AgentSummary,
  AgentTemplate,
  AgentTemplateBody,
  AgentTemplateCreate,
  AgentTemplateDeleted,
  AgentTemplateFolder,
  AgentTemplateRename,
  AgentTemplateTags,
  AgentTemplateTools,
  AgentTemplateValidation,
  AgentTemplateVersion,
  AgentTemplateVersionTags,
  InstalledSkill,
} from './agents';
export {
  agentDefaults,
  agentKind,
  agentKindList,
  agentList,
  agentSummary,
  agentTemplate,
  agentTemplateBody,
  agentTemplateCreate,
  agentTemplateDeleted,
  agentTemplateRename,
  agentTemplateTags,
  agentTemplateValidation,
  agentTemplateVersion,
  agentTemplateVersionList,
  agentTemplateVersionTags,
  installedSkill,
  installedSkillList,
} from './agents';
export type {
  AddUrlToScopeBody,
  ApiClient,
  ApiKeyBody,
  ApiToolsListsBody,
  ClaimLinkBody,
  ConnectionSettingsBody,
  ConnectorCreateBody,
  ConnectorEditBody,
  ConnectWayArgs,
  ConversationMessageReactionBody,
  ConversationMessageSearchQuery,
  ConversationThreadFilters,
  ConversationThreadMessageBody,
  ConversationTranscriptQuery,
  CreatePresetBody,
  InvokeMemberActionBody,
  MarketplaceInstallBody,
  MarketplaceInstallPreviewBody,
  MarketplaceSearchQuery,
  MarketplaceUninstallBody,
  MarketplaceUpdateBody,
  McpToolFilter,
  MetricsQuery,
  MyThingsQuery,
  PinRoutePublicBody,
  RoleCreateBody,
  RoleUpdateBody,
  RunsPageQuery,
  RunsQuery,
  RunToolArgs,
  SavePresetVersionBody,
  SessionsQuery,
  SetMcpSecretEnvBody,
  StartConnectArgs,
  StateAttachBody,
  StateAttachmentBody,
  StateDeclarationBody,
  StateMigrationBody,
  StatePageQuery,
  StateSubjectRef,
  StateTemplateBody,
  StateTemplateInstallBody,
  StorageUploadBody,
  SubServicesBody,
  TeamThingsQuery,
  ToolAdminArgs,
  ToolMetaPatch,
  TopicVerifierBody,
  TriggerLinkCreateBody,
  ValidateConditionBody,
  VendorAppBody,
  VersionUploadBody,
  VersionUploadFile,
} from './client';
export { createApiClient, isSafeApiPath } from './client';
export { isRefusedBeforeWriting } from './config-write-refusal';
export {
  ApiConflictError,
  ApiError,
  ApiLoginFailedError,
  ApiSchemaError,
  ApiSetupFailedError,
  ApiUnauthorizedError,
  isCloseRefusal,
  refusedFieldFromError,
  refusedFieldsFromError,
  runsAsRefusalOf,
} from './errors';
export type { FailedMcpEntry } from './failed-mcp-roster';
export { failedMcpsFromReport } from './failed-mcp-roster';
export type { FailedReplyRoll } from './failed-reply-roll';
export { failedReplyRoll } from './failed-reply-roll';
export type {
  AwaitingRestartReading,
  FleetFailureOutcome,
  FleetFanoutReply,
  FleetReloadNamedWorker,
  FleetReloadReach,
  FleetReloadSummary,
  FleetReloadWorkerStatement,
  FleetReportStatus,
  FleetReportSummary,
  FleetWorkerAwaitingRespawn,
  FleetWorkerFailure,
} from './fleet-report';
export {
  isFleetReportFailure,
  summarizeFleetFanout,
  summarizeFleetReload,
  summarizeFleetResult,
} from './fleet-report';
export type { ApiOperationId, ApiPathPrefix, ApiPathTemplate } from './generated/api-routes';
export { apiPathPrefixes, apiRoutes, buildPath } from './generated/api-routes';
export { API_KEY_HEADER } from './headers';
export type { ApiConfig, RequestOptions } from './http';
export { apiDownload, apiRequest, apiText, apiUpload } from './http';
export type { InteractionEvent, ParsedInteractionEvent } from './interactions';
export { interactionEvent, parseInteractionFrame } from './interactions';
export { isMcpStarting } from './mcp-failure';
export {
  API_ROUTE_DOOR,
  CHANNEL_DOOR_PREFIX,
  channelDoor,
  doorChannel,
  isChannelRoute,
} from './route-door';
export {
  runAnswer,
  servedConstants,
  servedDocumentsJson,
  servedVectors,
  serverOwnedPolicyClaims,
} from './schemas';
export * as schemas from './schemas';
export type { ParsedSessionEvent, SessionEvent, SessionEventOf } from './sessions';
export { parseSessionFrame, sessionEvent } from './sessions';
export type { SseFrame } from './sse';
export { readSseFrames, SseFrameParser } from './sse';
export type { ParsedSseEvent } from './sse-event';
export type { StateMigrationRefusal } from './state-refusals';
export type {
  SubmitToolRunArgs,
  ToolRunListItem,
  ToolRunParkAnswer,
  ToolRunRecord,
  ToolRunStatus,
  ToolRunSubmitResult,
} from './tool-runs';
export {
  isTerminalRunStatus,
  toolRunList,
  toolRunListItem,
  toolRunParkAnswer,
  toolRunRecord,
  toolRunStatus,
  toolRunSubmitResult,
} from './tool-runs';
export type * from './wire-types';
