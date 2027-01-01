/**
 * The design system the package publishes: the primitives, inputs, pickers, layout
 * and report components every feature and plugin builds on, the token names, the
 * icon set and the MCP context widgets.
 */
export type { AccountEndChoiceProps, AccountEndQuery, OwnedChoice } from './account-end-choice';
export { AccountEndChoice, accountEndSettled } from './account-end-choice';
export type { ActionMenuItem, ActionMenuProps } from './action-menu';
export { ActionMenu } from './action-menu';
export type { AgentListQuery, AgentPickerProps } from './agent-picker';
export { AgentPicker } from './agent-picker';
export type {
  AttachmentChipProps,
  AttachmentItem,
  AttachmentPickerProps,
  AttachmentState,
} from './attachment-picker';
export { AttachmentChip, AttachmentPicker, attachmentsReady } from './attachment-picker';
export type { BadgeProps } from './badge';
export { Badge } from './badge';
export type { ChannelListQuery, ChannelPickerProps } from './channel-picker';
export { channelIdentityHint, ChannelPicker } from './channel-picker';
export type { CheckboxProps } from './checkbox';
export { Checkbox } from './checkbox';
export type { ChipGroupProps, ChipOption } from './chip-group';
export { ChipGroup } from './chip-group';
export type { CodeBlockProps } from './code-block';
export { CodeBlock } from './code-block';
export type { CodeEditorProps } from './code-editor';
export { CodeEditor } from './code-editor';
export type { CompletionInputProps } from './completion-input';
export { CompletionInput } from './completion-input';
export type { ConfirmDialogProps } from './confirm-dialog';
export { ConfirmDialog } from './confirm-dialog';
export type { ConfirmedWrite, ConfirmWriteDialogProps } from './confirm-write-dialog';
export { ConfirmWriteDialog } from './confirm-write-dialog';
export type { CopyFieldProps } from './copy-field';
export { CopyField } from './copy-field';
export type { CreatePrincipalDialogProps } from './create-principal-dialog';
export { CreatePrincipalDialog } from './create-principal-dialog';
export type { CreatedPrincipalKind, CreatePrincipalFormProps } from './create-principal-form';
export { CreatePrincipalForm } from './create-principal-form';
export type { DateRangePickerProps, DateRangePreset, DateRangeValue } from './date-range-picker';
export {
  DateRangePicker,
  DEFAULT_DATE_RANGE_PRESETS,
  formatRangeLabel,
  normalizeCustomRange,
} from './date-range-picker';
export type { DeepLinkedRowProps } from './deep-linked-row';
export { DeepLinkedRow } from './deep-linked-row';
export type { DeleteDialogProps } from './delete-dialog';
export { DeleteDialog } from './delete-dialog';
export type { DialogProps } from './dialog';
export { Dialog } from './dialog';
export { DirtyGuardBoundary, GuardedTabs, useRegisterDirty } from './dirty-guard';
export type { DrawerProps } from './drawer';
export { Drawer } from './drawer';
export type { EntityCardGridProps } from './entity-card-grid';
export { EntityCardGrid } from './entity-card-grid';
export type { ErrorBoundaryProps, ErrorBoundaryState } from './error-boundary';
export { ErrorBoundary } from './error-boundary';
export type {
  ExecutionKeyPickerProps,
  ExecutionKeyQuery,
  RunsAsRecordKind,
} from './execution-key-picker';
export {
  canHoldExecutionKey,
  ExecutionKeyPicker,
  RUNS_AS_LABEL,
  runsAsDescription,
} from './execution-key-picker';
export type {
  ExplorerColumn,
  ExplorerEmptyState,
  ExplorerEmptyStates,
  ExplorerSearch,
  ExplorerTags,
  ExplorerViewProps,
  TagVocabularyEntry,
} from './explorer-view';
export {
  buildTagVocabulary,
  ExplorerView,
  matchesSelectedTags,
  UNTAGGED_TOKEN,
} from './explorer-view';
export type { ExtensionComboBuilderProps } from './extension-combo-builder';
export { ExtensionComboBuilder } from './extension-combo-builder';
export type { ExtensionKindGroup } from './extension-grouping';
export { groupByKind } from './extension-grouping';
export type { ExtensionPickerProps } from './extension-picker';
export { ExtensionPicker } from './extension-picker';
export type { ExternalLinkButtonProps } from './external-link';
export { ExternalLinkButton, isSafeHttpUrl } from './external-link';
export type { FailedRefreshBoundaryProps, RefreshableRead } from './failed-refresh-notice';
export {
  FailedRefreshBoundary,
  refreshNounOfTitle,
  useRegisterRefreshableRead,
  useRegisterRefreshableReads,
} from './failed-refresh-notice';
export type { FailedReplyOutcomeProps } from './failed-reply-outcome';
export { FailedReplyOutcome } from './failed-reply-outcome';
export type { FieldControlProps, FieldProps } from './field';
export { Field, useFieldControl } from './field';
export { hasFleetOutcome } from './fleet-outcome';
export type { FleetOutcomeReportProps } from './fleet-outcome-report';
export { FleetOutcomeReport } from './fleet-outcome-report';
export type { FleetReloadReportProps } from './fleet-reload-report';
export { FleetReloadReport } from './fleet-reload-report';
export type { FleetReportProps } from './fleet-report';
export { FleetReport } from './fleet-report';
export { useFocusReturnOnLeave } from './focus-return';
export type { DialogFormProps, FormDialogProps } from './form-dialog';
export { DialogForm, FormDialog, useCloseOnce } from './form-dialog';
export type { GoLiveDialogProps } from './go-live-dialog';
export { GoLiveDialog, goLiveRefusalLine } from './go-live-dialog';
export { isCountHolder } from './holder-kinds';
export type {
  HolderHref,
  HolderListProps,
  HolderPreviewProps,
  HolderPreviewState,
} from './holder-list';
export { HolderList, HolderPreview, previewHolders, useHolderHref } from './holder-list';
export type {
  ControlRefProps,
  GrowingTextareaProps,
  NumberInputProps,
  TextareaProps,
  TextInputProps,
} from './inputs';
export { NumberInput, Textarea, TextInput } from './inputs';
export type { InteractionCardProps } from './interaction-card/interaction-card';
export { answeringControlOf, InteractionCard } from './interaction-card/interaction-card';
export type { JsonDiffProps, JsonDiffRow } from './json-diff';
export { diffJson, JsonDiff } from './json-diff';
export type { JsonTreeProps } from './json-tree';
export { JsonTree } from './json-tree';
export type { KeyValueRowListProps } from './key-value-row-list';
export { KeyValueRowList } from './key-value-row-list';
export type { KeyValueRow } from './key-value-rows';
export {
  KEY_VALUE_HINT,
  keyValueRowOmission,
  keyValueRowsToObject,
  objectToKeyValueRows,
} from './key-value-rows';
export type { HeadingLevel, MarkdownBlock, MarkdownProps } from './markdown';
export { Markdown, parseMarkdown } from './markdown';
export type { McpListingRefusalProps, McpListingRefusalReason } from './mcp-listing-refusal';
export { McpListingRefusal, mcpListingRefusalOf } from './mcp-listing-refusal';
export { mediaCaption } from './media-caption';
export type { MultiToolPickerProps } from './multi-tool-picker';
export { MultiToolPicker } from './multi-tool-picker';
export type { ListReadFlags } from './named-list-picker';
export type { OpenTargetOptions, OpenTargetProps } from './open-target';
export { openTargetProps } from './open-target';
export { OutsideAccessNote } from './outside-access-note';
export type { OverlayDetails, OverlayDetailsFieldsProps } from './overlay-details-fields';
export { OverlayDetailsFields, overlayDetailsPatch } from './overlay-details-fields';
export type { OwedCompletionLineProps } from './owed-completion-line';
export { OwedCompletionLine } from './owed-completion-line';
export type { SharedWith } from './ownership-badges';
export { OwnershipBadges, VisibilityBadge, visibilityLabel } from './ownership-badges';
export { PageFillProvider, useFillViewport, usePageFillActive } from './page-fill';
export type {
  LayoutElementProps,
  PageHeaderProps,
  PageLayoutProps,
  StackProps,
} from './page-header';
export { Page, PageHeader, Stack } from './page-header';
export type { DirectoryRead, PersonOptions, PersonPickerProps } from './person-picker';
export { personOptions, PersonPicker } from './person-picker';
export type { PopoverProps } from './popover';
export { Popover } from './popover';
export type {
  ButtonActionProps,
  ButtonProps,
  ButtonVariant,
  ButtonVariantProps,
  CardProps,
  EmptyStateProps,
  ErrorStateProps,
  LinkButtonProps,
  SkeletonProps,
  SpinnerProps,
  SurfaceProps,
} from './primitives';
export {
  ActionButton,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  Spinner,
} from './primitives';
export { safeHttpUrl } from './primitives';
export type {
  PrincipalActionMenuProps,
  PrincipalActionSubject,
  RolesRead,
} from './principal-action-menu';
export {
  disablePrincipalLine,
  enablePrincipalLine,
  PrincipalActionMenu,
} from './principal-action-menu';
export type { PrincipalListQuery, PrincipalOption, PrincipalPickerProps } from './principal-picker';
export { PrincipalPicker, PRINCIPALS_REFUSED_NOTE } from './principal-picker';
export type { ProgressBarProps } from './progress-bar';
export { ProgressBar } from './progress-bar';
export { PublicationAddress } from './publication-address';
export type { PublicationVersionCellProps } from './publication-version-cell';
export { PublicationVersionCell } from './publication-version-cell';
export type { ContentKind, PublicationKindChoice } from './publication-words';
export {
  CONTENT_KIND_HELP,
  isContentKind,
  publicationKindChoices,
  publicationKindLabel,
  publicationNameHelp,
  publicationStateLabel,
  publishedFilesLabel,
} from './publication-words';
export { PublishDialog } from './publish/publish-dialog';
export type {
  PublishDialogProps,
  PublishRead,
  PublishSource,
} from './publish/publish-dialog-props';
export type { PublishCalls, UseSharedRead } from './publish/use-publish-calls';
export { usePublishCalls } from './publish/use-publish-calls';
export type { RadioGroupProps, RadioOption } from './radio-group';
export { RadioGroup } from './radio-group';
export type { RecordShareDialogProps, ShareRefusal } from './record-share-dialog';
export { RecordShareDialog, shareRefusalLine } from './record-share-dialog';
export type { RecordTargetProps } from './record-target';
export { RecordTarget, SessionTargetsFailure } from './record-target';
export type { RecycleRollSectionProps } from './recycle-roll';
export { RecycleRollSection } from './recycle-roll';
export {
  reportLabelStyle,
  reportNoteStyle,
  reportRowListStyle,
  reportTitleStyle,
} from './report-styles';
export type { RetryFieldProps } from './retry-field';
export { RetryField } from './retry-field';
export type { RevealInputProps } from './reveal-input';
export { RevealInput } from './reveal-input';
export { badgeTriggerStyle, NO_ROLE_LABEL, RoleBadge } from './role-badge';
export type { RunIdCellProps } from './run-id-cell';
export { RunIdCell } from './run-id-cell';
export { RunsAs } from './runs-as';
export type {
  SandboxLimits,
  SandboxProfileListQuery,
  SandboxProfilePickerProps,
} from './sandbox-profile-picker';
export {
  sandboxLimitsLine,
  sandboxNetworkLabel,
  SandboxProfilePicker,
  sandboxProfilesKey,
  sandboxProfilesQuery,
} from './sandbox-profile-picker';
export type {
  OverflowAxis,
  OverflowRegionAttributes,
  ProseScrollLabels,
  ScrollRegionProps,
} from './scroll-region';
export { ScrollRegion, useOverflowRegion, useProseScrollRegions } from './scroll-region';
export type {
  SearchableSelectArgs,
  SearchableSelectGroupsProps,
  SearchableSelectProps,
  SearchableSelectSharedProps,
} from './searchable-select';
export { SearchableSelect } from './searchable-select';
export type { SearchableSelectGroup, SearchableSelectOption } from './searchable-select-model';
export type { FormPageSection, SectionedFormPageProps } from './sectioned-form-page';
export { SectionedFormPage } from './sectioned-form-page';
export type {
  SelectArgs,
  SelectGroup,
  SelectGroupsProps,
  SelectOption,
  SelectProps,
  SelectSharedProps,
} from './select';
export { Select } from './select';
export { CapabilityBadges } from './selected-tool-badges';
export type {
  CaptionedMediaProps,
  MediaDocumentProps,
  MediaImageProps,
  MediaPlayerProps,
  ServedMediaGrammar,
} from './served-media';
export {
  CaptionedMedia,
  isRenderableMediaSrc,
  isServedMediaUrl,
  MediaDocument,
  MediaImage,
  MediaPlayer,
  resolveMediaSrc,
} from './served-media';
export type { SessionListQuery, SessionPickerProps } from './session-picker';
export { SessionPicker } from './session-picker';
export type { ShareDialogProps, ShareWriteState } from './share-dialog';
export { SHARE_NEVER_SHARED_NOTE, ShareDialog } from './share-dialog';
export type { SkeletonRowsProps } from './skeleton-rows';
export { SkeletonRows } from './skeleton-rows';
export type { StepperProps, StepperStatus, StepperStep } from './stepper';
export { Stepper } from './stepper';
export type {
  SubjectSectionKeyFieldProps,
  SubjectSectionProps,
  SubjectSectionSharedProps,
  SubjectSectionTextKeyProps,
  SubjectTargetOption,
  SubjectTargetsRead,
} from './subject-section';
export {
  buildSubject,
  SUBJECT_INCOMPLETE_MESSAGE,
  SubjectSection,
  toSubjectTargetOptions,
  useSubjectFields,
} from './subject-section';
export type {
  NumericColumnProps,
  TableProps,
  TableRowProps,
  TableSectionProps,
  TDProps,
  THProps,
} from './table';
export { Table, TBody, TD, TH, THead, TR } from './table';
export type { TableFrameProps } from './table-frame';
export { LoadingTableFrame, TableFrame } from './table-frame';
export type { TabItem, TabsProps } from './tabs';
export { Tabs } from './tabs';
export type { TagChipsProps, TagsInputProps } from './tags';
export { TagChips, TagsInput } from './tags';
export type {
  TargetChoice,
  TargetFieldsProps,
  TargetKind,
  TargetToolPicker,
} from './target-fields';
export { TARGET_NAME_REQUIRED, TargetFields } from './target-fields';
export type { TeamThingActDialogProps } from './team-thing-act-dialog';
export { TeamThingActDialog } from './team-thing-act-dialog';
export type { TeamThingAct, TeamThingsSubject } from './team-things';
export {
  disableLine,
  enableLine,
  rowActs,
  teamThingsEmpty,
  teamThingsLine,
  transferLine,
} from './team-things';
export type { TeamThingsDialogProps, TeamThingsViewRead } from './team-things-dialog';
export { TeamThingsDialog } from './team-things-dialog';
export type {
  TemplatedTextFieldProps,
  TemplatedTextInlineProps,
  TemplatedTextTemplateOption,
} from './templated-text-field';
export { TemplatedTextField, templatedTextSummary } from './templated-text-field';
export type { TokenName } from './tokens';
export { TOKEN_NAMES } from './tokens';
export type { ToolListQuery, ToolPickerProps } from './tool-picker';
export {
  BADGES_NOTE,
  TOOL_SEARCH_NAMES_ONLY_NOTE,
  ToolPicker,
  toolSearchShown,
} from './tool-picker';
export type { TooltipProps } from './tooltip';
export { Tooltip } from './tooltip';
export type { VersionHistoryEntry, VersionHistoryPanelProps } from './version-history-panel';
export { VersionHistoryPanel } from './version-history-panel';
export type { ViewMode, ViewToggleProps } from './view-toggle';
export { useViewMode, ViewToggle } from './view-toggle';
export type { WriteFailureProps } from './write-failure';
export { WriteFailure } from './write-failure';
export type { WriteNotesProps } from './write-notes';
export { WriteNotes } from './write-notes';

// -- Iconography (the only sanctioned marks; Unicode glyphs are banned) -------
export { IconTile } from './icon-tile';
export type { IconComponent, IconProps } from './icons';
export {
  AgentsIcon,
  AlertTriangleIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  ConnectorsIcon,
  ConversationsIcon,
  CopyIcon,
  DashboardIcon,
  DatabaseIcon,
  DoorsIcon,
  EditIcon,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  FilterIcon,
  FolderIcon,
  GridIcon,
  HooksIcon,
  InteractionsIcon,
  ManifestIcon,
  MarketplaceIcon,
  MediaFormatsIcon,
  MembersIcon,
  MenuIcon,
  MinusIcon,
  MonitorIcon,
  MoonIcon,
  MyThingsIcon,
  NAV_ICONS,
  NotificationsIcon,
  PendingIcon,
  PluginIcon,
  PlusIcon,
  PresetsIcon,
  PublishingIcon,
  SchedulingIcon,
  SearchIcon,
  ServedEndpointsIcon,
  SettingsIcon,
  SignOutIcon,
  SortAscIcon,
  SortDescIcon,
  StorageIcon,
  SunIcon,
  SystemIcon,
  ToolsIcon,
  UnplugIcon,
  VariablesIcon,
  XCircleIcon,
} from './icons';
