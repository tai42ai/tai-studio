/**
 * @tai42/studio-sdk — the PLUGIN SURFACE: everything a Studio plugin (and every
 * feature) is allowed to touch.
 *
 * 1. The STUDIO-PLUGIN API a plugin implements: the `PluginContext` its `register`
 *    entry receives, the contribution types, and the compatibility gate.
 * 2. The design system + hooks every feature (and every plugin) builds on.
 *
 * The host registry (`loadPlugin`/`getContributions`) is DELIBERATELY absent here
 * so the served plugin asset cannot forge, wipe, or enumerate the registry; it is
 * exported only from `@tai42/studio-sdk/host`, which the host bundle imports. See
 * README.md, Entry points and the trust boundary.
 *
 * The shared modules (react, react-dom, @tai42/studio-sdk, @tai42/jq-studio) are
 * singletons across the plugin boundary; this package imports nothing internal at
 * runtime (the `ApiClient`/`Interaction` types are type-only imports).
 *
 * NO JQ. The visual jq editor is `@tai42/jq-studio`, a separately published,
 * client-agnostic package, and this barrel does not re-export it — not even as a
 * thin pass-through. A bundler emits a package's Web Worker file and wasm engine
 * from the mere PRESENCE of the module in the graph (the assets are emitted while
 * the module is transformed, before tree-shaking can drop an unused re-export), so
 * a pass-through here would put ~2.9MB of jq runtime into every consumer that
 * imports this barrel for a Button. Consumers that want the editor import
 * `@tai42/jq-studio` directly; the import map resolves that bare specifier to the
 * one served copy, so the whole deployment still shares a single jq instance, a
 * single primitives injection, and a single worker. What the SDK keeps is the
 * INJECTION POINT — `ExpressionFieldContext` / `SchemaForm`'s `expressionField`
 * prop, plus the mirrored contract types — which holds no edge to jq at all.
 */
// The design system, delivered by the BARREL so each host app loads it once and a
// plugin never ships its own copy. These are bare side-effect imports, so they
// survive bundling only while this module is itself listed in the package's
// `sideEffects` (both `./dist/index.js` and `./src/index.ts` — `files` ships src
// too). Without that entry webpack and Vite treat the barrel as side-effect-free
// and drop all three, and a published consumer gets zero CSS; `sideEffects` is
// kept honest against these lines by `package-side-effects.test.ts`.
import './components/tokens.css';
import './components/fonts.css';
import './components/components.css';

// -- Plugin API --------------------------------------------------------------
export { SHARED_MODULES } from './plugin/contract';
export type * from './plugin/types';
export type { VersionGateResult } from './plugin/version';
export { checkPluginApiVersion, STUDIO_PLUGIN_API_VERSION } from './plugin/version';

// -- Hooks -------------------------------------------------------------------
export type { ResumableFrame, ResumableStreamDeps } from './hooks/resumable-stream';
export { startResumableStream } from './hooks/resumable-stream';
export { useAccountEnd } from './hooks/useAccountEnd';
export type { AnswerInteraction } from './hooks/useAnswerInteraction';
export { useAnswerInteraction } from './hooks/useAnswerInteraction';
export type { ApiClient } from './hooks/useApi';
export { ApiProvider, useApi } from './hooks/useApi';
export type { AuthState } from './hooks/useAuth';
export { AuthProvider, useAuth } from './hooks/useAuth';
export type { Breakpoint, BreakpointState } from './hooks/useBreakpoint';
export { useBreakpoint } from './hooks/useBreakpoint';
export type {
  CapabilityContextValue,
  CapabilityState,
  ExecutionKeyBinding,
  OwnIdentity,
} from './hooks/useCapabilities';
export {
  boundExecutionKey,
  CapabilityProvider,
  coversAnyRoute,
  coversOwnerAct,
  coversRoute,
  coversWrite,
  isFullProjection,
  ownsRecord,
  useCanWrite,
  useCapabilities,
  useExecutionKeyBinding,
} from './hooks/useCapabilities';
export type { ClientRead } from './hooks/useClientRead';
export type { ClipboardCopy, ClipboardCopyMessages } from './hooks/useClipboardCopy';
export { COPIED_LABEL, copyFailureWords, useClipboardCopy } from './hooks/useClipboardCopy';
export type { DetailFocus } from './hooks/useDetailFocus';
export { useDetailFocus } from './hooks/useDetailFocus';
export { useEveryoneRefusal } from './hooks/useEveryoneRefusal';
export type { FocusAfterRemove } from './hooks/useFocusAfterRemove';
export { useFocusAfterRemove } from './hooks/useFocusAfterRemove';
export { useFollowCopy } from './hooks/useFollowCopy';
export { isForbiddenRead, unlessForbidden, useForbiddenRead } from './hooks/useForbiddenRead';
export { useGone } from './hooks/useGone';
export { useLandedOn } from './hooks/useLandedOn';
export { useLatest } from './hooks/useLatest';
export { useLeaveWhereStillOn } from './hooks/useLeaveWhereStillOn';
export type { LiveRegion } from './hooks/useLiveRegion';
export { useLiveRegion } from './hooks/useLiveRegion';
export type { ActEnd, ActFailure, HeldDialog, OpenDialog } from './hooks/useOpenDialog';
export { heldDialog, useOpenDialog } from './hooks/useOpenDialog';
export type { OwedEnd } from './hooks/useOwedCompletion';
export { useOwedCompletion } from './hooks/useOwedCompletion';
export { usePrincipalsRead } from './hooks/usePrincipalsRead';
export type {
  InteractionsStreamOptions,
  InteractionsStreamState,
  StreamInteraction,
} from './hooks/useSse';
export { useInteractionsStream } from './hooks/useSse';
export type { SystemKindsContextValue, SystemKindsState } from './hooks/useSystemKinds';
export {
  SystemKindsProvider,
  useFeatureOff,
  useFeatureOffMessage,
  useSystemKinds,
} from './hooks/useSystemKinds';
export type { Theme, ThemePreference, ThemeState } from './hooks/useTheme';
export { ThemeProvider, useTheme } from './hooks/useTheme';
export { useToldOnceGone } from './hooks/useToldOnceGone';
export type {
  ToolDisplayNamesContextValue,
  ToolDisplayNamesState,
} from './hooks/useToolDisplayNames';
export {
  toolDisplayLabel,
  ToolDisplayNamesProvider,
  useReloadToolDisplayNames,
  useToolDisplayNames,
} from './hooks/useToolDisplayNames';
export type { WriteLineEnds } from './hooks/useWriteLine';
export { useWriteLine } from './hooks/useWriteLine';
export { useComposedRefs } from '@radix-ui/react-compose-refs';

// -- Utilities ---------------------------------------------------------------
export { downloadBlob } from './download';
export type { EnvRef } from './env-markers';
export { collectEnvRefs, ENV_MARKER_PREFIX, formatEnvMarker, parseEnvMarker } from './env-markers';
export { errorMessage, isForbiddenError } from './errors';
export { inexactNumberError } from './exact-json';
export {
  EMPTY_PLACEHOLDER,
  formatBytes,
  formatCost,
  formatLatencyMs,
  formatTimestamp,
  formatTokenCount,
} from './format';
export { formatInstant } from './format-instant';
export { formatRelativeTime } from './format-relative-time';
export { isInputMethodKey } from './input-method';
export { parseJsonObjectText } from './json-object-text';
export { jsonPointerPath } from './json-pointer';
export type { PlacedRefusal } from './refusal-placement';
export { placeRefusal, refusalUnder } from './refusal-placement';
export { toggledMember } from './toggled-member';

// -- Disabled-feature idiom (one helper + component, every consumer) ----------
export type { FeatureDisabledProps } from './feature-disabled';
export { FeatureDisabled, featureDisabledMessage, isFeatureDisabled } from './feature-disabled';

// -- Cross-feature query keys ------------------------------------------------
export {
  agentKindsKey,
  agentsListKey,
  agentTemplateKey,
  agentVersionsKey,
  callerSessionsKey,
  channelsListKey,
  connectionsKey,
  connectorsKey,
  conversationRoutesKey,
  doorsListKey,
  envConfigKey,
  extensionsQueryKey,
  installedMarketplacePluginsKey,
  marketplacePluginKey,
  mcpAdvertisedToolsKey,
  mcpConfigSchemaKey,
  mcpEnvRefsKey,
  mcpExtensionsKey,
  mcpFailedKey,
  mcpStatusKey,
  membersKey,
  myLimitsKey,
  myThingsKey,
  preservedManifestKey,
  presetsListKey,
  presetVersionsKey,
  principalsKey,
  publicationKey,
  publicationsListKey,
  publishingKey,
  rolesKey,
  sandboxKey,
  stateAttachmentsKey,
  stateDetailKey,
  statesListKey,
  stateTemplateRefereesKey,
  stateTemplatesKey,
  storageInfoKey,
  storedFilesKey,
  subMcpKey,
  teamThingsKey,
  templateNamesKey,
  tokensPayloadKey,
  toolMetaKey,
  toolSchemaKey,
  toolsListKey,
  toolTagsKey,
  variablesKey,
} from './query-keys';
export {
  agentPickerQuery,
  agentsQuery,
  agentVersionsQuery,
  callerSessionsQuery,
  membersQuery,
  myLimitsQuery,
  ownSessionRowsQuery,
  principalsQuery,
  publicationQuery,
  publicationsQuery,
  publishingQuery,
  readAgainAfterPrincipalCreated,
  readAgainAfterPublicationWrite,
  rolesQuery,
  sessionPickerQuery,
  storedFileIds,
  storedFilesQuery,
  teamThingsQuery,
  variablesQuery,
} from './shared-reads';

// -- The caller's own connection of a connector ------------------------------
export { ownConnectionOf } from './own-connection';

// -- What a connection reads as ----------------------------------------------
export type { ConnectionFact, ConnectorNoun } from './connection-label';
export {
  CONNECTION_STATE_LABEL,
  connectorNounOf,
  detailFactsOf,
  valueFactsOf,
} from './connection-label';

// -- The connections an act ending their connector would revoke --------------
export type { StandingConnections } from './standing-connections';
export {
  countedNoun,
  othersNote,
  othersToldNote,
  standingConnectionsOf,
} from './standing-connections';

// -- Reading a key again after an event --------------------------------------
export type { QueryReads } from './read-again';
export { readAgain } from './read-again';

// -- The state of a read -----------------------------------------------------
export type { ReadState } from './read-state';
export { isFailedRead, isSettledRead } from './read-state';

// -- Extension-combo editing helpers -----------------------------------------
export { comboElementNames, extensionElementName } from './extension-combos';

// -- Tool-visibility tri-state -----------------------------------------------
export { effectiveHidden, hiddenToolNames } from './tool-visibility';

// -- Tool declared-badge merge (native ∪ overlay) ----------------------------
export { mergeToolBadges, toolBadgesByName } from './tool-badges';

// -- Tool declared descriptions ----------------------------------------------
export { toolDescriptionsByName } from './tool-descriptions';

// -- A record's session target and the input it delivers ---------------------
export type { SessionsRead } from './hooks/useSessionTargets';
export { useSessionTargets } from './hooks/useSessionTargets';
export type { SessionInputResult } from './session-input';
export { parseSessionInput, SESSION_INPUT_INVALID } from './session-input';
export type {
  CallerSessionsRead,
  SessionsReadFailure,
  SessionTargets,
  SessionTargetView,
  TargetedRecord,
} from './session-target';
export {
  sessionAgentLabel,
  sessionHasEnded,
  sessionOptionLabel,
  sessionTargetView,
} from './session-target';

// -- Text search shared by pickers and filterable lists ----------------------
export { isBlankSearch, matchesSearch } from './search-match';

// -- Run results -------------------------------------------------------------
export { isEmptyResult } from './empty-result';

// -- Design system (the components module lists its published names) ----------
export * from './components';

// -- Platform API types the SDK's own signatures name ------------------------
export * from './api-client-types';

// -- Whole-module re-exports (each module's own index lists its published names) --
// The marketplace install UI, the navigation contract (shell ⇄ feature route tokens),
// the validated JSON-Schema editor, the schema-driven forms (whose expression door is
// injected, never imported: see the module's own index) and the tool-organization
// folder tree.
export * from './marketplace-install';
export * from './navigation';
export * from './schema-editor';
export * from './schema-form';
export * from './tool-organization';

// -- State-binding editor (the one binding shape every door authors, plugin doors included) --
export type {
  AdapterCompileResult,
  AdapterMappingProps,
  AttachInjections,
  BindingJqFieldProps,
  BindingOpeningRead,
  BindingSourceSchemas,
  BindingStateAttachments,
  BindingStateOption,
  BindingTemplatedJqFieldProps,
  BindingTemplateJqOption,
  BindingTemplateOption,
  DoorContractFields,
  DoorQueries,
  DoorReadResult,
  FieldRoot,
  FieldSource,
  InheritedBindingReads,
  InheritedSubject,
  InjectionListProps,
  JqSource,
  ListQueryLike,
  LiteralSource,
  MappingRow,
  MappingSource,
  PlatformSetInput,
  PresetVersionsQueryLike,
  QueryInvalidator,
  Read,
  ResolvedTemplateJq,
  SchemaFieldPath,
  StateAttachBase,
  StateAttachmentsQueryLike,
  StateAttachRowProps,
  StateBindingBase,
  StateBindingDoorData,
  StateBindingEditorBaseProps,
  StateBindingEditorData,
  StateBindingEditorProps,
  StateBindingEditorWithInjectionsProps,
  StateBindingEditorWithoutInjectionsProps,
  StateBindingReads,
  StateBindingRefreshReads,
  StateBindingSectionProps,
  StateBindingTarget,
  StoragePresenceQueryLike,
  SubjectScopeFieldsProps,
  TemplateCallNaming,
  TemplatedJqFieldProps,
  TemplatedTextCatalog,
  TemplatedTextReads,
  TemplateJqSuggestion,
  TemplateJqTarget,
  TemplateNamesQueryLike,
  ToolSchemaQueryLike,
  UpdateListProps,
} from './state-binding';
export {
  AdapterMapping,
  appendTjq,
  attachedTemplatesFromList,
  BindingJqField,
  BindingTemplatedJqField,
  boundStateNames,
  compileAdapter,
  defaultRowsForInput,
  fieldPathsFromSchema,
  fieldPathToJq,
  findByRef,
  generateTemplateCall,
  inheritedBindingReads,
  INJECTION_PARAMS_LABEL,
  InjectionList,
  invalidateBoundStateAttachments,
  jqKey,
  PARKED_VARIABLE,
  parseAdapter,
  parseFieldPath,
  parseTemplateCall,
  resolveNamedCall,
  resolveTemplateJq,
  rowValueJq,
  StateAttachRow,
  StateBindingEditor,
  stateBindingEditorData,
  stateBindingReads,
  stateBindingRefreshReads,
  StateBindingSection,
  statesCatalogFromList,
  SubjectScopeFields,
  TemplatedJqField,
  templatedTextCatalog,
  templatedTextReads,
  templatesCatalogFromList,
  UpdateList,
  useInheritedStateBindingData,
  useStateBindingData,
} from './state-binding';

// -- MCP context widgets (elicitation / output) ------------------------------
export type { ElicitationFormProps } from './elicitation/ElicitationForm';
export { ElicitationForm } from './elicitation/ElicitationForm';
export type { StructuredOutputProps } from './structured-output/StructuredOutput';
export { StructuredOutput } from './structured-output/StructuredOutput';
