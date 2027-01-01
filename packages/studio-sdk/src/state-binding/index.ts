/**
 * The shared state-binding editor — the ONE binding shape every door authors.
 * Consumed by the platform door screens, the tai42 states surface, and any plugin
 * screen that binds states. Holds no edge to jq; paints from SDK
 * tokens only.
 */
export type {
  AdapterCompileResult,
  FieldRoot,
  FieldSource,
  JqSource,
  LiteralSource,
  MappingRow,
  MappingSource,
} from './adapter';
export {
  compileAdapter,
  defaultRowsForInput,
  fieldPathToJq,
  generateTemplateCall,
  jqKey,
  parseAdapter,
  parseFieldPath,
  parseTemplateCall,
  rowValueJq,
} from './adapter';
export type { AdapterMappingProps, PlatformSetInput } from './AdapterMapping';
export { AdapterMapping } from './AdapterMapping';
export type { QueryInvalidator } from './attachments-cache';
export { invalidateBoundStateAttachments } from './attachments-cache';
export type { InheritedBindingReads, StateBindingReads } from './binding-reads';
export { boundStateNames, inheritedBindingReads, stateBindingReads } from './binding-reads';
export type { StateAttachBase, StateBindingBase } from './binding-value';
export type { BindingJqFieldProps, TemplateJqSuggestion } from './BindingJqField';
export { appendTjq, BindingJqField } from './BindingJqField';
export type { BindingTemplatedJqFieldProps } from './BindingTemplatedJqField';
export { BindingTemplatedJqField } from './BindingTemplatedJqField';
export {
  attachedTemplatesFromList,
  fieldPathsFromSchema,
  statesCatalogFromList,
  templatesCatalogFromList,
} from './build-catalog';
export type { ResolvedTemplateJq, TemplateCallNaming, TemplateJqTarget } from './catalog';
export { findByRef, resolveNamedCall, resolveTemplateJq } from './catalog';
export type { DoorContractFields } from './door-contract';
export type {
  ListQueryLike,
  PresetVersionsQueryLike,
  StateAttachmentsQueryLike,
  StateBindingEditorData,
  StateBindingRefreshReads,
  ToolSchemaQueryLike,
} from './editor-data';
export { stateBindingEditorData, stateBindingRefreshReads } from './editor-data';
export type { InjectionListProps } from './InputInjectionRow';
export { INJECTION_PARAMS_LABEL, InjectionList } from './InputInjectionRow';
export type { BindingOpeningRead } from './opening-read';
export { PARKED_VARIABLE } from './parked-variable';
export type { AttachInjections, InheritedSubject, StateAttachRowProps } from './StateAttachRow';
export { StateAttachRow } from './StateAttachRow';
export type {
  StateBindingEditorBaseProps,
  StateBindingEditorProps,
  StateBindingEditorWithInjectionsProps,
  StateBindingEditorWithoutInjectionsProps,
} from './StateBindingEditor';
export { StateBindingEditor } from './StateBindingEditor';
export type { StateBindingSectionProps } from './StateBindingSection';
export { StateBindingSection } from './StateBindingSection';
export type { SubjectScopeFieldsProps } from './SubjectScopeFields';
export { SubjectScopeFields } from './SubjectScopeFields';
export type {
  StoragePresenceQueryLike,
  TemplatedTextReads,
  TemplateNamesQueryLike,
} from './templated-text-catalog';
export { templatedTextCatalog, templatedTextReads } from './templated-text-catalog';
export type { TemplatedJqFieldProps } from './TemplatedJqField';
export { TemplatedJqField } from './TemplatedJqField';
export type {
  BindingSourceSchemas,
  BindingStateAttachments,
  BindingStateOption,
  BindingTemplateJqOption,
  BindingTemplateOption,
  Read,
  SchemaFieldPath,
  TemplatedTextCatalog,
} from './types';
export type { UpdateListProps } from './UpdateRow';
export { UpdateList } from './UpdateRow';
export type {
  DoorQueries,
  DoorReadResult,
  StateBindingDoorData,
  StateBindingTarget,
} from './use-state-binding-data';
export { useInheritedStateBindingData, useStateBindingData } from './use-state-binding-data';
