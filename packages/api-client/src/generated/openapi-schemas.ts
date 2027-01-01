// DO NOT EDIT — generated from the skeleton OpenAPI artifact.
// Source: packages/api-client/contract-schema/openapi.json
// Regenerate with: pnpm --filter @tai42/api-client run schema:generate
//
// One zod const + inferred type per OpenAPI component. A component that is a contract
// document re-exports the served const; `responseSchemas` maps each operation whose
// success body is the `{"data": …}` envelope to the const of its `data`.
import { z } from 'zod';

import { templatedText } from '../templated-text';
import * as served from './served-schemas';

export const channelTemplate = served.channelTemplate;
export type ChannelTemplate = served.ChannelTemplate;

export const conversionPlace = served.conversionPlace;
export type ConversionPlace = served.ConversionPlace;

export const hookParams = served.hookParams;
export type HookParams = served.HookParams;

export const hookRegister = served.hookRegister;
export type HookRegister = served.HookRegister;

export const hookSubject = served.hookSubject;
export type HookSubject = served.HookSubject;

export const mediaConversion = served.mediaConversion;
export type MediaConversion = served.MediaConversion;

export const mediaConversionDeclare = served.mediaConversionDeclare;
export type MediaConversionDeclare = served.MediaConversionDeclare;

export const mediaFormat = served.mediaFormat;
export type MediaFormat = served.MediaFormat;

export const publicationSettings = served.publicationSettings;
export type PublicationSettings = served.PublicationSettings;

export const publicationVersionBody = served.publicationVersionBody;
export type PublicationVersionBody = served.PublicationVersionBody;

export const roleDefinition = served.roleDefinition;
export type RoleDefinition = served.RoleDefinition;

export const scheduleCreate = served.scheduleCreate;
export type ScheduleCreate = served.ScheduleCreate;

export const scheduleListRow = served.scheduleListRow;
export type ScheduleListRow = served.ScheduleListRow;

export const stateAttach = served.stateAttach;
export type StateAttach = served.StateAttach;

export const stateBinding = served.stateBinding;
export type StateBinding = served.StateBinding;

export const stateInjection = served.stateInjection;
export type StateInjection = served.StateInjection;

export const stateTemplateDocument = served.stateTemplateDocument;
export type StateTemplateDocument = served.StateTemplateDocument;

export const stateUpdate = served.stateUpdate;
export type StateUpdate = served.StateUpdate;

export const targetConversationConfig = served.targetConversationConfig;
export type TargetConversationConfig = served.TargetConversationConfig;

export const jsonValue = z.unknown();
export type JsonValue = z.infer<typeof jsonValue>;

export const advisorySnapshot = z.object({ "advisories": z.array(z.record(z.string(), jsonValue)), "fetched_at": z.string() });
export type AdvisorySnapshot = z.infer<typeof advisorySnapshot>;

export const kindCapabilities = z.object({ "custom_image": z.boolean().default(false), "images": z.boolean().default(false), "structured_output": z.boolean().default(false) }).strict();
export type KindCapabilities = z.infer<typeof kindCapabilities>;

export const agentKindEntry = z.object({ "capabilities": kindCapabilities, "description": z.string(), "kind_settings_schema": jsonValue, "name": z.string(), "signin_connector": z.string().nullable(), "skills_path": z.string() });
export type AgentKindEntry = z.infer<typeof agentKindEntry>;

export const agentKindListing = z.object({ "items": z.array(agentKindEntry), "total": z.number().int() });
export type AgentKindListing = z.infer<typeof agentKindListing>;

export const conversionLine = z.object({ "from_format": z.string().regex(new RegExp("^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}$")), "to_format": z.string().regex(new RegExp("^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}$")) }).strict();
export type ConversionLine = z.infer<typeof conversionLine>;

export const retryLevel = z.enum(["never","never_reached","not_known","returned_failure"]);
export type RetryLevel = z.infer<typeof retryLevel>;

export const storedFolderInput = z.object({ "item": z.string().min(1).nullable().default(null), "name": z.string(), "source": z.string().min(1).nullable().default(null) }).strict();
export type StoredFolderInput = z.infer<typeof storedFolderInput>;

export const preparedEnvironmentPackages = z.object({ "apt": z.array(z.string()).default([]), "npm": z.array(z.string()).default([]), "pip": z.array(z.string()).default([]) }).strict();
export type PreparedEnvironmentPackages = z.infer<typeof preparedEnvironmentPackages>;

export const templateEnvironment = z.object({ "image": z.string().nullable().default(null), "packages": preparedEnvironmentPackages.nullable().default(null) }).strict();
export type TemplateEnvironment = z.infer<typeof templateEnvironment>;

export const agentTemplateBodyInput = z.object({ "conversions": z.array(conversionLine).default([]), "environment": templateEnvironment.optional(), "instructions": z.string(), "keep_running": z.boolean().default(false), "kind": z.string().min(1), "kind_folders": z.array(storedFolderInput).default([]), "kind_settings": z.record(z.string(), z.unknown()).default({}), "retention_seconds": z.number().int().gt(0).nullable().default(null), "retry": retryLevel.default("never_reached"), "sandbox_profile": z.string().nullable().default(null), "skills": z.array(storedFolderInput).default([]), "tools": z.union([z.array(z.string()), z.literal("all-readable"), z.null()]).default(null) }).strict();
export type AgentTemplateBodyInput = z.infer<typeof agentTemplateBodyInput>;

export const storedFolderOutput = z.object({ "files": z.array(z.string()).nullable().default(null), "item": z.string().min(1).nullable().default(null), "name": z.string(), "source": z.string().min(1).nullable().default(null), "version": z.string().nullable().default(null) }).strict();
export type StoredFolderOutput = z.infer<typeof storedFolderOutput>;

export const agentTemplateBodyOutput = z.object({ "conversions": z.array(conversionLine).default([]), "environment": templateEnvironment.optional(), "instructions": z.string(), "keep_running": z.boolean().default(false), "kind": z.string().min(1), "kind_folders": z.array(storedFolderOutput).default([]), "kind_settings": z.record(z.string(), z.unknown()).default({}), "retention_seconds": z.number().int().gt(0).nullable().default(null), "retry": retryLevel.default("never_reached"), "sandbox_profile": z.string().nullable().default(null), "skills": z.array(storedFolderOutput).default([]), "tools": z.union([z.array(z.string()), z.literal("all-readable"), z.null()]).default(null) }).strict();
export type AgentTemplateBodyOutput = z.infer<typeof agentTemplateBodyOutput>;

export const agentTemplateCreate = z.object({ "conversions": z.array(conversionLine).default([]), "environment": templateEnvironment.optional(), "instructions": z.string(), "keep_running": z.boolean().default(false), "kind": z.string().min(1), "kind_folders": z.array(storedFolderInput).default([]), "kind_settings": z.record(z.string(), z.unknown()).default({}), "name": z.string(), "retention_seconds": z.number().int().gt(0).nullable().default(null), "retry": retryLevel.default("never_reached"), "sandbox_profile": z.string().nullable().default(null), "skills": z.array(storedFolderInput).default([]), "tools": z.union([z.array(z.string()), z.literal("all-readable"), z.null()]).default(null) }).strict();
export type AgentTemplateCreate = z.infer<typeof agentTemplateCreate>;

export const agentTemplateDefaults = z.object({ "instructions": z.string(), "tools": z.union([z.array(z.string()), z.literal("all-readable")]) });
export type AgentTemplateDefaults = z.infer<typeof agentTemplateDefaults>;

export const agentTemplateDeleted = z.object({ "name": z.string() });
export type AgentTemplateDeleted = z.infer<typeof agentTemplateDeleted>;

export const agentTemplateEntry = z.object({ "enabled": z.boolean(), "kind": z.string(), "name": z.string(), "owner": z.string(), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "version": z.number().int(), "visibility": z.enum(["private","shared"]) });
export type AgentTemplateEntry = z.infer<typeof agentTemplateEntry>;

export const agentTemplateListing = z.object({ "items": z.array(agentTemplateEntry), "total": z.number().int() });
export type AgentTemplateListing = z.infer<typeof agentTemplateListing>;

export const agentTemplateRename = z.object({ "new_name": z.string() }).strict();
export type AgentTemplateRename = z.infer<typeof agentTemplateRename>;

export const agentTemplateRollback = z.object({ "version": z.number().int().gte(1) }).strict();
export type AgentTemplateRollback = z.infer<typeof agentTemplateRollback>;

export const agentTemplateTags = z.object({ "tags": z.array(z.string()) }).strict();
export type AgentTemplateTags = z.infer<typeof agentTemplateTags>;

export const agentTemplateValidation = z.object({ "valid": z.literal(true) });
export type AgentTemplateValidation = z.infer<typeof agentTemplateValidation>;

export const agentTemplateVersionView = z.object({ "body": agentTemplateBodyOutput, "created_at": z.string(), "is_current": z.boolean(), "tags": z.array(z.string()), "version": z.number().int() });
export type AgentTemplateVersionView = z.infer<typeof agentTemplateVersionView>;

export const agentTemplateVersionList = z.array(agentTemplateVersionView);
export type AgentTemplateVersionList = z.infer<typeof agentTemplateVersionList>;

export const agentTemplateVersionTags = z.object({ "name": z.string(), "tags": z.array(z.string()), "version": z.number().int() });
export type AgentTemplateVersionTags = z.infer<typeof agentTemplateVersionTags>;

export const agentTemplateView = z.object({ "conversions": z.array(conversionLine).default([]), "enabled": z.boolean(), "environment": templateEnvironment.optional(), "instructions": z.string(), "keep_running": z.boolean().default(false), "kind": z.string().min(1), "kind_folders": z.array(storedFolderOutput).default([]), "kind_settings": z.record(z.string(), z.unknown()).default({}), "name": z.string(), "owner": z.string(), "retention_seconds": z.number().int().gt(0).nullable().default(null), "retry": retryLevel.default("never_reached"), "sandbox_profile": z.string().nullable().default(null), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "skills": z.array(storedFolderOutput).default([]), "tools": z.union([z.array(z.string()), z.literal("all-readable"), z.null()]).default(null), "transferred_at": z.string().datetime({ offset: true }).nullable().default(null), "transferred_by": z.string().nullable().default(null), "version": z.number().int(), "visibility": z.enum(["private","shared"]) }).strict();
export type AgentTemplateView = z.infer<typeof agentTemplateView>;

export const agentsConfig = z.object({ "exclude": z.array(z.string()).default([]), "include": z.array(z.string()).default([]), "module": z.string(), "title": z.string() }).strict();
export type AgentsConfig = z.infer<typeof agentsConfig>;

export const agentsEntriesAdd = z.object({ "entries": z.array(agentsConfig), "replace": z.boolean().default(false) });
export type AgentsEntriesAdd = z.infer<typeof agentsEntriesAdd>;

export const answerFormat = z.enum(["text","confirm","select","form","external","free"]);
export type AnswerFormat = z.infer<typeof answerFormat>;

export const pageCopy = z.object({ "heading": z.string().nullable().default(null), "text": z.string().nullable().default(null) }).strict();
export type PageCopy = z.infer<typeof pageCopy>;

export const answerPageWording = z.object({ "awaiting": pageCopy.nullable().default(null), "confirm": pageCopy.nullable().default(null), "done": pageCopy.nullable().default(null), "submitted": pageCopy.nullable().default(null) }).strict();
export type AnswerPageWording = z.infer<typeof answerPageWording>;

export const formOption = z.object({ "description": z.string().nullable().default(null), "label": z.string().nullable().default(null), "value": z.string() }).strict();
export type FormOption = z.infer<typeof formOption>;

export const formData = z.object({ "options": z.record(z.string(), z.array(formOption)).default({}), "values": z.record(z.string(), z.unknown()).default({}) }).strict();
export type FormData = z.infer<typeof formData>;

export const displayBlock = z.object({ "alt": z.string().nullable().default(null), "kind": z.enum(["heading","body","image"]), "slot": z.string().nullable().default(null), "src": z.string().nullable().default(null), "text": z.string().nullable().default(null) }).strict();
export type DisplayBlock = z.infer<typeof displayBlock>;

export const fieldElement = z.object({ "kind": z.literal("field"), "name": z.string() }).strict();
export type FieldElement = z.infer<typeof fieldElement>;

export const formPage = z.object({ "button_label": z.string().nullable().default(null), "elements": z.array(z.discriminatedUnion("kind", [fieldElement, displayBlock])), "kind": z.enum(["input","review"]).default("input"), "title": z.string() }).strict();
export type FormPage = z.infer<typeof formPage>;

export const linkOption = z.object({ "kind": z.literal("link").default("link"), "label": z.string(), "url": z.string() }).strict();
export type LinkOption = z.infer<typeof linkOption>;

export const locationElement = z.object({ "address": z.string().nullable().default(null), "latitude": z.number(), "longitude": z.number(), "name": z.string().nullable().default(null) }).strict();
export type LocationElement = z.infer<typeof locationElement>;

export const convertedMedia = z.object({ "error": z.string().nullable().default(null), "format": z.string().nullable().default(null), "text": z.string().nullable().default(null), "tool": z.string().nullable().default(null), "url": z.string().nullable().default(null) }).strict();
export type ConvertedMedia = z.infer<typeof convertedMedia>;

export const mediaKind = z.enum(["image","link","document","video","audio"]);
export type MediaKind = z.infer<typeof mediaKind>;

export const mediaItem = z.object({ "caption": z.string().nullable().default(null), "converted": convertedMedia.nullable().default(null).readonly(), "filename": z.string().nullable().default(null), "kind": mediaKind, "url": z.string() }).strict();
export type MediaItem = z.infer<typeof mediaItem>;

export const replyOption = z.object({ "description": z.string().nullable().default(null), "id": z.string().nullable().default(null), "kind": z.literal("reply").default("reply"), "text": z.string() }).strict();
export type ReplyOption = z.infer<typeof replyOption>;

export const optionSection = z.object({ "rows": z.array(replyOption), "title": z.string() }).strict();
export type OptionSection = z.infer<typeof optionSection>;

export const answerWording = z.object({ "confirm": z.string().nullable().default(null), "decline": z.string().nullable().default(null), "open": z.string().nullable().default(null), "reply_hint": z.string().nullable().default(null), "submit": z.string().nullable().default(null) }).strict();
export type AnswerWording = z.infer<typeof answerWording>;

export const choiceWording = z.object({ "group_label": z.string().nullable().default(null), "label": z.string().nullable().default(null), "reply_hint": z.string().nullable().default(null) }).strict();
export type ChoiceWording = z.infer<typeof choiceWording>;

export const fieldWording = z.object({ "add_item": z.string().nullable().default(null), "choice_label": z.string().nullable().default(null), "false_label": z.string().nullable().default(null), "invalid": z.string().nullable().default(null), "item_label": z.string().nullable().default(null), "length_hint": z.string().nullable().default(null), "no_items": z.string().nullable().default(null), "remove_item": z.string().nullable().default(null), "required": z.string().nullable().default(null), "true_label": z.string().nullable().default(null) }).strict();
export type FieldWording = z.infer<typeof fieldWording>;

export const formWording = z.object({ "back": z.string().nullable().default(null), "cancel": z.string().nullable().default(null), "fields": z.record(z.string(), fieldWording).default({}), "open": z.string().nullable().default(null), "review_empty": z.string().nullable().default(null), "step_progress": z.string().nullable().default(null), "submit": z.string().nullable().default(null), "title": z.string().nullable().default(null) }).strict();
export type FormWording = z.infer<typeof formWording>;

export const lineWording = z.object({ "answer_link": z.string().nullable().default(null), "deadline": z.string().nullable().default(null), "options": z.string().nullable().default(null), "reply": z.string().nullable().default(null) }).strict();
export type LineWording = z.infer<typeof lineWording>;

export const countdownWording = z.object({ "one_second_left": z.string().nullable().default(null), "seconds_left": z.string().nullable().default(null), "under_half_minute": z.string().nullable().default(null), "under_minute": z.string().nullable().default(null), "under_ten_seconds": z.string().nullable().default(null) }).strict();
export type CountdownWording = z.infer<typeof countdownWording>;

export const statusWording = z.object({ "answered": z.string().nullable().default(null), "closed": z.string().nullable().default(null), "countdown": countdownWording.nullable().default(null), "expired": z.string().nullable().default(null), "sending": z.string().nullable().default(null), "sent": z.string().nullable().default(null) }).strict();
export type StatusWording = z.infer<typeof statusWording>;

export const wording = z.object({ "answer": answerWording.nullable().default(null), "answer_page": answerPageWording.nullable().default(null), "choice": choiceWording.nullable().default(null), "form": formWording.nullable().default(null), "lines": lineWording.nullable().default(null), "status": statusWording.nullable().default(null) }).strict();
export type Wording = z.infer<typeof wording>;

export const answerPart = z.object({ "data": formData.nullable().default(null), "delivery_text": z.string().nullable().default(null), "footer": z.string().nullable().default(null), "form_tag": z.string().nullable().default(null), "header": mediaItem.nullable().default(null), "location": locationElement.nullable().default(null), "media": z.array(mediaItem).nullable().default(null), "message": z.string().default(""), "options": z.array(z.discriminatedUnion("kind", [replyOption, linkOption])).nullable().default(null), "pages": z.array(formPage).nullable().default(null), "schema": z.record(z.string(), z.unknown()).nullable().default(null), "sections": z.array(optionSection).nullable().default(null), "template": channelTemplate.nullable().default(null), "time_zone": z.string().nullable().default(null), "wording": wording.nullable().default(null) }).strict();
export type AnswerPart = z.infer<typeof answerPart>;

export const overlapPolicy = z.object({ "deliver": z.enum(["one","all"]).default("one"), "running": z.enum(["continue","cancel"]).default("continue"), "settle_seconds": z.number().int().gte(0).lte(30).default(0) });
export type OverlapPolicy = z.infer<typeof overlapPolicy>;

export const pluralForms = z.record(z.string(), z.string().regex(new RegExp("\\S")).min(1).max(2000));
export type PluralForms = z.infer<typeof pluralForms>;

export const localizedReplyText = z.record(z.string(), z.union([z.string().regex(new RegExp("\\S")).min(1).max(2000), pluralForms]));
export type LocalizedReplyText = z.infer<typeof localizedReplyText>;

export const replyTexts = z.record(z.string(), localizedReplyText);
export type ReplyTexts = z.infer<typeof replyTexts>;

export const apiConversationRouteCreate = z.object({ "answer_retention_ttl_seconds": z.number().int().gt(0).nullable().default(null), "callback_url": z.string().regex(new RegExp("^[hH][tT][tT][pP][sS]://[^/?#@]+(?:[/?#]|$)")).nullable().default(null), "cancel_expr": templatedText.nullable().default(null), "connection_id": z.null().default(null), "conversions": z.array(conversionLine).default([]), "door": z.literal("api:conversations-messages"), "extras_expr": templatedText.nullable().default(null), "initial_mode": z.enum(["agent","manual"]).default("agent"), "locale": z.string().nullable().default(null), "max_outbound_chunks": z.number().int().gt(0).nullable().default(null), "our_identity": z.null().default(null), "overlap": overlapPolicy.default({"deliver":"one","running":"continue","settle_seconds":0}), "owed_greeting_ttl_seconds": z.number().int().gt(0).nullable().default(null), "pair_code_ttl_seconds": z.number().int().gt(0).nullable().default(null), "reply_expr": templatedText.nullable().default(null), "reply_texts": replyTexts.nullable().default(null), "resume_expr": templatedText.nullable().default(null), "retry": retryLevel.default("never_reached"), "route_name": z.string().regex(new RegExp("^[a-z0-9-]+$")), "runs_as": z.string().min(1).nullable().default(null), "start_expr": templatedText.nullable().default(null), "sync_wait_max_seconds": z.number().int().gt(0).nullable().default(null), "target_kind": z.enum(["agent","tool","session"]), "target_name": z.string().min(1), "turns_per_hour_override": z.number().int().gt(0).nullable().default(null), "working_signal_max_seconds": z.number().gte(0).nullable().default(null) }).strict();
export type ApiConversationRouteCreate = z.infer<typeof apiConversationRouteCreate>;

export const routeConnectionView = z.object({ "account_identity": z.string(), "connection_id": z.string(), "refusal": z.string().nullable().default(null) });
export type RouteConnectionView = z.infer<typeof routeConnectionView>;

export const apiConversationRouteView = z.object({ "answer_retention_ttl_seconds": z.number().int().gt(0).nullable().default(null), "callback_url": z.string().regex(new RegExp("^[hH][tT][tT][pP][sS]://[^/?#@]+(?:[/?#]|$)")).nullable().default(null), "cancel_expr": templatedText.nullable().default(null), "connection": routeConnectionView.nullable().default(null), "connection_id": z.null().default(null), "conversions": z.array(conversionLine).default([]), "door": z.literal("api:conversations-messages"), "enabled": z.boolean().default(true), "extras_expr": templatedText.nullable().default(null), "initial_mode": z.enum(["agent","manual"]).default("agent"), "locale": z.string().nullable().default(null), "max_outbound_chunks": z.number().int().gt(0).nullable().default(null), "our_identity": z.null().default(null), "overlap": overlapPolicy.default({"deliver":"one","running":"continue","settle_seconds":0}), "owed_greeting_ttl_seconds": z.number().int().gt(0).nullable().default(null), "owner": z.string().min(1), "pair_code_ttl_seconds": z.number().int().gt(0).nullable().default(null), "reply_expr": templatedText.nullable().default(null), "reply_texts": replyTexts.nullable().default(null), "resume_expr": templatedText.nullable().default(null), "retry": retryLevel.default("never_reached"), "route_name": z.string().regex(new RegExp("^[a-z0-9-]+$")), "runs_as": z.string().min(1).nullable().default(null), "runs_as_fingerprint": z.string().nullable().default(null), "shared_with": z.union([z.array(z.string().min(1)).min(1), z.literal("*"), z.null()]).default(null), "start_expr": templatedText.nullable().default(null), "sync_wait_max_seconds": z.number().int().gt(0).nullable().default(null), "target_kind": z.enum(["agent","tool","session"]), "target_name": z.string().min(1), "transferred_at": z.string().datetime({ offset: true }).nullable().default(null), "transferred_by": z.string().min(1).nullable().default(null), "turns_per_hour_override": z.number().int().gt(0).nullable().default(null), "visibility": z.enum(["private","shared"]).default("private"), "working_signal_max_seconds": z.number().gte(0).nullable().default(null) }).strict();
export type ApiConversationRouteView = z.infer<typeof apiConversationRouteView>;

export const apiKeyCreate = z.object({ "condition": templatedText.nullable().default(null), "description": z.string().min(1), "owner_user_id": z.string().nullable().default(null), "policy_data": z.record(z.string(), z.unknown()).nullable().default(null), "scopes": z.array(z.string()), "user_id": z.string().min(1) });
export type ApiKeyCreate = z.infer<typeof apiKeyCreate>;

export const apiKeyCreateResult = z.object({ "api_key": z.string(), "key_fingerprint": z.string() });
export type ApiKeyCreateResult = z.infer<typeof apiKeyCreateResult>;

export const apiKeyEdit = z.object({ "condition": templatedText.nullable().default(null), "description": z.string().min(1).nullable().default(null), "policy_data": z.record(z.string(), z.unknown()).nullable().default(null), "scopes": z.array(z.string()).nullable().default(null) }).strict();
export type ApiKeyEdit = z.infer<typeof apiKeyEdit>;

export const apiToolsListsUpdate = z.object({ "exclude_add": z.array(z.string()).default([]), "exclude_remove": z.array(z.string()).default([]), "include_add": z.array(z.string()).default([]), "include_remove": z.array(z.string()).default([]) });
export type ApiToolsListsUpdate = z.infer<typeof apiToolsListsUpdate>;

export const appLaneView = z.object({ "held_profile": z.string().nullable(), "held_version": z.number().int().nullable(), "start_error": z.string().nullable(), "start_output": z.string().nullable(), "started_at": z.string().datetime({ offset: true }).nullable(), "state": z.enum(["nothing published","starting","up","failed","asleep"]), "version": z.number().int().nullable() });
export type AppLaneView = z.infer<typeof appLaneView>;

export const awaitingWorker = z.object({ "keys": z.array(z.string()), "name": z.string() });
export type AwaitingWorker = z.infer<typeof awaitingWorker>;

export const fanoutWorkerResult = z.object({ "detail": z.string().nullable().default(null), "error": z.string().nullable().default(null), "name": z.string(), "outcome": z.string(), "payload": jsonValue.nullable().default(null) });
export type FanoutWorkerResult = z.infer<typeof fanoutWorkerResult>;

export const fanoutSummary = z.object({ "error": z.string().nullable().default(null), "local_only": z.boolean().nullable().default(null), "mode": z.string(), "note": z.string().nullable().default(null), "op": z.string().nullable().default(null), "reachable": z.boolean().nullable().default(null), "results": z.array(fanoutWorkerResult).nullable().default(null) });
export type FanoutSummary = z.infer<typeof fanoutSummary>;

export const freshLife = z.object({ "generation": z.number().int(), "kind": z.string(), "name": z.string() });
export type FreshLife = z.infer<typeof freshLife>;

export const recycleEntry = z.object({ "detail": z.string().nullable().default(null), "generation_before": z.number().int(), "keys": z.array(z.string()), "kind": z.string(), "name": z.string(), "status": z.string() });
export type RecycleEntry = z.infer<typeof recycleEntry>;

export const recycleStop = z.object({ "detail": z.string(), "kind": z.string(), "name": z.string().nullable() });
export type RecycleStop = z.infer<typeof recycleStop>;

export const recycleRoll = z.object({ "fresh": z.array(freshLife), "recycle": z.array(recycleEntry), "recycle_stopped": recycleStop.nullable().default(null), "skipped": z.array(z.string()) });
export type RecycleRoll = z.infer<typeof recycleRoll>;

export const applyResponse = z.object({ "awaiting_respawn": z.array(awaitingWorker).default([]), "env_keys": z.number().int(), "fanout": fanoutSummary, "recycle": recycleRoll.nullable().default(null), "roll_deferred": z.boolean().default(false), "roll_deferred_to": z.string().nullable().default(null), "span_release_error": z.string().nullable().default(null), "status": z.string() });
export type ApplyResponse = z.infer<typeof applyResponse>;

export const applyResult = z.object({ "applied": z.boolean(), "data": z.record(z.string(), z.unknown()).nullable().default(null), "seq": z.number().nullable().default(null), "skipped": z.array(z.record(z.string(), z.unknown())).default([]) }).strict();
export type ApplyResult = z.infer<typeof applyResult>;

export const replyToStatus = z.enum(["found","not_found","sensitive","no_text"]);
export type ReplyToStatus = z.infer<typeof replyToStatus>;

export const replyTo = z.object({ "message_id": z.string(), "status": replyToStatus, "text": z.string().nullable() }).strict();
export type ReplyTo = z.infer<typeof replyTo>;

export const askReplyView = z.object({ "answer": z.unknown().nullable(), "answered_at": z.string().datetime({ offset: true }).nullable().default(null), "medium_message_id": z.string().nullable().default(null), "reply_to": replyTo.nullable().default(null) });
export type AskReplyView = z.infer<typeof askReplyView>;

export const askSendView = z.object({ "answer_format": z.string().nullable().default(null), "attempts": z.number().int().gte(0).nullable().default(null), "interaction_id": z.string().min(1).nullable().default(null), "sensitive": z.boolean(), "timed_out_attempts": z.array(z.number().int()).nullable().default(null) });
export type AskSendView = z.infer<typeof askSendView>;

export const stateSubject = z.object({ "key": z.string(), "kind": z.string(), "target_kind": z.enum(["agent","tool","session"]), "target_name": z.string().min(1) }).strict();
export type StateSubject = z.infer<typeof stateSubject>;

export const heldPendingSave = z.object({ "held_by": z.string(), "save_id": z.string(), "subjects": z.array(stateSubject).default([]) }).strict();
export type HeldPendingSave = z.infer<typeof heldPendingSave>;

export const heldPendingSaveList = z.array(heldPendingSave);
export type HeldPendingSaveList = z.infer<typeof heldPendingSaveList>;

export const attachAck = z.object({ "attached": z.boolean(), "held": heldPendingSaveList.optional(), "migrated": z.number().int().nullable().default(null), "state": z.string(), "template": z.string(), "version": z.number().int() });
export type AttachAck = z.infer<typeof attachAck>;

export const stateMigration = z.object({ "program": z.string().min(1) }).strict();
export type StateMigration = z.infer<typeof stateMigration>;

export const attachBody = z.object({ "declarations": z.record(z.string(), z.unknown()).default({}), "migration": stateMigration.nullable().default(null), "options": z.record(z.string(), z.unknown()).default({}), "parameters": z.record(z.string(), z.unknown()).default({}), "path": z.array(z.string()).default([]) }).strict();
export type AttachBody = z.infer<typeof attachBody>;

export const attachCheck = z.object({ "admitted": z.literal(true), "state": z.string(), "template": z.string() });
export type AttachCheck = z.infer<typeof attachCheck>;

export const attachUpdateAck = z.object({ "state": z.string(), "template": z.string(), "updated": z.boolean() });
export type AttachUpdateAck = z.infer<typeof attachUpdateAck>;

export const attachedProgram = z.object({ "description": z.string(), "name": z.string(), "params": z.array(z.string()), "purpose": z.enum(["input","update"]), "writes": z.array(z.array(z.string().min(1))) }).strict();
export type AttachedProgram = z.infer<typeof attachedProgram>;

export const attachedTemplate = z.object({ "close_input_schema": z.record(z.string(), z.unknown()).nullable(), "declarations_schema": z.record(z.string(), z.unknown()).nullable(), "description": z.string(), "enabled": z.boolean(), "owner": z.string(), "programs": z.array(attachedProgram), "reads": z.enum(["programs","free"]) }).strict();
export type AttachedTemplate = z.infer<typeof attachedTemplate>;

export const imageUrl = z.object({ "url": z.string() }).strict();
export type ImageUrl = z.infer<typeof imageUrl>;

export const storedFile = z.object({ "file": z.string().regex(new RegExp("\\S")).min(1) }).strict();
export type StoredFile = z.infer<typeof storedFile>;

export const attachment = z.union([z.string().regex(new RegExp("\\S")).min(1), storedFile, imageUrl]);
export type Attachment = z.infer<typeof attachment>;

export const backendInfo = z.object({ "backend": z.string().nullable().default(null), "module": z.string().nullable().default(null), "present": z.boolean() });
export type BackendInfo = z.infer<typeof backendInfo>;

export const backupExport = z.object({ "sections": z.array(z.string()) });
export type BackupExport = z.infer<typeof backupExport>;

export const backupExportDocument = z.object({ "created_at": z.string(), "errors": z.record(z.string(), z.string()), "sections": z.record(z.string(), z.unknown()), "version": z.number().int() });
export type BackupExportDocument = z.infer<typeof backupExportDocument>;

export const backupImport = z.object({ "document": z.record(z.string(), z.unknown()), "mode": z.enum(["skip","overwrite"]).default("skip"), "sections": z.array(z.string()) });
export type BackupImport = z.infer<typeof backupImport>;

export const backupSectionReport = z.object({ "awaiting_respawn": z.array(awaitingWorker).default([]), "created": z.number().int().default(0), "details": z.record(z.string(), z.unknown()).default({}), "errors": z.array(z.string()).default([]), "fanout": fanoutSummary.nullable().default(null), "notes": z.array(z.string()).default([]), "recycle": recycleRoll.nullable().default(null), "roll_deferred": z.boolean().default(false), "roll_deferred_to": z.string().nullable().default(null), "skipped": z.number().int().default(0), "span_release_error": z.string().nullable().default(null), "updated": z.number().int().default(0) }).strict();
export type BackupSectionReport = z.infer<typeof backupSectionReport>;

export const backupImportResult = z.object({ "ok": z.boolean(), "sections": z.record(z.string(), backupSectionReport) });
export type BackupImportResult = z.infer<typeof backupImportResult>;

export const backupSectionInfo = z.object({ "name": z.string(), "secret": z.boolean() });
export type BackupSectionInfo = z.infer<typeof backupSectionInfo>;

export const backupSectionListing = z.array(backupSectionInfo);
export type BackupSectionListing = z.infer<typeof backupSectionListing>;

export const buttonMethod = z.object({ "href": z.string(), "icon": z.string().nullable().default(null), "id": z.string().min(1), "label": z.string().min(1), "shape": z.literal("button").default("button") }).strict();
export type ButtonMethod = z.infer<typeof buttonMethod>;

export const cacheClearResult = z.object({ "cleared": z.boolean(), "fanout": fanoutSummary });
export type CacheClearResult = z.infer<typeof cacheClearResult>;

export const channelConversationRouteCreate = z.object({ "answer_retention_ttl_seconds": z.number().int().gt(0).nullable().default(null), "callback_url": z.null().default(null), "cancel_expr": templatedText.nullable().default(null), "connection_id": z.string().regex(new RegExp("\\S")).nullable().default(null), "conversions": z.array(conversionLine).default([]), "door": z.string().regex(new RegExp("^channel:[^:]*[^:\\s][^:]*$")), "extras_expr": templatedText.nullable().default(null), "initial_mode": z.enum(["agent","manual"]).default("agent"), "locale": z.string().nullable().default(null), "max_outbound_chunks": z.number().int().gt(0).nullable().default(null), "our_identity": z.string().regex(new RegExp("\\S")).nullable().default(null), "overlap": overlapPolicy.default({"deliver":"one","running":"continue","settle_seconds":0}), "owed_greeting_ttl_seconds": z.number().int().gt(0).nullable().default(null), "pair_code_ttl_seconds": z.number().int().gt(0).nullable().default(null), "reply_expr": templatedText.nullable().default(null), "reply_texts": replyTexts.nullable().default(null), "resume_expr": templatedText.nullable().default(null), "retry": retryLevel.default("never_reached"), "route_name": z.string().regex(new RegExp("^[a-z0-9-]+$")), "runs_as": z.string().min(1).nullable().default(null), "start_expr": templatedText.nullable().default(null), "sync_wait_max_seconds": z.number().int().gt(0).nullable().default(null), "target_kind": z.enum(["agent","tool","session"]), "target_name": z.string().min(1), "turns_per_hour_override": z.number().int().gt(0).nullable().default(null), "working_signal_max_seconds": z.number().gte(0).nullable().default(null) }).strict();
export type ChannelConversationRouteCreate = z.infer<typeof channelConversationRouteCreate>;

export const channelConversationRouteView = z.object({ "answer_retention_ttl_seconds": z.number().int().gt(0).nullable().default(null), "callback_url": z.null().default(null), "cancel_expr": templatedText.nullable().default(null), "connection": routeConnectionView.nullable().default(null), "connection_id": z.string().regex(new RegExp("\\S")).nullable().default(null), "conversions": z.array(conversionLine).default([]), "door": z.string().regex(new RegExp("^channel:[^:]*[^:\\s][^:]*$")), "enabled": z.boolean().default(true), "extras_expr": templatedText.nullable().default(null), "initial_mode": z.enum(["agent","manual"]).default("agent"), "locale": z.string().nullable().default(null), "max_outbound_chunks": z.number().int().gt(0).nullable().default(null), "our_identity": z.string().regex(new RegExp("\\S")), "overlap": overlapPolicy.default({"deliver":"one","running":"continue","settle_seconds":0}), "owed_greeting_ttl_seconds": z.number().int().gt(0).nullable().default(null), "owner": z.string().min(1), "pair_code_ttl_seconds": z.number().int().gt(0).nullable().default(null), "reply_expr": templatedText.nullable().default(null), "reply_texts": replyTexts.nullable().default(null), "resume_expr": templatedText.nullable().default(null), "retry": retryLevel.default("never_reached"), "route_name": z.string().regex(new RegExp("^[a-z0-9-]+$")), "runs_as": z.string().min(1).nullable().default(null), "runs_as_fingerprint": z.string().nullable().default(null), "shared_with": z.union([z.array(z.string().min(1)).min(1), z.literal("*"), z.null()]).default(null), "start_expr": templatedText.nullable().default(null), "sync_wait_max_seconds": z.number().int().gt(0).nullable().default(null), "target_kind": z.enum(["agent","tool","session"]), "target_name": z.string().min(1), "transferred_at": z.string().datetime({ offset: true }).nullable().default(null), "transferred_by": z.string().min(1).nullable().default(null), "turns_per_hour_override": z.number().int().gt(0).nullable().default(null), "visibility": z.enum(["private","shared"]).default("private"), "working_signal_max_seconds": z.number().gte(0).nullable().default(null) }).strict();
export type ChannelConversationRouteView = z.infer<typeof channelConversationRouteView>;

export const channelEntry = z.object({ "connector_id": z.string().nullable(), "identity_hint": z.string().nullable(), "name": z.string() });
export type ChannelEntry = z.infer<typeof channelEntry>;

export const channelListing = z.object({ "channels": z.array(channelEntry) });
export type ChannelListing = z.infer<typeof channelListing>;

export const checkpointSweepResult = z.object({ "finished_minutes": z.number().int(), "finished_swept": z.array(z.string()), "provider": z.string(), "skipped": z.string().nullable().default(null), "spared": z.array(z.string()), "swept_count": z.number().int(), "waiting_minutes": z.number().int(), "waiting_swept": z.array(z.string()) });
export type CheckpointSweepResult = z.infer<typeof checkpointSweepResult>;

export const claimExchange = z.object({ "token": z.string().min(1) });
export type ClaimExchange = z.infer<typeof claimExchange>;

export const claimExchangeResult = z.object({ "token": z.string(), "user_id": z.string() });
export type ClaimExchangeResult = z.infer<typeof claimExchangeResult>;

export const claimLinkCreate = z.object({ "api_key": z.string().min(1), "ttl_seconds": z.number().int().nullable().default(null) });
export type ClaimLinkCreate = z.infer<typeof claimLinkCreate>;

export const claimLinkResult = z.object({ "claim_path": z.string(), "expires_at": z.string(), "token": z.string() });
export type ClaimLinkResult = z.infer<typeof claimLinkResult>;

export const compatStatus = z.object({ "reason": z.string().nullable(), "status": z.enum(["compatible","incompatible","unknown"]) });
export type CompatStatus = z.infer<typeof compatStatus>;

export const completedOrigin = z.object({ "actor": z.string().nullable().default(null), "consumer": z.string().nullable().default(null), "door": z.string().min(1), "inbound_id": z.string().nullable().default(null), "meta": z.record(z.string(), z.unknown()).nullable().default(null), "op_id": z.string().nullable().default(null), "run_id": z.string().nullable().default(null), "turn_id": z.string().nullable().default(null) }).strict();
export type CompletedOrigin = z.infer<typeof completedOrigin>;

export const completionOwedError = z.object({ "completion_owed": z.literal(true), "error": z.string() });
export type CompletionOwedError = z.infer<typeof completionOwedError>;

export const conditionCheckResult = z.object({ "ok": z.boolean(), "result": z.boolean().nullable() });
export type ConditionCheckResult = z.infer<typeof conditionCheckResult>;

export const conditionValidation = z.object({ "condition": templatedText.nullable().default(null), "sample_context": z.record(z.string(), z.unknown()).nullable().default(null) });
export type ConditionValidation = z.infer<typeof conditionValidation>;

export const configModeView = z.object({ "config_mode": z.string() });
export type ConfigModeView = z.infer<typeof configModeView>;

export const confirmAskRequest = z.object({ "ask": z.string() }).strict();
export type ConfirmAskRequest = z.infer<typeof confirmAskRequest>;

export const connectableSourceView = z.object({ "kind": z.literal("custom").default("custom"), "owner_display_name": z.string() });
export type ConnectableSourceView = z.infer<typeof connectableSourceView>;

export const connectableSubServiceView = z.object({ "description": z.string(), "display_name": z.string(), "id": z.string(), "scopes": z.array(z.string()), "title": z.string() });
export type ConnectableSubServiceView = z.infer<typeof connectableSubServiceView>;

export const connectorLines = z.object({ "about": z.string().nullable().default(null), "connect": z.string().nullable().default(null) }).strict();
export type ConnectorLines = z.infer<typeof connectorLines>;

export const connectorNoun = z.object({ "many": z.string().min(1), "one": z.string().min(1) }).strict();
export type ConnectorNoun = z.infer<typeof connectorNoun>;

export const wayFieldView = z.object({ "key": z.string(), "label": z.string(), "name": z.string(), "prefix": z.string(), "required": z.boolean(), "secret": z.boolean() });
export type WayFieldView = z.infer<typeof wayFieldView>;

export const connectorWayView = z.object({ "automatic_client": z.enum(["document","dynamic","none"]).nullable(), "fields": z.array(wayFieldView), "id": z.string(), "issuer": z.string().nullable(), "kind": z.enum(["oauth","form","none","external"]), "label": z.string() });
export type ConnectorWayView = z.infer<typeof connectorWayView>;

export const connectableConnectorView = z.object({ "cardinality": z.enum(["one","many"]), "category": z.string(), "client_credentials": z.enum(["set","not set"]).nullable(), "connectable": z.literal(true).default(true), "description": z.string(), "display_name": z.string(), "icon_url": z.string().nullable(), "id": z.string(), "lines": connectorLines, "listing": z.enum(["connect","write"]), "name": z.string(), "noun": connectorNoun, "source": connectableSourceView, "sub_services": z.array(connectableSubServiceView), "ways": z.array(connectorWayView) });
export type ConnectableConnectorView = z.infer<typeof connectableConnectorView>;

export const connectionGrant = z.object({ "client_id": z.string().nullable().default(null), "issuer": z.string(), "resource": z.string().nullable().default(null) });
export type ConnectionGrant = z.infer<typeof connectionGrant>;

export const connectionFlowView = z.object({ "access_token_expires_at": z.string().datetime({ offset: true }).nullable().default(null), "account_identity": z.string().nullable().default(null), "ask": z.string().nullable().default(null), "ask_closed": z.string().nullable().default(null), "ask_confirm": z.string().nullable().default(null), "ask_held": z.string().nullable().default(null), "connection_id": z.string(), "connector_display_name": z.string(), "connector_id": z.string(), "created_at": z.string().datetime({ offset: true }), "credential_written_at": z.string().datetime({ offset: true }), "details": z.record(z.string(), z.string()).default({}), "enabled_sub_services": z.array(z.string()), "grant": connectionGrant.nullable().default(null), "granted_scopes": z.array(z.string()), "holds_slot": z.boolean().nullable(), "kind": z.enum(["oauth","form","none","external"]), "owner": z.string(), "owner_display_name": z.string(), "scopes_wanted": z.array(z.string()).default([]), "settings": z.record(z.string(), z.unknown()).default({}), "shared_with": z.literal("*").nullable().default(null), "state": z.enum(["connected","expired","revoked","error"]), "state_text": z.string().nullable().default(null), "unavailable": z.string().nullable(), "unreachable_sub_services": z.array(z.string()).default([]), "values": z.record(z.string(), z.string()).nullable().default(null), "vendor_revocation": z.enum(["revoked","skipped","failed"]).nullable().default(null), "visibility": z.enum(["private","shared"]), "way": z.string() });
export type ConnectionFlowView = z.infer<typeof connectionFlowView>;

export const connectionSettingsRequest = z.object({ "settings": z.record(z.string(), z.unknown()) }).strict();
export type ConnectionSettingsRequest = z.infer<typeof connectionSettingsRequest>;

export const connectionSettingsResponse = z.object({ "connection_id": z.string(), "settings": z.record(z.string(), z.unknown()) });
export type ConnectionSettingsResponse = z.infer<typeof connectionSettingsResponse>;

export const connectionShareView = z.object({ "name": z.string(), "replaced_connection_id": z.string().nullable(), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "visibility": z.enum(["private","shared"]) });
export type ConnectionShareView = z.infer<typeof connectionShareView>;

export const connectionView = z.object({ "access_token_expires_at": z.string().datetime({ offset: true }).nullable().default(null), "account_identity": z.string().nullable().default(null), "connection_id": z.string(), "connector_display_name": z.string(), "connector_id": z.string(), "created_at": z.string().datetime({ offset: true }), "credential_written_at": z.string().datetime({ offset: true }), "details": z.record(z.string(), z.string()).default({}), "enabled_sub_services": z.array(z.string()), "grant": connectionGrant.nullable().default(null), "granted_scopes": z.array(z.string()), "holds_slot": z.boolean().nullable(), "kind": z.enum(["oauth","form","none","external"]), "owner": z.string(), "owner_display_name": z.string(), "scopes_wanted": z.array(z.string()).default([]), "settings": z.record(z.string(), z.unknown()).default({}), "shared_with": z.literal("*").nullable().default(null), "state": z.enum(["connected","expired","revoked","error"]), "state_text": z.string().nullable().default(null), "unavailable": z.string().nullable(), "unreachable_sub_services": z.array(z.string()).default([]), "values": z.record(z.string(), z.string()).nullable().default(null), "vendor_revocation": z.enum(["revoked","skipped","failed"]).nullable().default(null), "visibility": z.enum(["private","shared"]), "way": z.string() });
export type ConnectionView = z.infer<typeof connectionView>;

export const connectionsListResponse = z.object({ "items": z.array(connectionView), "total": z.number().int(), "unhealthy": z.number().int() });
export type ConnectionsListResponse = z.infer<typeof connectionsListResponse>;

export const connectorCategory = z.object({ "display_name": z.string(), "id": z.string(), "sort_order": z.number().int() });
export type ConnectorCategory = z.infer<typeof connectorCategory>;

export const formCredentialField = z.object({ "label": z.string().min(1), "name": z.string(), "prefix": z.string().default(""), "required": z.boolean().default(true), "secret": z.boolean().default(true) }).strict();
export type FormCredentialField = z.infer<typeof formCredentialField>;

export const formCredential = z.object({ "fields": z.array(formCredentialField), "kind": z.literal("form").default("form") }).strict();
export type FormCredential = z.infer<typeof formCredential>;

export const givenClient = z.object({ "client_id": z.string().min(1), "client_secret": z.string().nullable().default(null), "token_endpoint_auth_method": z.enum(["client_secret_post","client_secret_basic","none"]).nullable().default(null) }).strict();
export type GivenClient = z.infer<typeof givenClient>;

export const givenOAuth = z.object({ "client": givenClient.nullable().default(null), "kind": z.literal("oauth").default("oauth") }).strict();
export type GivenOAuth = z.infer<typeof givenOAuth>;

export const noCredential = z.object({ "kind": z.literal("none").default("none") }).strict();
export type NoCredential = z.infer<typeof noCredential>;

export const connectorCreate = z.object({ "category": z.string().default("other"), "credential": z.discriminatedUnion("kind", [noCredential, givenOAuth, formCredential]), "definition": z.record(z.string(), z.unknown()), "description": z.string().default(""), "display_name": z.string(), "name": z.string(), "runs_as": z.string().nullable().default(null), "sandbox_profile": z.string().nullable().default(null), "session_ttl_seconds": z.number().int().nullable().default(null), "type": z.string(), "with": z.union([z.array(z.string().min(1)).min(1), z.literal("*"), z.null()]).default(null) }).strict();
export type ConnectorCreate = z.infer<typeof connectorCreate>;

export const connectorDeleteResult = z.object({ "revoked_connections": z.number().int() });
export type ConnectorDeleteResult = z.infer<typeof connectorDeleteResult>;

export const connectorToolView = z.object({ "name": z.string(), "offered": z.boolean(), "served_name": z.string(), "skipped": z.string().nullable(), "sub_service": z.string() });
export type ConnectorToolView = z.infer<typeof connectorToolView>;

export const customSourceView = z.object({ "enabled": z.boolean(), "kind": z.literal("custom").default("custom"), "mine": z.boolean(), "owner": z.string(), "owner_display_name": z.string(), "runs_as": z.string().nullable(), "sandbox_profile": z.string().nullable(), "session_ttl_seconds": z.number().int().nullable(), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "type": z.string(), "visibility": z.enum(["private","shared"]) });
export type CustomSourceView = z.infer<typeof customSourceView>;

export const detailsLabel = z.object({ "key": z.string(), "label": z.string() }).strict();
export type DetailsLabel = z.infer<typeof detailsLabel>;

export const marketplaceSourceView = z.object({ "item": z.string(), "kind": z.literal("marketplace").default("marketplace"), "plugin": z.string() });
export type MarketplaceSourceView = z.infer<typeof marketplaceSourceView>;

export const subServiceLaunchView = z.object({ "type": z.enum(["http","stdio","sandbox"]), "url": z.string().nullable() });
export type SubServiceLaunchView = z.infer<typeof subServiceLaunchView>;

export const subServiceView = z.object({ "description": z.string(), "display_name": z.string(), "id": z.string(), "launch": subServiceLaunchView, "scopes": z.array(z.string()), "title": z.string() });
export type SubServiceView = z.infer<typeof subServiceView>;

export const connectorDetailView = z.object({ "cardinality": z.enum(["one","many"]), "category": z.string(), "client_credentials": z.enum(["set","not set"]).nullable(), "connection_settings_schema": z.record(z.string(), z.unknown()).nullable(), "description": z.string(), "details_labels": z.array(detailsLabel), "display_name": z.string(), "exclude_tools": z.array(z.string()).nullable(), "icon_url": z.string().nullable(), "id": z.string(), "name": z.string(), "noun": connectorNoun, "others_connected": z.number().int().nullable(), "source": z.union([marketplaceSourceView, customSourceView]), "sub_services": z.array(subServiceView), "tools": z.array(connectorToolView), "ways": z.array(connectorWayView) });
export type ConnectorDetailView = z.infer<typeof connectorDetailView>;

export const connectorDiscoveryRequest = z.object({ "url": z.string() }).strict();
export type ConnectorDiscoveryRequest = z.infer<typeof connectorDiscoveryRequest>;

export const discoveredSignInView = z.object({ "automatic_client": z.enum(["document","dynamic","none"]), "issuer": z.string(), "resource": z.string(), "scopes": z.array(z.string()) });
export type DiscoveredSignInView = z.infer<typeof discoveredSignInView>;

export const connectorDiscoveryView = z.object({ "name_hint": z.string(), "sign_in": discoveredSignInView.nullable() });
export type ConnectorDiscoveryView = z.infer<typeof connectorDiscoveryView>;

export const connectorEdit = z.object({ "category": z.string().nullable().default(null), "credential": z.discriminatedUnion("kind", [noCredential, givenOAuth, formCredential]).nullable().default(null), "definition": z.record(z.string(), z.unknown()).nullable().default(null), "description": z.string().nullable().default(null), "display_name": z.string().nullable().default(null), "exclude_tools": z.array(z.string()).nullable().default(null), "name": z.string().nullable().default(null), "runs_as": z.string().nullable().default(null), "sandbox_profile": z.string().nullable().default(null), "session_ttl_seconds": z.number().int().nullable().default(null) }).strict();
export type ConnectorEdit = z.infer<typeof connectorEdit>;

export const connectorView = z.object({ "cardinality": z.enum(["one","many"]), "category": z.string(), "client_credentials": z.enum(["set","not set"]).nullable(), "connection_settings_schema": z.record(z.string(), z.unknown()).nullable(), "description": z.string(), "details_labels": z.array(detailsLabel), "display_name": z.string(), "exclude_tools": z.array(z.string()).nullable(), "icon_url": z.string().nullable(), "id": z.string(), "name": z.string(), "noun": connectorNoun, "others_connected": z.number().int().nullable(), "source": z.union([marketplaceSourceView, customSourceView]), "sub_services": z.array(subServiceView), "ways": z.array(connectorWayView) });
export type ConnectorView = z.infer<typeof connectorView>;

export const connectorEditResult = z.object({ "connector": connectorView, "revoked_connections": z.number().int() });
export type ConnectorEditResult = z.infer<typeof connectorEditResult>;

export const connectorReencryptResult = z.object({ "cas_retries": z.number().int(), "clients_failed": z.number().int(), "clients_reencrypted": z.number().int(), "clients_scanned": z.number().int(), "clients_skipped": z.number().int(), "failed": z.number().int(), "failed_client_row_ids": z.array(z.string()), "failed_connection_ids": z.array(z.string()), "failed_variable_names": z.array(z.string()), "reencrypted": z.number().int(), "scanned": z.number().int(), "skipped": z.number().int(), "variables_failed": z.number().int(), "variables_reencrypted": z.number().int(), "variables_scanned": z.number().int(), "variables_skipped": z.number().int() });
export type ConnectorReencryptResult = z.infer<typeof connectorReencryptResult>;

export const connectorRef = z.object({ "connector_id": z.string().min(1).max(64), "sub_service": z.string().min(1).max(64).nullable().default(null) }).strict();
export type ConnectorRef = z.infer<typeof connectorRef>;

export const credentialRule = z.object({ "field_name": z.string().nullable().default(null), "kinds": z.array(z.enum(["none","oauth","form"])).min(1), "prefix": z.boolean().default(false) }).strict();
export type CredentialRule = z.infer<typeof credentialRule>;

export const definitionField = z.object({ "ends_connections": z.boolean().default(false), "example": z.union([z.string(), z.array(z.string()), z.record(z.string(), z.string()), z.null()]).default(null), "field": z.string(), "help": z.string().default(""), "kind": z.enum(["url","text","lines","pairs","code","connectors","variables"]), "label": z.string(), "language": z.string().nullable().default(null), "required": z.boolean(), "starts": z.boolean().default(false) }).strict();
export type DefinitionField = z.infer<typeof definitionField>;

export const connectorTypeView = z.object({ "credential": credentialRule, "definition": z.array(definitionField), "description": z.string(), "id": z.string(), "label": z.string(), "launch": z.enum(["http","sandbox"]), "lines": connectorLines.optional(), "listing": z.enum(["connect","write"]).default("connect"), "runs_as": z.enum(["none","optional"]).default("none"), "session": z.enum(["connection","owner"]).default("connection"), "unavailable_reason": z.string().nullable() }).strict();
export type ConnectorTypeView = z.infer<typeof connectorTypeView>;

export const connectorsView = z.object({ "categories": z.array(connectorCategory), "connectors": z.array(z.union([connectorView, connectableConnectorView])), "redirect_uris": z.array(z.string()), "types": z.array(connectorTypeView) });
export type ConnectorsView = z.infer<typeof connectorsView>;

export const contextEditingOwn = z.object({ "clear_at_least": z.number().int().nullable().default(null), "clear_tool_inputs": z.boolean().nullable().default(null), "exclude_tools": z.array(z.string()).nullable().default(null), "keep_tool_results": z.number().int().nullable().default(null), "trigger_tokens": z.number().int().nullable().default(null) }).strict();
export type ContextEditingOwn = z.infer<typeof contextEditingOwn>;

export const summarizationOwn = z.object({ "keep_messages": z.number().int().gt(0).nullable().default(null), "model": z.string().nullable().default(null), "summary_prompt": templatedText.nullable().default(null), "trigger_tokens": z.number().int().gt(0).nullable().default(null), "trim_tokens_to_summarize": z.number().int().nullable().default(null) }).strict();
export type SummarizationOwn = z.infer<typeof summarizationOwn>;

export const trimmingOwn = z.object({ "allow_partial": z.boolean().nullable().default(null), "end_on": z.union([z.string(), z.array(z.string()), z.null()]).default(null), "include_system": z.boolean().nullable().default(null), "max_tokens": z.number().int().nullable().default(null), "start_on": z.union([z.string(), z.array(z.string()), z.null()]).default(null), "strategy": z.enum(["first","last"]).nullable().default(null) }).strict();
export type TrimmingOwn = z.infer<typeof trimmingOwn>;

export const contextOverflowOwn = z.object({ "context_editing": contextEditingOwn.nullable().default(null), "methods": z.array(z.enum(["trimming","summarization","context_editing"])).nullable().default(null), "summarization": summarizationOwn.nullable().default(null), "trimming": trimmingOwn.nullable().default(null) }).strict();
export type ContextOverflowOwn = z.infer<typeof contextOverflowOwn>;

export const contributions = z.object({ "nav_entries": z.array(z.string()).default([]), "pages": z.array(z.string()).default([]), "route_panels": z.array(z.string()).default([]), "settings_tabs": z.array(z.string()).default([]), "tool_panels": z.record(z.string(), z.string()).default({}) }).strict();
export type Contributions = z.infer<typeof contributions>;

export const conversationAnswer = z.object({ "answer": z.string().nullable().default(null), "message_id": z.string().min(1), "parts": z.array(answerPart).nullable().default(null), "status": z.enum(["answered","error","silent","merged","superseded"]), "successor_id": z.string().nullable().default(null), "thread_id": z.string().min(1) });
export type ConversationAnswer = z.infer<typeof conversationAnswer>;

export const conversationConfigDeleteResult = z.object({ "removed": z.boolean(), "target_kind": z.enum(["agent","tool","session"]), "target_name": z.string() });
export type ConversationConfigDeleteResult = z.infer<typeof conversationConfigDeleteResult>;

export const conversationConfigListEnvelope = z.object({ "items": z.array(targetConversationConfig), "total": z.number().int(), "unreadable": z.number().int().default(0) });
export type ConversationConfigListEnvelope = z.infer<typeof conversationConfigListEnvelope>;

export const conversationConfigSetResult = z.object({ "config": targetConversationConfig, "created": z.boolean(), "target_kind": z.enum(["agent","tool","session"]), "target_name": z.string() });
export type ConversationConfigSetResult = z.infer<typeof conversationConfigSetResult>;

export const conversationEvent = z.object({ "event_id": z.string(), "kind": z.string(), "payload": z.record(z.string(), z.unknown()).default({}) }).strict();
export type ConversationEvent = z.infer<typeof conversationEvent>;

export const conversationEventSubmission = z.object({ "address": z.string().nullable().default(null), "event": conversationEvent, "thread_id": z.string().nullable().default(null), "wait_seconds": z.number().int().gte(0).default(0) }).strict();
export type ConversationEventSubmission = z.infer<typeof conversationEventSubmission>;

export const conversationMessage = z.object({ "attachments": z.array(mediaItem).nullable().default(null), "external_user_id": z.string().min(1), "form": z.record(z.string(), z.unknown()).nullable().default(null), "form_tag": z.string().nullable().default(null), "locale": z.string().nullable().default(null), "location": locationElement.nullable().default(null), "params": z.record(z.string(), z.string()).nullable().default(null), "reply_to_message_id": z.string().nullable().default(null), "text": z.string().min(1), "wait_seconds": z.number().int().gte(0).nullable().default(null) });
export type ConversationMessage = z.infer<typeof conversationMessage>;

export const deliveryStatus = z.enum(["accepted","pending_delivery","provisional","delivered","failed","shed","silent","merged","superseded","sending","outcome_unknown"]);
export type DeliveryStatus = z.infer<typeof deliveryStatus>;

export const memoryAppended = z.object({ "lines": z.record(z.string(), z.array(z.enum(["user","assistant"]))), "target_kind": z.enum(["agent","tool","session"]), "target_name": z.string() });
export type MemoryAppended = z.infer<typeof memoryAppended>;

export const sentMessage = z.object({ "chars": z.number().int().gte(0), "part": z.number().int().gte(0), "provider_message_ids": z.array(z.string()) });
export type SentMessage = z.infer<typeof sentMessage>;

export const conversationRecordView = z.object({ "answer": z.string().nullable().default(null), "answer_parts": z.array(answerPart).nullable().default(null), "answer_status": z.enum(["answered","error","silent","merged","superseded"]).nullable().default(null), "ask": askSendView.nullable().default(null), "ask_reply": askReplyView.nullable().default(null), "attempts": z.number().int().nullable().default(null), "callback_url": z.string().nullable().default(null), "caller_principal": z.string().nullable().default(null), "client_address": z.string().min(1).max(256), "created_at": z.number(), "delivery_status": deliveryStatus.default("pending_delivery"), "door": z.string().nullable().default(null), "engine_originated": z.boolean().default(false), "error": z.string().nullable().default(null), "inbound_attachments": z.array(mediaItem).nullable().default(null), "inbound_event": z.record(z.string(), z.unknown()).nullable().default(null), "inbound_form": z.record(z.string(), z.unknown()).nullable().default(null), "inbound_form_tag": z.string().nullable().default(null), "inbound_kind": z.enum(["message","event"]).default("message"), "inbound_locale": z.string().nullable().default(null), "inbound_location": locationElement.nullable().default(null), "inbound_message_id": z.string().nullable().default(null), "inbound_mode": z.enum(["agent","manual"]).nullable().default(null), "inbound_params": z.record(z.string(), z.string()).nullable().default(null), "inbound_reply_to": replyTo.nullable().default(null), "inbound_text": z.string(), "memory_appended": memoryAppended.nullable().default(null), "message_id": z.string().min(1), "multichannel": z.boolean().default(false), "operator_send": z.boolean().default(false), "origin": z.enum(["client","operator","send"]), "our_identity": z.string().nullable().default(null), "pairing": z.boolean().default(false), "provider_message_id": z.string().min(1).nullable().default(null), "receipts": z.record(z.string(), z.enum(["delivered","failed"])).default({}), "reply_pending": z.boolean().default(false), "route_missing": z.boolean().default(false), "route_name": z.string().min(1), "sends": z.array(sentMessage).default([]), "sent_by": z.enum(["notify","ask","notice","channel"]).nullable().default(null), "submitted_by": z.string().nullable().default(null), "successor_id": z.string().nullable().default(null), "target_action": z.enum(["started","resumed","taken","none"]).nullable().default(null), "target_kind": z.enum(["agent","tool","session"]).nullable().default(null), "target_name": z.string().nullable().default(null), "thread_id": z.string().min(1), "turn_message_id": z.string().nullable().default(null), "unseen_pending": z.array(z.string()).nullable().default(null), "updated_at": z.number() });
export type ConversationRecordView = z.infer<typeof conversationRecordView>;

export const replyTextDeclaration = z.object({ "code": z.string(), "default": z.union([z.string().regex(new RegExp("\\S")).min(1).max(2000), pluralForms]), "description": z.string().regex(new RegExp("\\S")), "plural_token": z.string().nullable().default(null), "required_tokens": z.array(z.string()).default([]), "tokens": z.array(z.string()).default([]) }).strict();
export type ReplyTextDeclaration = z.infer<typeof replyTextDeclaration>;

export const conversationReplyCodes = z.object({ "channel": z.array(replyTextDeclaration), "platform": z.array(replyTextDeclaration) });
export type ConversationReplyCodes = z.infer<typeof conversationReplyCodes>;

export const conversationRouteCreateBody = z.xor([apiConversationRouteCreate, channelConversationRouteCreate]);
export type ConversationRouteCreateBody = z.infer<typeof conversationRouteCreateBody>;

export const conversationRouteCreateResult = z.object({ "callback_secret": z.string().nullable(), "created": z.boolean(), "route": z.xor([apiConversationRouteView, channelConversationRouteView]), "route_name": z.string() });
export type ConversationRouteCreateResult = z.infer<typeof conversationRouteCreateResult>;

export const conversationRouteListEnvelope = z.object({ "items": z.array(z.xor([apiConversationRouteView, channelConversationRouteView])), "total": z.number().int(), "unreadable": z.number().int().default(0) });
export type ConversationRouteListEnvelope = z.infer<typeof conversationRouteListEnvelope>;

export const conversationRouteViewBody = z.xor([apiConversationRouteView, channelConversationRouteView]);
export type ConversationRouteViewBody = z.infer<typeof conversationRouteViewBody>;

export const conversationTurnAck = z.object({ "answer": conversationAnswer.nullable().default(null), "message_id": z.string(), "thread_id": z.string() });
export type ConversationTurnAck = z.infer<typeof conversationTurnAck>;

export const conversionPlaceLine = z.object({ "from_format": z.string().regex(new RegExp("^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}$")), "loaded": z.boolean(), "to_format": z.string().regex(new RegExp("^[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}/[A-Za-z0-9][A-Za-z0-9!#$&^_.+-]{0,126}$")), "tool": z.string().nullable() }).strict();
export type ConversionPlaceLine = z.infer<typeof conversionPlaceLine>;

export const conversionPlaceListView = z.object({ "items": z.array(conversionPlace) });
export type ConversionPlaceListView = z.infer<typeof conversionPlaceListView>;

export const countedLimitFigure = z.object({ "limit": z.number().int(), "used": z.number().int() }).strict();
export type CountedLimitFigure = z.infer<typeof countedLimitFigure>;

export const crontabCadence = z.object({ "day_of_month": z.string().default("*"), "day_of_week": z.string().default("*"), "hour": z.string().default("*"), "kind": z.literal("crontab").default("crontab"), "minute": z.string().default("*"), "month_of_year": z.string().default("*") }).strict();
export type CrontabCadence = z.infer<typeof crontabCadence>;

export const signInClientView = z.object({ "client_id": z.string(), "token_endpoint_auth_method": z.enum(["client_secret_post","client_secret_basic","none"]) });
export type SignInClientView = z.infer<typeof signInClientView>;

export const formCredentialView = z.object({ "client": signInClientView.nullable(), "fields": z.array(formCredentialField), "kind": z.literal("form").default("form") }).strict();
export type FormCredentialView = z.infer<typeof formCredentialView>;

export const noCredentialView = z.object({ "client": signInClientView.nullable(), "kind": z.literal("none").default("none") }).strict();
export type NoCredentialView = z.infer<typeof noCredentialView>;

export const oAuthCredentialView = z.object({ "client": signInClientView.nullable(), "client_document_accepted": z.boolean(), "issuer": z.string(), "kind": z.literal("oauth").default("oauth"), "registration_published": z.boolean(), "resource": z.string(), "scopes": z.array(z.string()) }).strict();
export type OAuthCredentialView = z.infer<typeof oAuthCredentialView>;

export const customConnectorDetailView = z.object({ "cardinality": z.enum(["one","many"]), "category": z.string(), "client_credentials": z.enum(["set","not set"]).nullable(), "connection_settings_schema": z.record(z.string(), z.unknown()).nullable(), "credential": z.union([noCredentialView, oAuthCredentialView, formCredentialView]), "definition": z.record(z.string(), z.unknown()), "description": z.string(), "details_labels": z.array(detailsLabel), "display_name": z.string(), "exclude_tools": z.array(z.string()).nullable(), "icon_url": z.string().nullable(), "id": z.string(), "lines": connectorLines, "name": z.string(), "noun": connectorNoun, "others_connected": z.number().int().nullable(), "source": z.union([marketplaceSourceView, customSourceView]), "sub_services": z.array(subServiceView), "tools": z.array(connectorToolView), "ways": z.array(connectorWayView) });
export type CustomConnectorDetailView = z.infer<typeof customConnectorDetailView>;

export const detachAck = z.object({ "detached": z.boolean(), "migrated": z.number().int().nullable().default(null), "state": z.string(), "template": z.string(), "version": z.number().int() });
export type DetachAck = z.infer<typeof detachAck>;

export const dirDeleted = z.object({ "deleted": z.boolean(), "dir": z.string() });
export type DirDeleted = z.infer<typeof dirDeleted>;

export const disconnectResponse = z.object({ "connection_id": z.string(), "vendor_revocation": z.enum(["revoked","skipped","failed"]), "vendor_status": z.number().int().nullable().default(null) });
export type DisconnectResponse = z.infer<typeof disconnectResponse>;

export const documentVersion = z.object({ "body": z.record(z.string(), z.unknown()), "created_at": z.string(), "is_current": z.boolean().default(false), "tags": z.array(z.string()).default([]), "version": z.number().int() });
export type DocumentVersion = z.infer<typeof documentVersion>;

export const documentVersionList = z.array(documentVersion);
export type DocumentVersionList = z.infer<typeof documentVersionList>;

export const doorDeclaration = z.object({ "identity": z.enum(["caller","record","continuation","platform","public"]), "may_start": z.array(z.enum(["model-call","tool-run","tool-submit"])).default([]), "name": z.string().regex(new RegExp("^\\S+$")).min(1), "owner": z.string().min(1), "studio_page": z.string().nullable().default(null), "thread": z.enum(["session","one-shot","none"]) }).strict();
export type DoorDeclaration = z.infer<typeof doorDeclaration>;

export const doorListing = z.object({ "doors": z.array(doorDeclaration) });
export type DoorListing = z.infer<typeof doorListing>;

export const endedConnector = z.object({ "connector_id": z.string(), "display_name": z.string(), "noun": connectorNoun, "revoked_connections": z.number().int() });
export type EndedConnector = z.infer<typeof endedConnector>;

export const envUpdate = z.object({ "env": z.record(z.string(), z.string()), "secret_keys": z.array(z.string()).nullable().default(null) }).strict();
export type EnvUpdate = z.infer<typeof envUpdate>;

export const envView = z.object({ "deployment_keys": z.array(z.string()), "env": z.record(z.string(), z.string()), "secret_keys": z.array(z.string()) });
export type EnvView = z.infer<typeof envView>;

export const eraseAck = z.object({ "erased": z.boolean() });
export type EraseAck = z.infer<typeof eraseAck>;

export const error = z.object({ "code": z.string().optional(), "error": z.string(), "field": z.string().optional(), "fields": z.array(z.object({ "loc": z.array(z.union([z.string(), z.number().int()])), "type": z.string() })).default([]) });
export type Error = z.infer<typeof error>;

export const extensionView = z.object({ "config_schema": z.record(z.string(), z.unknown()).nullable(), "kind": z.string(), "multiple": z.boolean(), "name": z.string() });
export type ExtensionView = z.infer<typeof extensionView>;

export const extensionListing = z.array(extensionView);
export type ExtensionListing = z.infer<typeof extensionListing>;

export const failedConversationsEnvelope = z.object({ "items": z.array(conversationRecordView), "total": z.number().int(), "unreadable": z.number().int().default(0) });
export type FailedConversationsEnvelope = z.infer<typeof failedConversationsEnvelope>;

export const failedMcp = z.object({ "category": z.string(), "http_status": z.number().int().nullable(), "message": z.string(), "status": z.string(), "title": z.string() });
export type FailedMcp = z.infer<typeof failedMcp>;

export const fileBody = z.string().base64();
export type FileBody = z.infer<typeof fileBody>;

export const filePut = z.object({ "bytes": z.number().int(), "path": z.string() });
export type FilePut = z.infer<typeof filePut>;

export const opOutcome = z.enum(["applied","failed","missing","departed","timed_out","resyncing","recycling","stale"]);
export type OpOutcome = z.infer<typeof opOutcome>;

export const workerResult = z.object({ "detail": z.string().nullable().default(null), "error": z.string().nullable().default(null), "name": z.string(), "outcome": opOutcome, "payload": z.unknown().nullable().default(null) });
export type WorkerResult = z.infer<typeof workerResult>;

export const fleetReloadResponse = z.object({ "awaiting_respawn": z.array(awaitingWorker).default([]), "error": z.string().nullable().default(null), "local_only": z.boolean().default(false), "ok": z.boolean().readonly(), "op": z.string(), "reachable": z.boolean().default(true), "recycle": recycleRoll.nullable().default(null), "results": z.array(workerResult).default([]), "roll_deferred": z.boolean().default(false), "roll_deferred_to": z.string().nullable().default(null) });
export type FleetReloadResponse = z.infer<typeof fleetReloadResponse>;

export const fleetResult = z.object({ "error": z.string().nullable().default(null), "local_only": z.boolean().default(false), "ok": z.boolean().readonly(), "op": z.string(), "reachable": z.boolean().default(true), "results": z.array(workerResult).default([]) });
export type FleetResult = z.infer<typeof fleetResult>;

export const foldSubjectRef = z.object({ "key": z.string(), "kind": z.string() });
export type FoldSubjectRef = z.infer<typeof foldSubjectRef>;

export const foldReport = z.object({ "already": z.boolean(), "flattened": z.number().int(), "from": foldSubjectRef, "into": foldSubjectRef, "merged_members": z.array(z.string()).nullable().default(null), "mode": z.enum(["switch","merge"]) });
export type FoldReport = z.infer<typeof foldReport>;

export const folderCreate = z.object({ "name": z.string(), "parent_id": z.string().nullable().default(null) });
export type FolderCreate = z.infer<typeof folderCreate>;

export const folderDeleted = z.object({ "deleted": z.boolean(), "folder_id": z.string() });
export type FolderDeleted = z.infer<typeof folderDeleted>;

export const folderMove = z.object({ "parent_id": z.string().nullable().default(null) });
export type FolderMove = z.infer<typeof folderMove>;

export const folderRecord = z.object({ "id": z.string(), "name": z.string(), "parent_id": z.string().nullable().default(null) });
export type FolderRecord = z.infer<typeof folderRecord>;

export const folderRename = z.object({ "name": z.string() });
export type FolderRename = z.infer<typeof folderRename>;

export const forkedFrom = z.object({ "session": z.string(), "turn": z.number().int().nullable() }).strict();
export type ForkedFrom = z.infer<typeof forkedFrom>;

export const formField = z.object({ "autocomplete": z.string().nullable().default(null), "label": z.string().min(1), "name": z.string().min(1), "secret": z.boolean().default(false) }).strict();
export type FormField = z.infer<typeof formField>;

export const formMethod = z.object({ "fields": z.array(formField).min(1), "id": z.string().min(1), "purpose": z.enum(["login","invite"]).default("login"), "shape": z.literal("form").default("form"), "submit_path": z.string(), "title": z.string().min(1) }).strict();
export type FormMethod = z.infer<typeof formMethod>;

export const referenceHolder = z.object({ "kind": z.string().min(1), "locator": z.record(z.string(), z.union([z.string(), z.number().int()])).default({}), "name": z.string().min(1), "owned_kind": z.string().min(1).nullable().default(null), "summary": z.string().min(1), "tag": z.string().min(1) }).strict();
export type ReferenceHolder = z.infer<typeof referenceHolder>;

export const holdersPreview = z.object({ "action": z.enum(["rename","delete","detach"]), "holders": z.array(referenceHolder) });
export type HoldersPreview = z.infer<typeof holdersPreview>;

export const hookListView = z.object({ "items": z.array(hookParams), "topic_verifiers": z.record(z.string(), jsonValue), "total": z.number().int(), "trigger_auth": z.record(z.string(), z.enum(["public","verifier","token","token+api_key","out-of-service"])) });
export type HookListView = z.infer<typeof hookListView>;

export const hookRegisterResult = z.object({ "name": z.string(), "registered": z.boolean() });
export type HookRegisterResult = z.infer<typeof hookRegisterResult>;

export const hookRunClaimIntentView = z.object({ "action": z.enum(["resume","take"]), "ids": z.array(z.string()) });
export type HookRunClaimIntentView = z.infer<typeof hookRunClaimIntentView>;

export const hookRunDiscarded = z.object({ "discarded": z.string() });
export type HookRunDiscarded = z.infer<typeof hookRunDiscarded>;

export const hookRunView = z.object({ "acted": z.enum(["","start","cancel","resume","take"]), "acted_ids": z.array(z.string()), "attempts": z.number().int(), "claim_intent": hookRunClaimIntentView.nullable(), "created_at": z.string().datetime({ offset: true }), "failed_at": z.string().datetime({ offset: true }).nullable(), "hook": z.string(), "id": z.string(), "last_error": z.string().nullable(), "last_error_kind": z.string().nullable(), "next_attempt_at": z.string().datetime({ offset: true }), "status": z.enum(["pending","running","failed"]), "topic": z.string() });
export type HookRunView = z.infer<typeof hookRunView>;

export const hookRunsPage = z.object({ "failed": z.number().int(), "items": z.array(hookRunView), "next_cursor": z.string().nullable(), "outstanding": z.number().int() });
export type HookRunsPage = z.infer<typeof hookRunsPage>;

export const inputAccepted = z.object({ "input_id": z.string(), "turn": z.number().int().nullable() });
export type InputAccepted = z.infer<typeof inputAccepted>;

export const previewItemRoute = z.object({ "full_path": z.string(), "methods": z.array(z.enum(["GET","POST","PUT","PATCH","DELETE"])), "path": z.string(), "public": z.boolean() });
export type PreviewItemRoute = z.infer<typeof previewItemRoute>;

export const previewItem = z.object({ "base": z.string(), "default_base": z.string(), "item": z.string(), "kind": z.string(), "routes": z.array(previewItemRoute) });
export type PreviewItem = z.infer<typeof previewItem>;

export const publicRouteRow = z.object({ "full_path": z.string(), "item": z.string(), "methods": z.array(z.enum(["GET","POST","PUT","PATCH","DELETE"])) });
export type PublicRouteRow = z.infer<typeof publicRouteRow>;

export const requiredEnvVar = z.object({ "name": z.string(), "secret": z.boolean() });
export type RequiredEnvVar = z.infer<typeof requiredEnvVar>;

export const routeCollision = z.object({ "conflict_owner": z.string(), "conflict_path": z.string(), "full_path": z.string(), "item": z.string(), "methods": z.array(z.enum(["GET","POST","PUT","PATCH","DELETE"])) });
export type RouteCollision = z.infer<typeof routeCollision>;

export const installPreview = z.object({ "collisions": z.array(routeCollision), "delivery": z.enum(["package","descriptor"]), "items": z.array(previewItem), "missing_env": z.array(z.string()), "new_public_routes": z.array(publicRouteRow), "public_routes": z.array(publicRouteRow), "ref": z.string(), "required_env": z.array(requiredEnvVar), "requires_public_acceptance": z.boolean(), "version": z.string() });
export type InstallPreview = z.infer<typeof installPreview>;

export const mountedRoute = z.object({ "full_path": z.string(), "item": z.string(), "methods": z.array(z.enum(["GET","POST","PUT","PATCH","DELETE"])), "public": z.boolean() });
export type MountedRoute = z.infer<typeof mountedRoute>;

export const installResult = z.object({ "advisories": z.array(jsonValue), "notes": z.array(z.string()), "package": z.string().nullable(), "pip_output": z.string().nullable(), "ref": z.string(), "reload": applyResponse, "routes": z.array(mountedRoute), "version": z.string() });
export type InstallResult = z.infer<typeof installResult>;

export const itemRef = z.object({ "kind": z.string(), "name": z.string() });
export type ItemRef = z.infer<typeof itemRef>;

export const installedRow = z.object({ "compat": compatStatus, "delivery": z.enum(["package","descriptor"]), "incompatible_newer": z.string().nullable(), "installed_at": z.string(), "items": z.array(itemRef), "latest": z.string().nullable(), "missing_upstream": z.boolean(), "ref": z.string(), "route_mounts": z.record(z.string(), z.string()), "source": z.string(), "update_available": z.boolean(), "version": z.string() });
export type InstalledRow = z.infer<typeof installedRow>;

export const installedInventory = z.object({ "installed": z.array(installedRow) });
export type InstalledInventory = z.infer<typeof installedInventory>;

export const skillEntry = z.object({ "description": z.string(), "name": z.string(), "version": z.string() }).strict();
export type SkillEntry = z.infer<typeof skillEntry>;

export const installedSkillListing = z.array(skillEntry);
export type InstalledSkillListing = z.infer<typeof installedSkillListing>;

export const interactionActionResult = z.object({ "interaction_id": z.string(), "status": z.string() });
export type InteractionActionResult = z.infer<typeof interactionActionResult>;

export const interactionAnswer = z.object({ "answer": z.unknown().default(null), "answer_text": z.string().nullable().default(null) });
export type InteractionAnswer = z.infer<typeof interactionAnswer>;

export const interactionCallbackAck = z.object({ "interaction_id": z.string().nullable().default(null), "status": z.enum(["answered","already_answered"]) });
export type InteractionCallbackAck = z.infer<typeof interactionCallbackAck>;

export const interactionFrame = z.object({ "answer_format": answerFormat, "audience": z.string().nullable().default(null), "channel": z.string().nullable().default(null), "created_at": z.string(), "format_payload": jsonValue, "group_id": z.string(), "interaction_id": z.string(), "media": z.array(mediaItem).nullable().default(null), "origin": z.string().nullable().default(null), "payload": z.record(z.string(), jsonValue).nullable().default(null), "question": z.string(), "recipient": z.string().nullable().default(null), "sensitive": z.boolean(), "server_verified": z.boolean().nullable().default(null), "time_zone": z.string().nullable().default(null), "timeout_at": z.string() });
export type InteractionFrame = z.infer<typeof interactionFrame>;

export const interactionReact = z.object({ "event": z.record(z.string(), z.unknown()), "values": z.record(z.string(), z.unknown()) });
export type InteractionReact = z.infer<typeof interactionReact>;

export const interactionReactionAck = z.object({ "update": z.record(z.string(), z.unknown()) });
export type InteractionReactionAck = z.infer<typeof interactionReactionAck>;

export const interactionReactionResult = z.object({ "interaction_id": z.string(), "update": z.record(z.string(), z.unknown()) });
export type InteractionReactionResult = z.infer<typeof interactionReactionResult>;

export const unreadableInteraction = z.object({ "error": z.string(), "group_id": z.string(), "interaction_id": z.string() });
export type UnreadableInteraction = z.infer<typeof unreadableInteraction>;

export const interactionWindow = z.object({ "items": z.array(interactionFrame), "next_cursor": z.string().nullable(), "page_size": z.number().int(), "total": z.number().int(), "truncated": z.boolean(), "unreadable": z.array(unreadableInteraction).default([]) });
export type InteractionWindow = z.infer<typeof interactionWindow>;

export const intervalCadence = z.object({ "every": z.number().gt(0), "kind": z.literal("interval").default("interval"), "relative": z.boolean().default(false) }).strict();
export type IntervalCadence = z.infer<typeof intervalCadence>;

export const inviteCredential = z.object({ "email": z.string().min(1), "kind": z.literal("invite").default("invite") }).strict();
export type InviteCredential = z.infer<typeof inviteCredential>;

export const inviteRow = z.object({ "action_keys": z.array(z.string()).default([]), "created_at": z.string().datetime({ offset: true }), "email": z.string().min(1), "expires_at": z.string().datetime({ offset: true }), "handle": z.string().min(1), "id": z.string().min(1), "provider_name": z.string().min(1), "role": z.string().min(1).nullable() }).strict();
export type InviteRow = z.infer<typeof inviteRow>;

export const invokeMemberActionRequest = z.object({ "action_key": z.string().min(1), "input": z.record(z.string(), z.unknown()).default({}), "target_handle": z.string().nullable().default(null) });
export type InvokeMemberActionRequest = z.infer<typeof invokeMemberActionRequest>;

export const invokeMemberActionResult = z.object({ "result": z.record(z.string(), z.unknown()) }).strict();
export type InvokeMemberActionResult = z.infer<typeof invokeMemberActionResult>;

export const jqLibraryFileView = z.object({ "enabled": z.boolean(), "key": z.string(), "owner": z.string(), "owner_display_name": z.string(), "source": z.string().nullable(), "text": z.string(), "transferred_at": z.string().datetime({ offset: true }).nullable(), "transferred_by": z.string().nullable() });
export type JqLibraryFileView = z.infer<typeof jqLibraryFileView>;

export const jqLibraryFileList = z.array(jqLibraryFileView);
export type JqLibraryFileList = z.infer<typeof jqLibraryFileList>;

export const jqLibraryFilesPut = z.object({ "files": z.record(z.string(), z.string()) });
export type JqLibraryFilesPut = z.infer<typeof jqLibraryFilesPut>;

export const jqLibraryFilesResult = z.object({ "deleted": z.array(z.string()), "fanout": fanoutSummary.nullable(), "kept": z.number().int(), "written": z.array(z.string()) });
export type JqLibraryFilesResult = z.infer<typeof jqLibraryFilesResult>;

export const keyScopesModify = z.object({ "add": z.array(z.string()).default([]), "remove": z.array(z.string()).default([]) });
export type KeyScopesModify = z.infer<typeof keyScopesModify>;

export const kindNoun = z.object({ "many": z.string().min(1), "one": z.string().min(1) });
export type KindNoun = z.infer<typeof kindNoun>;

export const kindStatus = z.object({ "detail": z.string(), "kind": z.string(), "plugin": z.string().nullable(), "state": z.enum(["active","default","off"]) });
export type KindStatus = z.infer<typeof kindStatus>;

export const lastOp = z.object({ "at": z.string(), "op": z.string(), "outcome": z.string() });
export type LastOp = z.infer<typeof lastOp>;

export const leavingError = z.object({ "error": z.string(), "leaving": z.string() });
export type LeavingError = z.infer<typeof leavingError>;

export const limitValues = z.object({ "environment_reach": z.enum(["base","custom"]), "max_agents": z.number().int(), "max_apps": z.number().int(), "max_lifetime_seconds": z.number().int(), "max_open_sessions": z.number().int(), "max_publication_version_bytes": z.number().int(), "max_publications": z.number().int(), "network_reach": z.enum(["open","tools-only"]), "publish_not_live": z.boolean(), "share_with_everyone": z.boolean() }).strict();
export type LimitValues = z.infer<typeof limitValues>;

export const listedPrincipal = z.object({ "created_at": z.string().datetime({ offset: true }), "created_by": z.string().nullable().default(null), "disabled": z.boolean().default(false), "display_name": z.string(), "kind": z.enum(["human","service","deployment"]), "role": z.string().min(1).nullable(), "user_id": z.string() }).strict();
export type ListedPrincipal = z.infer<typeof listedPrincipal>;

export const liveVersionView = z.object({ "body": publicationVersionBody, "version": z.number().int() });
export type LiveVersionView = z.infer<typeof liveVersionView>;

export const setupLogin = z.object({ "kinds": z.array(z.enum(["password","invite"])) });
export type SetupLogin = z.infer<typeof setupLogin>;

export const loginMethodsListing = z.object({ "claim_fragment_key": z.string(), "methods": z.array(z.discriminatedUnion("shape", [formMethod, buttonMethod])), "needs_setup": z.boolean(), "setup_login": setupLogin.nullable().default(null) });
export type LoginMethodsListing = z.infer<typeof loginMethodsListing>;

export const logoutResult = z.object({ "end_session_url": z.string().nullable().default(null), "revoked": z.boolean() });
export type LogoutResult = z.infer<typeof logoutResult>;

export const mCPConfig = z.object({ "args": z.array(z.string()).default([]), "command": z.string().nullable().default(null), "env": z.record(z.string(), z.string()).default({}), "headers": z.record(z.string(), z.string()).default({}), "type": z.enum(["http","uds","stdio"]).nullable().default(null), "uds": z.string().nullable().default(null), "url": z.string().nullable().default(null) }).strict();
export type MCPConfig = z.infer<typeof mCPConfig>;

export const manifestExtensionMap = z.object({ "extensions": z.record(z.string(), z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())])))), "title": z.string() });
export type ManifestExtensionMap = z.infer<typeof manifestExtensionMap>;

export const manifestExtensionSettings = z.object({ "api_tools": z.record(z.string(), z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())])))), "backend_module": z.string().nullable(), "extensions_modules": z.array(z.string()), "mcp": z.array(manifestExtensionMap), "tools": z.array(manifestExtensionMap) });
export type ManifestExtensionSettings = z.infer<typeof manifestExtensionSettings>;

export const manifestReplace = z.object({ "manifest_text": z.string() });
export type ManifestReplace = z.infer<typeof manifestReplace>;

export const marketplaceInstall = z.object({ "accept_public_routes": z.boolean().default(false), "env": z.record(z.string(), z.string()).nullable().default(null), "ref": z.string(), "route_mounts": z.record(z.string(), z.string()).nullable().default(null), "secret_keys": z.array(z.string()).nullable().default(null), "version": z.string().nullable().default(null) });
export type MarketplaceInstall = z.infer<typeof marketplaceInstall>;

export const marketplaceInstallPreview = z.object({ "ref": z.string(), "route_mounts": z.record(z.string(), z.string()).nullable().default(null), "version": z.string().nullable().default(null) });
export type MarketplaceInstallPreview = z.infer<typeof marketplaceInstallPreview>;

export const marketplaceUninstall = z.object({ "ref": z.string() });
export type MarketplaceUninstall = z.infer<typeof marketplaceUninstall>;

export const marketplaceUpdate = z.object({ "accept_public_routes": z.boolean().default(false), "env": z.record(z.string(), z.string()).nullable().default(null), "ref": z.string(), "route_mounts": z.record(z.string(), z.string()).nullable().default(null), "secret_keys": z.array(z.string()).nullable().default(null), "version": z.string().nullable().default(null) });
export type MarketplaceUpdate = z.infer<typeof marketplaceUpdate>;

export const mcpAdvertisedTool = z.object({ "bound": z.boolean(), "description": z.string().nullable(), "name": z.string(), "selected": z.boolean(), "title": z.string().nullable(), "unbound_reason": z.enum(["unusable_schema","name_too_long","pending_bind"]).nullable() });
export type McpAdvertisedTool = z.infer<typeof mcpAdvertisedTool>;

export const mcpAdvertisedTools = z.object({ "call_timeout_seconds": z.number().gt(0).nullable().default(null), "display_name": z.string().nullable(), "exclude": z.array(z.string()), "include": z.array(z.string()), "owner_display_name": z.string().nullable(), "probe_timeout_seconds": z.number().gt(0).nullable().default(null), "schema_max_depth": z.number().int().gt(0).nullable().default(null), "title": z.string(), "tools": z.array(mcpAdvertisedTool), "unadvertised": z.array(z.string()) });
export type McpAdvertisedTools = z.infer<typeof mcpAdvertisedTools>;

export const taiMCPConfig = z.object({ "call_timeout_seconds": z.number().gt(0).nullable().default(null), "config": mCPConfig, "exclude": z.array(z.string()).default([]), "extensions": z.record(z.string(), z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())])))).default({}), "include": z.array(z.string()).default([]), "managed": connectorRef.nullable().default(null), "probe_timeout_seconds": z.number().gt(0).nullable().default(null), "schema_max_depth": z.number().int().gt(0).nullable().default(null), "title": z.string() }).strict();
export type TaiMCPConfig = z.infer<typeof taiMCPConfig>;

export const mcpConfigUpdate = z.object({ "mcp": z.array(taiMCPConfig) });
export type McpConfigUpdate = z.infer<typeof mcpConfigUpdate>;

export const mcpCustomConnector = z.object({ "display_name": z.string(), "owner_display_name": z.string() });
export type McpCustomConnector = z.infer<typeof mcpCustomConnector>;

export const mcpEntriesAdd = z.object({ "entries": z.array(taiMCPConfig), "replace": z.boolean().default(false) });
export type McpEntriesAdd = z.infer<typeof mcpEntriesAdd>;

export const mcpEnvRef = z.object({ "has_default": z.boolean(), "pointer": z.string(), "set": z.boolean(), "var": z.string() });
export type McpEnvRef = z.infer<typeof mcpEnvRef>;

export const mcpEnvRefList = z.array(mcpEnvRef);
export type McpEnvRefList = z.infer<typeof mcpEnvRefList>;

export const mcpHealth = z.object({ "consecutive_failures": z.number().int(), "failing_since": z.string().nullable(), "last_error": z.record(z.string(), z.string()).nullable(), "last_success": z.string().nullable() });
export type McpHealth = z.infer<typeof mcpHealth>;

export const mcpServerSettingsUpdate = z.object({ "call_timeout_seconds": z.number().gt(0).nullable().default(null), "probe_timeout_seconds": z.number().gt(0).nullable().default(null), "schema_max_depth": z.number().int().gt(0).nullable().default(null) }).strict();
export type McpServerSettingsUpdate = z.infer<typeof mcpServerSettingsUpdate>;

export const mcpSkippedTool = z.object({ "name": z.string(), "reason": z.string() });
export type McpSkippedTool = z.infer<typeof mcpSkippedTool>;

export const mcpStatusSnapshot = z.object({ "bound": z.record(z.string(), z.array(z.string())), "custom_connectors": z.record(z.string(), mcpCustomConnector), "failed": z.array(failedMcp), "health": z.record(z.string(), mcpHealth), "skipped": z.record(z.string(), z.array(mcpSkippedTool)) });
export type McpStatusSnapshot = z.infer<typeof mcpStatusSnapshot>;

export const mcpTargets = z.object({ "targets": z.array(z.string()).nullable().default(null) });
export type McpTargets = z.infer<typeof mcpTargets>;

export const mcpToolFilterUpdate = z.object({ "exclude": z.array(z.string()).default([]), "include": z.array(z.string()).default([]) });
export type McpToolFilterUpdate = z.infer<typeof mcpToolFilterUpdate>;

export const mediaAccepted = z.object({ "kind": z.string(), "media_id": z.string(), "mime": z.string() });
export type MediaAccepted = z.infer<typeof mediaAccepted>;

export const mediaConversionDefault = z.object({ "tool": z.string() }).strict();
export type MediaConversionDefault = z.infer<typeof mediaConversionDefault>;

export const mediaConversionListView = z.object({ "items": z.array(mediaConversion) });
export type MediaConversionListView = z.infer<typeof mediaConversionListView>;

export const mediaConversionRemoved = z.object({ "from_format": z.string(), "to_format": z.string(), "tool": z.string() });
export type MediaConversionRemoved = z.infer<typeof mediaConversionRemoved>;

export const mediaFormatListView = z.object({ "items": z.array(mediaFormat) });
export type MediaFormatListView = z.infer<typeof mediaFormatListView>;

export const mediaUpload = z.object({ "file": z.string().base64() });
export type MediaUpload = z.infer<typeof mediaUpload>;

export const memberActionDescriptor = z.object({ "destructive": z.boolean(), "ends_account": z.string().min(1).nullable(), "input_schema": z.record(z.string(), z.unknown()), "key": z.string().min(1), "label": z.string(), "provider_name": z.string().min(1), "result_schema": z.record(z.string(), z.unknown()), "scope": z.enum(["page","member_row","invite_row"]) }).strict();
export type MemberActionDescriptor = z.infer<typeof memberActionDescriptor>;

export const memberActionCatalog = z.object({ "actions": z.array(memberActionDescriptor) }).strict();
export type MemberActionCatalog = z.infer<typeof memberActionCatalog>;

export const memberPrincipalState = z.object({ "disabled": z.boolean(), "display_name": z.string(), "role": z.string().min(1).nullable(), "user_id": z.string().min(1) }).strict();
export type MemberPrincipalState = z.infer<typeof memberPrincipalState>;

export const memberRow = z.object({ "action_keys": z.array(z.string()).default([]), "created_at": z.string().datetime({ offset: true }), "disabled": z.boolean(), "email": z.string().min(1).nullable(), "handle": z.string().min(1).nullable(), "id": z.string().min(1), "principals": z.array(memberPrincipalState), "provider_name": z.string().min(1).nullable(), "role": z.string().min(1).nullable() }).strict();
export type MemberRow = z.infer<typeof memberRow>;

export const memberDirectory = z.object({ "invites": z.array(inviteRow), "members": z.array(memberRow) }).strict();
export type MemberDirectory = z.infer<typeof memberDirectory>;

export const messageReactionAck = z.object({ "reacted": z.boolean() });
export type MessageReactionAck = z.infer<typeof messageReactionAck>;

export const messageReactionSend = z.object({ "emoji": z.string().regex(new RegExp("\\S")).min(1) });
export type MessageReactionSend = z.infer<typeof messageReactionSend>;

export const messageSearchEnvelope = z.object({ "examined": z.number().int(), "items": z.array(conversationRecordView), "next_cursor": z.string().nullable(), "page_size": z.number().int(), "total": z.number().int(), "truncated": z.boolean(), "unreadable": z.number().int().default(0) });
export type MessageSearchEnvelope = z.infer<typeof messageSearchEnvelope>;

export const metricsSummary = z.object({ "averageLatencyMs": z.number().int(), "avgCostPerRun": z.number(), "avgTokensPerRun": z.number().int(), "timeToFirstTokenMs": z.number().int().nullable().default(null), "totalCost": z.number(), "totalRuns": z.number().int(), "totalTokens": z.number().int() });
export type MetricsSummary = z.infer<typeof metricsSummary>;

export const metricsTimePoint = z.object({ "avgLatencyMs": z.number().int(), "bucket": z.string().nullable().default(null), "cost": z.number(), "runs": z.number().int(), "totalTokens": z.number().int() });
export type MetricsTimePoint = z.infer<typeof metricsTimePoint>;

export const modelUsageRow = z.object({ "avgLatencyMs": z.number().int(), "calls": z.number().int(), "cost": z.number(), "model": z.string(), "totalTokens": z.number().int() });
export type ModelUsageRow = z.infer<typeof modelUsageRow>;

export const metricsResult = z.object({ "byModel": z.array(modelUsageRow), "byModelAvailable": z.boolean().default(true), "granularity": z.enum(["hour","day","week"]), "summary": metricsSummary, "timeSeries": z.array(metricsTimePoint) });
export type MetricsResult = z.infer<typeof metricsResult>;

export const providerCapability = z.object({ "mintable": z.boolean(), "name": z.string() });
export type ProviderCapability = z.infer<typeof providerCapability>;

export const mintCapabilities = z.object({ "mintable": z.boolean(), "providers": z.array(providerCapability) });
export type MintCapabilities = z.infer<typeof mintCapabilities>;

export const modelCallUsage = z.object({ "cost_usd": z.number().nullable().default(null), "input_tokens": z.number().int(), "output_tokens": z.number().int() });
export type ModelCallUsage = z.infer<typeof modelCallUsage>;

export const parkedEntry = z.object({ "answer_format": z.string().nullable().default(null), "asked_by": z.array(z.string()).nullable().default(null), "audience": z.string().nullable().default(null), "channel": z.string().nullable().default(null), "created_at": z.string().nullable().default(null), "error": z.unknown().default(null), "expiry_at": z.string().nullable().default(null), "format_payload": z.record(z.string(), z.unknown()).nullable().default(null), "group_id": z.string().nullable().default(null), "id": z.string(), "media": z.array(z.record(z.string(), z.unknown())).nullable().default(null), "on_expiry": z.enum(["kill","resume"]).nullable().default(null), "payload": z.record(z.string(), z.unknown()).nullable().default(null), "question": z.string().nullable().default(null), "recipient": z.string().nullable().default(null), "result": z.unknown().default(null), "status": z.enum(["asking","running","finished","failed"]), "thread_id": z.string().nullable().default(null), "time_zone": z.string().nullable().default(null), "to": z.enum(["user","caller"]).nullable().default(null) }).strict();
export type ParkedEntry = z.infer<typeof parkedEntry>;

export const suspendedInteraction = z.object({ "caller_interaction_ids": z.array(z.string()).default([]), "expiry_at": z.string().datetime({ offset: true }).nullable().default(null), "interaction_id": z.string(), "interaction_ids": z.array(z.string()).default([]), "resume_owner": z.string().nullable().default(null) });
export type SuspendedInteraction = z.infer<typeof suspendedInteraction>;

export const runAsksAnswer = z.object({ "asks": z.array(parkedEntry), "kind": z.literal("asks").default("asks"), "suspended": suspendedInteraction });
export type RunAsksAnswer = z.infer<typeof runAsksAnswer>;

export const resumeBuffered = z.object({ "expiry_at": z.string().datetime({ offset: true }).nullable().default(null), "remaining_ids": z.array(z.string()).default([]), "resume_owner": z.string().nullable().default(null) });
export type ResumeBuffered = z.infer<typeof resumeBuffered>;

export const runParkedAnswer = z.object({ "kind": z.literal("parked").default("parked"), "suspended": z.union([suspendedInteraction, resumeBuffered]) });
export type RunParkedAnswer = z.infer<typeof runParkedAnswer>;

export const modelCallAnswer = z.object({ "answer": z.unknown().default(null), "pause": z.union([runAsksAnswer, runParkedAnswer, z.null()]).default(null), "run_id": z.string().nullable().default(null), "usage": modelCallUsage });
export type ModelCallAnswer = z.infer<typeof modelCallAnswer>;

export const unseenLine = z.object({ "attachments": z.array(attachment).default([]), "content": z.string().default(""), "role": z.string() }).strict();
export type UnseenLine = z.infer<typeof unseenLine>;

export const modelCallInputBody = z.object({ "attachments": z.array(attachment).default([]), "text": z.union([z.string(), templatedText, z.null()]).default(null), "unseen": z.array(unseenLine).default([]) }).strict();
export type ModelCallInputBody = z.infer<typeof modelCallInputBody>;

export const presetSpec = z.object({ "base_tool": z.string(), "description": z.string().default(""), "fixed_kwargs": z.record(z.string(), z.unknown()).default({}), "name": z.string().regex(new RegExp("^[A-Za-z0-9_-]{1,64}$")) }).strict();
export type PresetSpec = z.infer<typeof presetSpec>;

export const threadRetentionOwn = z.object({ "finished_minutes": z.number().int().gt(0).nullable().default(null), "waiting_minutes": z.number().int().gt(0).nullable().default(null) }).strict();
export type ThreadRetentionOwn = z.infer<typeof threadRetentionOwn>;

export const modelCallRequest = z.object({ "checkpoint": z.string().regex(new RegExp("\\S")).min(1).nullable().default(null), "checkpoint_provider": z.string().regex(new RegExp("\\S")).min(1).nullable().default(null), "context_overflow": contextOverflowOwn.nullable().default(null), "input": modelCallInputBody.nullable().default(null), "instructions": templatedText.nullable().default(null), "llm_kwargs": z.record(z.string(), z.unknown()).nullable().default(null), "llm_provider": z.string().nullable().default(null), "max_steps": z.number().int().gt(0).nullable().default(null), "presets": z.array(presetSpec).nullable().default(null), "response_format": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]).default(null), "retry": retryLevel.default("never_reached"), "stop_after_tools": z.array(z.string()).nullable().default(null), "structured_output_retries": z.number().int().gte(0).nullable().default(null), "subject": stateSubject.nullable().default(null), "system_content_kwargs": z.record(z.string(), z.unknown()).nullable().default(null), "thread": z.string().regex(new RegExp("\\S")).min(1).nullable().default(null), "thread_retention": threadRetentionOwn.nullable().default(null), "tools": z.union([z.array(z.string()), z.literal("all-readable"), z.null()]).default(null), "user_content_kwargs": z.record(z.string(), z.unknown()).nullable().default(null) }).strict();
export type ModelCallRequest = z.infer<typeof modelCallRequest>;

export const myLimits = z.object({ "environment_reach": z.enum(["base","custom"]), "max_agents": countedLimitFigure, "max_apps": countedLimitFigure, "max_lifetime_seconds": z.number().int(), "max_open_sessions": countedLimitFigure, "max_publication_version_bytes": z.number().int(), "max_publications": countedLimitFigure, "network_reach": z.enum(["open","tools-only"]), "publish_not_live": z.boolean(), "share_with_everyone": z.boolean() }).strict();
export type MyLimits = z.infer<typeof myLimits>;

export const myThingKindView = z.object({ "kind": z.string(), "noun": kindNoun, "share_route": z.string().nullable() });
export type MyThingKindView = z.infer<typeof myThingKindView>;

export const myThingView = z.object({ "enabled": z.boolean(), "kind": z.string(), "label": z.string(), "name": z.string(), "noun": kindNoun, "share_path": z.string().nullable(), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "unshare_path": z.string().nullable() });
export type MyThingView = z.infer<typeof myThingView>;

export const teamThingCursorView = z.object({ "kind": z.string(), "name": z.string() });
export type TeamThingCursorView = z.infer<typeof teamThingCursorView>;

export const myThingsPageView = z.object({ "items": z.array(myThingView), "kinds": z.array(myThingKindView), "next": teamThingCursorView.nullable() });
export type MyThingsPageView = z.infer<typeof myThingsPageView>;

export const notificationAboutRecord = z.object({ "kind": z.string(), "name": z.string() }).strict();
export type NotificationAboutRecord = z.infer<typeof notificationAboutRecord>;

export const notificationAboutRun = z.object({ "run": z.string() }).strict();
export type NotificationAboutRun = z.infer<typeof notificationAboutRun>;

export const notificationRecord = z.object({ "about": z.union([notificationAboutRecord, notificationAboutRun, z.null()]).default(null), "audience": z.string().nullable().default(null), "created_at": z.string(), "data": formData.nullable().default(null), "footer": z.string().nullable().default(null), "header": mediaItem.nullable().default(null), "id": z.string(), "key": z.string().nullable().default(null), "location": locationElement.nullable().default(null), "media": z.array(mediaItem).nullable().default(null), "message": z.string(), "options": z.array(z.discriminatedUnion("kind", [replyOption, linkOption])).nullable().default(null), "owner": z.string().nullable().default(null), "pages": z.array(formPage).nullable().default(null), "recipient": z.string().nullable().default(null), "schema": jsonValue.default(null), "sections": z.array(optionSection).nullable().default(null), "template": channelTemplate.nullable().default(null), "wording": wording.nullable().default(null) });
export type NotificationRecord = z.infer<typeof notificationRecord>;

export const notificationListing = z.object({ "notifications": z.array(notificationRecord) });
export type NotificationListing = z.infer<typeof notificationListing>;

export const notifyResult = z.string();
export type NotifyResult = z.infer<typeof notifyResult>;

export const notifyUser = z.object({ "audience": z.string().nullable().default(null), "channel": z.string().nullable().default(null), "data": formData.nullable().default(null), "footer": z.string().nullable().default(null), "form_tag": z.string().nullable().default(null), "header": mediaItem.nullable().default(null), "location": locationElement.nullable().default(null), "media": z.array(mediaItem).nullable().default(null), "message": z.string(), "options": z.array(z.discriminatedUnion("kind", [replyOption, linkOption])).nullable().default(null), "pages": z.array(formPage).nullable().default(null), "recipient": z.string().nullable().default(null), "schema": z.record(z.string(), z.unknown()).nullable().default(null), "sections": z.array(optionSection).nullable().default(null), "sender_identity": z.string().nullable().default(null), "template": channelTemplate.nullable().default(null), "time_zone": z.string().nullable().default(null), "wording": wording.nullable().default(null) }).strict();
export type NotifyUser = z.infer<typeof notifyUser>;

export const oAuthCancelled = z.object({ "kind": z.literal("cancelled"), "message": z.string() });
export type OAuthCancelled = z.infer<typeof oAuthCancelled>;

export const oAuthComplete = z.object({ "code": z.string().nullable().default(null), "error": z.string().nullable().default(null), "extras": z.record(z.string(), z.string()).nullable().default(null), "iss": z.string().nullable().default(null), "state": z.string().nullable().default(null) });
export type OAuthComplete = z.infer<typeof oAuthComplete>;

export const oAuthFailed = z.object({ "kind": z.literal("failed"), "reason": z.string() });
export type OAuthFailed = z.infer<typeof oAuthFailed>;

export const oAuthNotConfigured = z.object({ "kind": z.literal("not_configured") });
export type OAuthNotConfigured = z.infer<typeof oAuthNotConfigured>;

export const oAuthCompletionRefusal = z.discriminatedUnion("kind", [oAuthFailed, oAuthNotConfigured]);
export type OAuthCompletionRefusal = z.infer<typeof oAuthCompletionRefusal>;

export const oAuthSuccess = z.object({ "ask": z.string().nullable().default(null), "ask_closed": z.string().nullable().default(null), "ask_confirm": z.string().nullable().default(null), "ask_held": z.string().nullable().default(null), "connection_id": z.string(), "kind": z.literal("success"), "return_url": z.string() });
export type OAuthSuccess = z.infer<typeof oAuthSuccess>;

export const oAuthCompletionResult = z.discriminatedUnion("kind", [oAuthSuccess, oAuthCancelled]);
export type OAuthCompletionResult = z.infer<typeof oAuthCompletionResult>;

export const observabilityMetricsCapabilities = z.object({ "dimensions": z.array(z.string()), "measures": z.array(z.string()) });
export type ObservabilityMetricsCapabilities = z.infer<typeof observabilityMetricsCapabilities>;

export const observabilityCapabilities = z.object({ "metrics": observabilityMetricsCapabilities });
export type ObservabilityCapabilities = z.infer<typeof observabilityCapabilities>;

export const okResult = z.object({ "ok": z.boolean() });
export type OkResult = z.infer<typeof okResult>;

export const oneConnectorView = z.union([customConnectorDetailView, connectorDetailView, connectableConnectorView]);
export type OneConnectorView = z.infer<typeof oneConnectorView>;

export const opaqueJson = jsonValue;
export type OpaqueJson = z.infer<typeof opaqueJson>;

export const ownedNames = z.object({ "kind": z.string(), "names": z.array(z.string()), "noun": z.string() });
export type OwnedNames = z.infer<typeof ownedNames>;

export const pageKindView = z.object({ "label": z.string(), "name": z.string(), "target_help": z.string() });
export type PageKindView = z.infer<typeof pageKindView>;

export const passwordCredential = z.object({ "email": z.string().min(1), "kind": z.literal("password").default("password"), "password": z.string().min(1) }).strict();
export type PasswordCredential = z.infer<typeof passwordCredential>;

export const patchSubServicesRequest = z.object({ "enabled_sub_services": z.array(z.string()).min(1).max(64), "return_url": z.string().nullable().default(null) });
export type PatchSubServicesRequest = z.infer<typeof patchSubServicesRequest>;

export const patchSubServicesResponse = z.object({ "authorize_url": z.string().nullable().default(null), "connection_id": z.string(), "consent_required": z.boolean(), "enabled_sub_services": z.array(z.string()), "flow_id": z.string().nullable().default(null) });
export type PatchSubServicesResponse = z.infer<typeof patchSubServicesResponse>;

export const patternEntry = z.object({ "open_prefix": z.string().nullable(), "pattern": z.string(), "scope_id": z.string() });
export type PatternEntry = z.infer<typeof patternEntry>;

export const pendingInteraction = z.object({ "audience": z.string().nullable().default(null), "channel": z.string().nullable().default(null), "created_at": z.string(), "expiry_at": z.string().nullable().default(null), "group_id": z.string(), "interaction_id": z.string(), "mode": z.string(), "question": z.string(), "recipient": z.string().nullable().default(null), "thread_id": z.string().nullable().default(null) });
export type PendingInteraction = z.infer<typeof pendingInteraction>;

export const pendingInteractionListing = z.object({ "count": z.number().int(), "items": z.array(pendingInteraction), "unreadable": z.array(unreadableInteraction).default([]) });
export type PendingInteractionListing = z.infer<typeof pendingInteractionListing>;

export const personAddress = z.object({ "address": z.string().min(1), "door": z.string(), "linked_at": z.string(), "our_identity": z.string().nullable().default(null), "routes": z.array(z.string()).min(1) });
export type PersonAddress = z.infer<typeof personAddress>;

export const person = z.object({ "addresses": z.array(personAddress).min(1), "created_at": z.string(), "locale": z.string().nullable().default(null), "person_id": z.string().min(1), "target_kind": z.enum(["agent","tool","session"]), "target_name": z.string().min(1) });
export type Person = z.infer<typeof person>;

export const personDeleteResult = z.object({ "absorbed_person_ids": z.array(z.string()), "erased": z.boolean(), "person_id": z.string(), "removed": z.number().int(), "states_erased": z.number().int() });
export type PersonDeleteResult = z.infer<typeof personDeleteResult>;

export const personLimitsOverride = z.object({ "environment_reach": z.enum(["base","custom"]).nullable().default(null), "max_agents": z.number().int().gt(0).lte(9223372036854776000).nullable().default(null), "max_apps": z.number().int().gt(0).lte(9223372036854776000).nullable().default(null), "max_lifetime_seconds": z.number().int().gt(0).lte(3153600000).nullable().default(null), "max_open_sessions": z.number().int().gt(0).lte(9223372036854776000).nullable().default(null), "max_publication_version_bytes": z.number().int().gt(0).lte(9223372036854776000).nullable().default(null), "max_publications": z.number().int().gt(0).lte(9223372036854776000).nullable().default(null), "network_reach": z.enum(["open","tools-only"]).nullable().default(null), "publish_not_live": z.boolean().nullable().default(null), "share_with_everyone": z.boolean().nullable().default(null) }).strict();
export type PersonLimitsOverride = z.infer<typeof personLimitsOverride>;

export const personLimits = z.object({ "defaults": limitValues, "effective": limitValues, "override": personLimitsOverride, "person": z.string() }).strict();
export type PersonLimits = z.infer<typeof personLimits>;

export const personLocaleRequest = z.object({ "locale": z.string().nullable().default(null) });
export type PersonLocaleRequest = z.infer<typeof personLocaleRequest>;

export const personLocaleSetResult = z.object({ "locale": z.string().nullable(), "person_id": z.string() });
export type PersonLocaleSetResult = z.infer<typeof personLocaleSetResult>;

export const placeConversionsBody = z.object({ "conversions": z.array(conversionLine) }).strict();
export type PlaceConversionsBody = z.infer<typeof placeConversionsBody>;

export const policyRollback = z.object({ "version": z.number().int() });
export type PolicyRollback = z.infer<typeof policyRollback>;

export const policyRollbackResult = z.object({ "active_version": z.number().int(), "user_id": z.string() });
export type PolicyRollbackResult = z.infer<typeof policyRollbackResult>;

export const preparedEnvironment = z.object({ "base_image": z.string().nullable().default(null), "home_path": z.string(), "image": z.string().nullable().default(null), "packages": preparedEnvironmentPackages.optional() }).strict();
export type PreparedEnvironment = z.infer<typeof preparedEnvironment>;

export const preservedManifestView = z.object({ "extension_settings": manifestExtensionSettings, "mcp": z.array(z.record(z.string(), z.unknown())), "user_tools": z.array(z.string()) });
export type PreservedManifestView = z.infer<typeof preservedManifestView>;

export const presetCreate = z.object({ "base_tool": z.string(), "conversions": z.array(conversionLine).nullable().default(null), "description": z.string(), "extensions": z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())]))).default([]), "fixed_kwargs": z.record(z.string(), z.unknown()).default({}), "input_map": z.union([templatedText, z.string(), z.null()]).default(null), "input_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]).default(null), "name": z.string(), "output_map": z.union([templatedText, z.string(), z.null()]).default(null), "output_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]).default(null), "state_binding": stateBinding.nullable().default(null) }).strict();
export type PresetCreate = z.infer<typeof presetCreate>;

export const presetCreateResult = z.object({ "active_version": z.number().int(), "base_tool": z.string(), "conflicted": z.boolean(), "conflicted_reason": z.string().nullable(), "conversions": z.array(conversionLine), "description": z.string(), "displaced_from": z.string().nullable(), "enabled": z.boolean().default(true), "extensions": z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())]))), "fanout": fanoutSummary, "input_map": z.union([templatedText, z.string(), z.null()]), "input_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]), "name": z.string(), "output_map": z.union([templatedText, z.string(), z.null()]), "output_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]), "owner": z.string().min(1), "runs_as": z.string().nullable().default(null), "runs_as_fingerprint": z.string().nullable().default(null), "seeded_as": z.string().nullable().default(null), "shared_with": z.union([z.array(z.string().min(1)).min(1), z.literal("*"), z.null()]).default(null), "state_binding": stateBinding.nullable(), "transferred_at": z.string().datetime({ offset: true }).nullable().default(null), "transferred_by": z.string().min(1).nullable().default(null), "used_by": z.array(z.string()), "uses": z.array(z.string()), "visibility": z.enum(["private","shared"]).default("private") });
export type PresetCreateResult = z.infer<typeof presetCreateResult>;

export const presetDeleteResult = z.object({ "deleted": z.boolean(), "fanout": fanoutSummary, "name": z.string() });
export type PresetDeleteResult = z.infer<typeof presetDeleteResult>;

export const presetDetailView = z.object({ "active_version": z.number().int(), "base_tool": z.string(), "conflicted": z.boolean(), "conflicted_reason": z.string().nullable(), "conversions": z.array(conversionLine), "description": z.string(), "displaced_from": z.string().nullable(), "enabled": z.boolean().default(true), "extensions": z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())]))), "fixed_kwargs": z.record(z.string(), z.unknown()), "input_map": z.union([templatedText, z.string(), z.null()]), "input_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]), "name": z.string(), "output_map": z.union([templatedText, z.string(), z.null()]), "output_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]), "owner": z.string().min(1), "runs_as": z.string().nullable().default(null), "runs_as_fingerprint": z.string().nullable().default(null), "seeded_as": z.string().nullable().default(null), "shared_with": z.union([z.array(z.string().min(1)).min(1), z.literal("*"), z.null()]).default(null), "state_binding": stateBinding.nullable(), "transferred_at": z.string().datetime({ offset: true }).nullable().default(null), "transferred_by": z.string().min(1).nullable().default(null), "used_by": z.array(z.string()), "uses": z.array(z.string()), "visibility": z.enum(["private","shared"]).default("private") });
export type PresetDetailView = z.infer<typeof presetDetailView>;

export const presetRecordView = z.object({ "active_version": z.number().int(), "base_tool": z.string(), "conflicted": z.boolean(), "conflicted_reason": z.string().nullable(), "conversions": z.array(conversionLine), "description": z.string(), "displaced_from": z.string().nullable(), "enabled": z.boolean().default(true), "extensions": z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())]))), "input_map": z.union([templatedText, z.string(), z.null()]), "input_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]), "name": z.string(), "output_map": z.union([templatedText, z.string(), z.null()]), "output_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]), "owner": z.string().min(1), "runs_as": z.string().nullable().default(null), "runs_as_fingerprint": z.string().nullable().default(null), "seeded_as": z.string().nullable().default(null), "shared_with": z.union([z.array(z.string().min(1)).min(1), z.literal("*"), z.null()]).default(null), "state_binding": stateBinding.nullable(), "transferred_at": z.string().datetime({ offset: true }).nullable().default(null), "transferred_by": z.string().min(1).nullable().default(null), "used_by": z.array(z.string()), "uses": z.array(z.string()), "visibility": z.enum(["private","shared"]).default("private") });
export type PresetRecordView = z.infer<typeof presetRecordView>;

export const presetRecordList = z.array(presetRecordView);
export type PresetRecordList = z.infer<typeof presetRecordList>;

export const presetRename = z.object({ "new_name": z.string() });
export type PresetRename = z.infer<typeof presetRename>;

export const presetRenameResult = z.object({ "active_version": z.number().int(), "fanout": fanoutSummary, "name": z.string(), "renamed_from": z.string() });
export type PresetRenameResult = z.infer<typeof presetRenameResult>;

export const presetRollback = z.object({ "version": z.number().int() });
export type PresetRollback = z.infer<typeof presetRollback>;

export const presetRollbackResult = z.object({ "active_version": z.number().int(), "fanout": fanoutSummary, "name": z.string(), "notes": z.array(z.string()).default([]) });
export type PresetRollbackResult = z.infer<typeof presetRollbackResult>;

export const presetValidate = z.object({ "base_tool": z.string(), "conversions": z.array(conversionLine).nullable().default(null), "description": z.string().nullable().default(null), "extensions": z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())]))).default([]), "fixed_kwargs": z.record(z.string(), z.unknown()).default({}), "input_map": z.union([templatedText, z.string(), z.null()]).default(null), "input_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]).default(null), "name": z.string(), "output_map": z.union([templatedText, z.string(), z.null()]).default(null), "output_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]).default(null), "state_binding": stateBinding.nullable().default(null) }).strict();
export type PresetValidate = z.infer<typeof presetValidate>;

export const presetValidateVerdict = z.object({ "error": z.string().nullable(), "valid": z.boolean() });
export type PresetValidateVerdict = z.infer<typeof presetValidateVerdict>;

export const presetVersionSave = z.object({ "conversions": z.array(conversionLine).nullable().default(null), "description": z.string().nullable().default(null), "extensions": z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())]))).nullable().default(null), "fixed_kwargs": z.record(z.string(), z.unknown()).nullable().default(null), "input_map": z.union([templatedText, z.string(), z.null()]).default(null), "input_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]).default(null), "output_map": z.union([templatedText, z.string(), z.null()]).default(null), "output_schema": z.union([templatedText, z.record(z.string(), z.unknown()), z.null()]).default(null), "state_binding": stateBinding.nullable().default(null) }).strict();
export type PresetVersionSave = z.infer<typeof presetVersionSave>;

export const presetVersionSaveResult = z.object({ "body": z.record(z.string(), z.unknown()), "created_at": z.string(), "fanout": fanoutSummary, "is_current": z.boolean().default(false), "notes": z.array(z.string()).default([]), "tags": z.array(z.string()).default([]), "version": z.number().int() });
export type PresetVersionSaveResult = z.infer<typeof presetVersionSaveResult>;

export const presetVersionTags = z.object({ "tags": z.array(z.string()) });
export type PresetVersionTags = z.infer<typeof presetVersionTags>;

export const presetVersionTagsResult = z.object({ "name": z.string(), "tags": z.array(z.string()), "version": z.number().int() });
export type PresetVersionTagsResult = z.infer<typeof presetVersionTagsResult>;

export const principal = z.object({ "created_at": z.string().datetime({ offset: true }), "created_by": z.string().nullable().default(null), "disabled": z.boolean().default(false), "display_name": z.string(), "kind": z.enum(["human","service","deployment"]), "user_id": z.string() }).strict();
export type Principal = z.infer<typeof principal>;

export const principalCreate = z.object({ "display_name": z.string().min(1), "kind": z.enum(["human","service"]), "role": z.string().min(1), "user_id": z.string().nullable().default(null) });
export type PrincipalCreate = z.infer<typeof principalCreate>;

export const principalDelete = z.object({ "owned": z.enum(["keep","delete"]).nullable().default(null) }).strict();
export type PrincipalDelete = z.infer<typeof principalDelete>;

export const principalDeleted = z.object({ "deleted": z.boolean(), "user_id": z.string() });
export type PrincipalDeleted = z.infer<typeof principalDeleted>;

export const usedThing = z.object({ "holders": z.array(referenceHolder), "kind": z.string(), "name": z.string(), "noun": z.string() });
export type UsedThing = z.infer<typeof usedThing>;

export const principalEndView = z.object({ "owns": z.array(ownedNames), "used_by_others": z.array(usedThing) });
export type PrincipalEndView = z.infer<typeof principalEndView>;

export const principalListing = z.array(listedPrincipal);
export type PrincipalListing = z.infer<typeof principalListing>;

export const principalRef = z.object({ "display_name": z.string(), "kind": z.enum(["human","service","deployment"]), "user_id": z.string() });
export type PrincipalRef = z.infer<typeof principalRef>;

export const principalUpdate = z.object({ "disabled": z.boolean().nullable().default(null), "display_name": z.string().min(1).nullable().default(null), "role": z.string().min(1).nullable().default(null) });
export type PrincipalUpdate = z.infer<typeof principalUpdate>;

export const profileApplyResponse = z.object({ "awaiting_respawn": z.array(awaitingWorker).default([]), "fanout": fanoutSummary, "fresh": z.array(freshLife), "hot": z.array(z.string()), "recycle": z.array(recycleEntry), "recycle_stopped": recycleStop.nullable().default(null), "refused": z.array(z.string()), "roll_deferred": z.boolean().default(false), "roll_deferred_to": z.string().nullable().default(null), "skipped": z.array(z.string()), "span_release_error": z.string().nullable().default(null) });
export type ProfileApplyResponse = z.infer<typeof profileApplyResponse>;

export const profileDiffChange = z.object({ "key": z.string(), "new": z.string(), "old": z.string() });
export type ProfileDiffChange = z.infer<typeof profileDiffChange>;

export const profileDiff = z.object({ "added": z.array(z.string()), "changed": z.array(profileDiffChange), "recycle_keys": z.array(z.string()), "removed": z.array(z.string()) });
export type ProfileDiff = z.infer<typeof profileDiff>;

export const profileSummary = z.object({ "description": z.string(), "name": z.string() });
export type ProfileSummary = z.infer<typeof profileSummary>;

export const profileListResponse = z.array(profileSummary);
export type ProfileListResponse = z.infer<typeof profileListResponse>;

export const profileRollback = z.object({ "version": z.number().int() });
export type ProfileRollback = z.infer<typeof profileRollback>;

export const profileVersionSummary = z.object({ "created_at": z.string(), "is_current": z.boolean(), "tags": z.array(z.string()), "version": z.number().int() });
export type ProfileVersionSummary = z.infer<typeof profileVersionSummary>;

export const profileVersionListResponse = z.array(profileVersionSummary);
export type ProfileVersionListResponse = z.infer<typeof profileVersionListResponse>;

export const settingsProfileBody = z.object({ "description": z.string().default(""), "env": z.record(z.string(), z.string()).default({}), "secret_keys": z.array(z.string()).default([]) });
export type SettingsProfileBody = z.infer<typeof settingsProfileBody>;

export const profileVersionView = z.object({ "body": settingsProfileBody, "created_at": z.string(), "is_current": z.boolean(), "tags": z.array(z.string()), "version": z.number().int() });
export type ProfileVersionView = z.infer<typeof profileVersionView>;

export const profileView = z.object({ "cpu": z.number().gt(0).nullable().default(null), "created_at": z.string().datetime({ offset: true }), "description": z.string().default(""), "disk_class": z.string().min(1).nullable().default(null), "enabled": z.boolean(), "idle_seconds": z.number().int().gt(0), "memory_mb": z.number().int().gt(0).nullable().default(null), "name": z.string(), "network": z.enum(["none","internal","egress"]).nullable().default(null), "owner": z.string(), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "transferred_at": z.string().datetime({ offset: true }).nullable(), "transferred_by": z.string().nullable(), "updated_at": z.string().datetime({ offset: true }), "visibility": z.enum(["private","shared"]) });
export type ProfileView = z.infer<typeof profileView>;

export const profileWriteResult = z.object({ "ok": z.boolean(), "version": z.number().int() });
export type ProfileWriteResult = z.infer<typeof profileWriteResult>;

export const routeEntry = z.object({ "methods": z.array(z.string()), "path": z.string() });
export type RouteEntry = z.infer<typeof routeEntry>;

export const subMcpEntry = z.object({ "access_pattern": z.string(), "mount_url": z.string(), "slug": z.string(), "tools": z.array(z.string()), "transport": z.string() });
export type SubMcpEntry = z.infer<typeof subMcpEntry>;

export const projectionResult = z.object({ "access_control_enabled": z.boolean(), "admin": z.boolean(), "mintable": z.boolean(), "owner_user_id": z.string().nullable(), "principal": principalRef.nullable(), "public_resource_id": z.string(), "route_patterns": z.array(patternEntry), "routes": z.array(routeEntry), "scopes": z.array(z.string()), "sub_mcp": z.array(subMcpEntry), "tools": z.array(z.string()), "user_id": z.string() });
export type ProjectionResult = z.infer<typeof projectionResult>;

export const pruneResult = z.object({ "held": heldPendingSaveList.optional(), "pruned": z.record(z.string(), z.number().int()) });
export type PruneResult = z.infer<typeof pruneResult>;

export const publicRoutePin = z.object({ "keep_pattern": z.boolean().default(false), "pattern": z.string().nullable().default(null), "url": z.string() });
export type PublicRoutePin = z.infer<typeof publicRoutePin>;

export const publicRouteUnpin = z.object({ "url": z.string() });
export type PublicRouteUnpin = z.infer<typeof publicRouteUnpin>;

export const publicationAppView = z.object({ "live": appLaneView, "sandbox_profile": z.string().nullable(), "test": appLaneView });
export type PublicationAppView = z.infer<typeof publicationAppView>;

export const publicationCreate = z.object({ "domain": z.string().nullable().default(null), "kind": z.string(), "name": z.string(), "runs_as": z.string().nullable().default(null), "sandbox_profile": z.string().nullable().default(null), "target": z.string().nullable().default(null), "tools": z.array(z.string()).default([]) }).strict();
export type PublicationCreate = z.infer<typeof publicationCreate>;

export const publicationDeleted = z.object({ "name": z.string() });
export type PublicationDeleted = z.infer<typeof publicationDeleted>;

export const publishedFiles = z.object({ "bytes": z.number().int().gte(0), "count": z.number().int().gte(0) }).strict();
export type PublishedFiles = z.infer<typeof publishedFiles>;

export const publicationEntry = z.object({ "address": z.string(), "app_state": z.enum(["nothing published","starting","up","failed","asleep"]).nullable(), "domain": z.string().nullable(), "enabled": z.boolean(), "files": publishedFiles.nullable(), "kind": z.string(), "live_version": z.number().int(), "name": z.string(), "owner": z.string(), "owner_display_name": z.string(), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "test_version": z.number().int().nullable(), "visibility": z.enum(["private","shared"]) });
export type PublicationEntry = z.infer<typeof publicationEntry>;

export const publicationFilesArchive = z.string().base64();
export type PublicationFilesArchive = z.infer<typeof publicationFilesArchive>;

export const publicationFilesReport = z.object({ "refused": z.array(z.string()).default([]), "skipped": z.number().int().default(0), "written": z.number().int().default(0) });
export type PublicationFilesReport = z.infer<typeof publicationFilesReport>;

export const publicationListView = z.object({ "items": z.array(publicationEntry) });
export type PublicationListView = z.infer<typeof publicationListView>;

export const publicationRename = z.object({ "new_name": z.string() }).strict();
export type PublicationRename = z.infer<typeof publicationRename>;

export const publicationVersionView = z.object({ "body": publicationVersionBody, "created_at": z.string(), "is_live": z.boolean(), "is_test": z.boolean(), "preview_address": z.string().nullable(), "preview_answers": z.boolean(), "version": z.number().int() });
export type PublicationVersionView = z.infer<typeof publicationVersionView>;

export const publicationVersionListView = z.array(publicationVersionView);
export type PublicationVersionListView = z.infer<typeof publicationVersionListView>;

export const publicationView = z.object({ "address": z.string(), "enabled": z.boolean(), "kind": z.string(), "live": liveVersionView, "name": z.string(), "owner": z.string(), "owner_display_name": z.string(), "runs_as": z.string().nullable(), "settings": publicationSettings, "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "test": publicationVersionView.nullable(), "visibility": z.enum(["private","shared"]) });
export type PublicationView = z.infer<typeof publicationView>;

export const publishedVersionView = z.object({ "address": z.string(), "body": publicationVersionBody, "created_at": z.string(), "is_live": z.boolean(), "is_test": z.boolean(), "preview_address": z.string().nullable(), "preview_answers": z.boolean(), "version": z.number().int() });
export type PublishedVersionView = z.infer<typeof publishedVersionView>;

export const publishingView = z.object({ "base_url": z.string(), "domain": z.string(), "kinds": z.array(pageKindView), "platform_host": z.string(), "scheme": z.string(), "source": z.enum(["setting","platform_host"]) });
export type PublishingView = z.infer<typeof publishingView>;

export const reconnectRequest = z.object({ "ask": z.string().nullable().default(null), "fields": z.record(z.string(), z.string()).default({}), "return_url": z.string().nullable().default(null), "way": z.string().nullable().default(null) }).strict();
export type ReconnectRequest = z.infer<typeof reconnectRequest>;

export const validationReason = z.object({ "message": z.string(), "path": z.string() }).strict();
export type ValidationReason = z.infer<typeof validationReason>;

export const recordCheckItem = z.object({ "reasons": z.array(validationReason).default([]), "subject": stateSubject, "updated_at": z.number() }).strict();
export type RecordCheckItem = z.infer<typeof recordCheckItem>;

export const recordCheckPage = z.object({ "checked": z.number().int(), "held": z.array(heldPendingSave).default([]), "items": z.array(recordCheckItem).default([]), "next_cursor": z.string().nullable().default(null) }).strict();
export type RecordCheckPage = z.infer<typeof recordCheckPage>;

export const recordValidation = z.object({ "fits": z.boolean(), "reasons": z.array(validationReason).default([]) }).strict();
export type RecordValidation = z.infer<typeof recordValidation>;

export const reloadConfig = z.object({ "targets": z.array(z.string()).nullable().default(null) });
export type ReloadConfig = z.infer<typeof reloadConfig>;

export const reloadConfigRequest = z.object({ "targets": z.array(z.string()).nullable().default(null) });
export type ReloadConfigRequest = z.infer<typeof reloadConfigRequest>;

export const reloadingError = z.object({ "error": z.literal("reloading — the server is applying a config reload; retry shortly"), "reloading": z.literal(true) });
export type ReloadingError = z.infer<typeof reloadingError>;

export const removedByName = z.object({ "name": z.string(), "removed": z.boolean() });
export type RemovedByName = z.infer<typeof removedByName>;

export const removedByTopic = z.object({ "removed": z.boolean(), "topic": z.string() });
export type RemovedByTopic = z.infer<typeof removedByTopic>;

export const renderedTemplate = z.object({ "rendered": z.string() });
export type RenderedTemplate = z.infer<typeof renderedTemplate>;

export const resolvedSpanValue = z.object({ "field": z.enum(["input","output"]), "pointer": z.string(), "spanId": z.string(), "traceId": z.string(), "value": jsonValue.default(null) });
export type ResolvedSpanValue = z.infer<typeof resolvedSpanValue>;

export const resourceContent = z.union([z.string(), jsonValue]);
export type ResourceContent = z.infer<typeof resourceContent>;

export const resourceDeleted = z.object({ "deleted": z.boolean(), "id": z.string() });
export type ResourceDeleted = z.infer<typeof resourceDeleted>;

export const resourceGet = z.object({ "kwargs": z.record(z.string(), z.unknown()).nullable().default(null), "resource_id": z.string() });
export type ResourceGet = z.infer<typeof resourceGet>;

export const storedFileRow = z.object({ "enabled": z.boolean().default(true), "id": z.string(), "owner": z.string().min(1), "runs_as": z.string().nullable().default(null), "runs_as_fingerprint": z.string().nullable().default(null), "shared_with": z.union([z.array(z.string().min(1)).min(1), z.literal("*"), z.null()]).default(null), "transferred_at": z.string().datetime({ offset: true }).nullable().default(null), "transferred_by": z.string().min(1).nullable().default(null), "visibility": z.enum(["private","shared"]).default("private") });
export type StoredFileRow = z.infer<typeof storedFileRow>;

export const resourceList = z.object({ "resources": z.array(storedFileRow) });
export type ResourceList = z.infer<typeof resourceList>;

export const resourceStat = z.object({ "content_type": z.string().nullable(), "id": z.string() });
export type ResourceStat = z.infer<typeof resourceStat>;

export const resourceStored = z.object({ "id": z.string(), "stored": z.boolean() });
export type ResourceStored = z.infer<typeof resourceStored>;

export const revokeAck = z.object({ "revoked": z.boolean(), "user_id": z.string() });
export type RevokeAck = z.infer<typeof revokeAck>;

export const roleCreate = z.object({ "base_tier": z.string(), "description": z.string().default(""), "grants": z.record(z.string(), z.enum(["none","read","write"])).default({}), "name": z.string() });
export type RoleCreate = z.infer<typeof roleCreate>;

export const roleDefinitionList = z.array(roleDefinition);
export type RoleDefinitionList = z.infer<typeof roleDefinitionList>;

export const roleDeleted = z.object({ "deleted": z.boolean(), "name": z.string() });
export type RoleDeleted = z.infer<typeof roleDeleted>;

export const roleGrantsModify = z.object({ "remove": z.array(z.string()).default([]), "upsert": z.record(z.string(), z.enum(["none","read","write"])).default({}) });
export type RoleGrantsModify = z.infer<typeof roleGrantsModify>;

export const roleRollback = z.object({ "version": z.number().int() });
export type RoleRollback = z.infer<typeof roleRollback>;

export const roleUpdate = z.object({ "description": z.string().nullable().default(null), "grants": z.record(z.string(), z.enum(["none","read","write"])).nullable().default(null) });
export type RoleUpdate = z.infer<typeof roleUpdate>;

export const roleVersionsView = z.object({ "audit": z.array(z.record(z.string(), jsonValue)), "versions": z.array(documentVersion) });
export type RoleVersionsView = z.infer<typeof roleVersionsView>;

export const routeMappingRow = z.object({ "action": z.enum(["read","write","fenced","secret"]).nullable(), "declared_public": z.boolean(), "mapped": z.string().nullable(), "methods": z.array(z.string()), "path": z.string(), "role_reach": z.enum(["level","self_service","admin_only","public"]).nullable(), "summary": z.string(), "tags": z.array(z.string()) });
export type RouteMappingRow = z.infer<typeof routeMappingRow>;

export const routeMappingList = z.array(routeMappingRow);
export type RouteMappingList = z.infer<typeof routeMappingList>;

export const routeRemoveResult = z.object({ "removed": z.boolean(), "route_name": z.string() });
export type RouteRemoveResult = z.infer<typeof routeRemoveResult>;

export const routeWriteAck = z.object({ "emptied_scope": z.string().nullable(), "rewritten_keys": z.number().int(), "url": z.string() });
export type RouteWriteAck = z.infer<typeof routeWriteAck>;

export const runNoneAnswer = z.object({ "kind": z.literal("none").default("none") });
export type RunNoneAnswer = z.infer<typeof runNoneAnswer>;

export const runResultAnswer = z.object({ "kind": z.literal("result").default("result"), "result": z.unknown() });
export type RunResultAnswer = z.infer<typeof runResultAnswer>;

export const runAnswerResponse = z.discriminatedUnion("kind", [runResultAnswer, runAsksAnswer, runParkedAnswer, runNoneAnswer]);
export type RunAnswerResponse = z.infer<typeof runAnswerResponse>;

export const runSubmitted = z.object({ "run_id": z.string() });
export type RunSubmitted = z.infer<typeof runSubmitted>;

export const runToolRequest = z.object({ "arguments": z.record(z.string(), z.unknown()).default({}), "retry": retryLevel.default("never_reached"), "subject": stateSubject.nullable().default(null), "tool_name": z.string().min(1) });
export type RunToolRequest = z.infer<typeof runToolRequest>;

export const spanOutlineView = z.object({ "end": z.string().nullable().default(null), "id": z.string(), "inputTokens": z.number().int().nullable().default(null), "kind": z.enum(["LLM","TOOL","CHAIN","EVENT"]).nullable().default(null), "level": z.string().nullable().default(null), "metadata": jsonValue.default(null), "model": z.string().nullable().default(null), "name": z.string().nullable().default(null), "outputTokens": z.number().int().nullable().default(null), "parentId": z.string().nullable().default(null), "start": z.string().nullable().default(null), "statusMessage": z.string().nullable().default(null), "totalTokens": z.number().int().nullable().default(null), "traceId": z.string().nullable().default(null) });
export type SpanOutlineView = z.infer<typeof spanOutlineView>;

export const runTraceOutlineView = z.object({ "spans": z.array(spanOutlineView), "traceId": z.string() });
export type RunTraceOutlineView = z.infer<typeof runTraceOutlineView>;

export const spanView = z.object({ "end": z.string().nullable().default(null), "id": z.string(), "input": jsonValue.default(null), "inputTokens": z.number().int().nullable().default(null), "kind": z.enum(["LLM","TOOL","CHAIN","EVENT"]).nullable().default(null), "level": z.string().nullable().default(null), "metadata": jsonValue.default(null), "model": z.string().nullable().default(null), "name": z.string().nullable().default(null), "output": jsonValue.default(null), "outputTokens": z.number().int().nullable().default(null), "parentId": z.string().nullable().default(null), "start": z.string().nullable().default(null), "statusMessage": z.string().nullable().default(null), "totalTokens": z.number().int().nullable().default(null), "traceId": z.string().nullable().default(null) });
export type SpanView = z.infer<typeof spanView>;

export const runTraceView = z.object({ "input": jsonValue.default(null), "metadata": jsonValue.default(null), "output": jsonValue.default(null), "spans": z.array(spanView), "tags": z.array(z.string()), "timestamp": z.string().nullable().default(null), "totalCost": z.number().nullable().default(null), "traceId": z.string() });
export type RunTraceView = z.infer<typeof runTraceView>;

export const runView = z.object({ "attempts": z.array(z.record(z.string(), z.unknown())).nullable().default(null), "calls": z.array(z.record(z.string(), z.unknown())).nullable().default(null), "connections": z.array(z.record(z.string(), z.unknown())).nullable().default(null), "costUsd": z.number().nullable().default(null), "door": z.string(), "endedAt": z.string().nullable().default(null), "error": z.string().nullable().default(null), "inputTokens": z.number().int().nullable().default(null), "interactionId": z.string().nullable().default(null), "key": z.string().nullable().default(null), "kind": z.enum(["tool","model-call","turn"]), "outcome": z.enum(["running","success","error","parked","aborted"]), "outputTokens": z.number().int().nullable().default(null), "preset": z.string().nullable().default(null), "principal": z.string().nullable().default(null), "resumedInteractions": z.array(z.string()).nullable().default(null), "runId": z.string().nullable().default(null), "session": z.string().nullable().default(null), "startedAt": z.string(), "tool": z.string().nullable().default(null), "traceId": z.string().nullable().default(null), "turn": z.number().int().nullable().default(null), "version": z.number().int().nullable().default(null) });
export type RunView = z.infer<typeof runView>;

export const runsPage = z.object({ "items": z.array(runView), "next_cursor": z.string().nullable() });
export type RunsPage = z.infer<typeof runsPage>;

export const runsPruneResult = z.object({ "cutoff": z.string().nullable().default(null), "pruned_count": z.number().int(), "retention_days": z.number().int().nullable().default(null), "skipped": z.string().nullable().default(null) });
export type RunsPruneResult = z.infer<typeof runsPruneResult>;

export const sandboxPolicy = z.object({ "durable": z.boolean(), "egress": z.string(), "isolation": z.string(), "scrub_transcript": z.boolean() });
export type SandboxPolicy = z.infer<typeof sandboxPolicy>;

export const sandboxInfo = z.object({ "egress_allow_list": z.boolean(), "module": z.string().nullable().default(null), "policy": sandboxPolicy, "prepared_environments": z.number().int(), "present": z.boolean(), "provider": z.string().nullable().default(null), "sessions": z.number().int(), "tiers_enforced": z.array(z.enum(["none","internal","egress"])) });
export type SandboxInfo = z.infer<typeof sandboxInfo>;

export const sandboxProfileCreate = z.object({ "cpu": z.number().nullable().default(null), "description": z.string().default(""), "disk_class": z.string().nullable().default(null), "idle_seconds": z.number().int(), "memory_mb": z.number().int().nullable().default(null), "name": z.string(), "network": z.enum(["none","internal","egress"]).nullable().default(null), "with": z.union([z.array(z.string().min(1)).min(1), z.literal("*"), z.null()]).default(null) }).strict();
export type SandboxProfileCreate = z.infer<typeof sandboxProfileCreate>;

export const sandboxProfileDeleted = z.object({ "name": z.string() });
export type SandboxProfileDeleted = z.infer<typeof sandboxProfileDeleted>;

export const sandboxProfileEdit = z.object({ "cpu": z.number().nullable().default(null), "description": z.string().nullable().default(null), "disk_class": z.string().nullable().default(null), "idle_seconds": z.number().int().nullable().default(null), "memory_mb": z.number().int().nullable().default(null), "network": z.enum(["none","internal","egress"]).nullable().default(null) }).strict();
export type SandboxProfileEdit = z.infer<typeof sandboxProfileEdit>;

export const sandboxProfileListView = z.object({ "items": z.array(profileView) });
export type SandboxProfileListView = z.infer<typeof sandboxProfileListView>;

export const scheduleListResponse = z.array(scheduleListRow);
export type ScheduleListResponse = z.infer<typeof scheduleListResponse>;

export const scheduleRowError = z.object({ "at_iso": z.string().nullable().default(null), "message": z.string() }).strict();
export type ScheduleRowError = z.infer<typeof scheduleRowError>;

export const scopeDeleteResult = z.object({ "rewritten_keys": z.number().int(), "scope_id": z.string() });
export type ScopeDeleteResult = z.infer<typeof scopeDeleteResult>;

export const scopeUrlAck = z.object({ "emptied_scope": z.string().nullable(), "rewritten_keys": z.number().int(), "scope_id": z.string(), "url": z.string() });
export type ScopeUrlAck = z.infer<typeof scopeUrlAck>;

export const scopeUrlAdd = z.object({ "keep_pattern": z.boolean().default(false), "pattern": z.string().nullable().default(null), "scope_id": z.string(), "url": z.string() });
export type ScopeUrlAdd = z.infer<typeof scopeUrlAdd>;

export const scopeUrlMap = z.record(z.string(), z.string());
export type ScopeUrlMap = z.infer<typeof scopeUrlMap>;

export const scopeUrlRemove = z.object({ "url": z.string() });
export type ScopeUrlRemove = z.infer<typeof scopeUrlRemove>;

export const scopesUpdateAck = z.object({ "scopes": z.array(z.string()), "updated": z.boolean(), "user_id": z.string() });
export type ScopesUpdateAck = z.infer<typeof scopesUpdateAck>;

export const stateAttachmentView = z.object({ "declarations": z.record(z.string(), jsonValue), "parameters": z.record(z.string(), jsonValue), "path": z.array(z.string()), "template": z.string() });
export type StateAttachmentView = z.infer<typeof stateAttachmentView>;

export const servedStateView = z.object({ "attachments": z.array(stateAttachmentView), "default_subject_kind": z.string(), "description": z.string(), "effective_schema": z.record(z.string(), jsonValue), "enabled": z.boolean(), "name": z.string(), "owner": z.string(), "owner_display_name": z.string(), "regimes": z.array(z.record(z.string(), jsonValue)), "retention_days": z.number().int().nullable(), "schema": z.record(z.string(), jsonValue), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "subject_kinds": z.array(z.string()), "transferred_at": z.string().datetime({ offset: true }).nullable(), "transferred_by": z.string().nullable(), "updated_at": z.string().nullable(), "visibility": z.enum(["private","shared"]) });
export type ServedStateView = z.infer<typeof servedStateView>;

export const sessionClose = z.object({ "force": z.boolean().default(false) }).strict();
export type SessionClose = z.infer<typeof sessionClose>;

export const sessionOriginRecord = z.object({ "kind": z.enum(["route","schedule","hook"]), "name": z.string() }).strict();
export type SessionOriginRecord = z.infer<typeof sessionOriginRecord>;

export const sessionOrigin = z.object({ "key": z.string(), "record": sessionOriginRecord }).strict();
export type SessionOrigin = z.infer<typeof sessionOrigin>;

export const sessionUsage = z.object({ "cost_usd": z.number().nullable(), "input_tokens": z.number().int().nullable(), "output_tokens": z.number().int().nullable(), "turns": z.number().int() });
export type SessionUsage = z.infer<typeof sessionUsage>;

export const sessionDetail = z.object({ "agent": z.string(), "agent_version": z.number().int().gte(1), "built_version": z.number().int().nullable(), "closed_at": z.string().datetime({ offset: true }).nullable(), "compute": z.enum(["creating","running","asleep","none"]), "compute_cause": z.enum(["sleep","recovered"]).nullable().default(null), "compute_detail": z.string().nullable().default(null), "cpu": z.number().nullable(), "disk_class": z.string().nullable(), "enabled": z.boolean().default(true), "expires_at": z.string().datetime({ offset: true }), "expiry_cause": z.enum(["lifetime","kind_state","account_ended"]), "forked_from": forkedFrom.nullable(), "holder": z.string().nullable(), "id": z.string(), "idle_seconds": z.number().int().gt(0), "keep_running": z.boolean(), "key": z.string().nullable(), "kind": z.string(), "kind_state_until": z.string().datetime({ offset: true }).nullable(), "last_files_at": z.string().datetime({ offset: true }).nullable(), "last_turn_at": z.string().datetime({ offset: true }).nullable(), "last_work_at": z.string().datetime({ offset: true }).nullable(), "lease_until": z.string().datetime({ offset: true }).nullable(), "memory_mb": z.number().int().nullable(), "network": z.enum(["none","internal","egress"]), "open_work": z.record(z.string(), z.number().int()), "opened_at": z.string().datetime({ offset: true }), "origin": sessionOrigin.nullable(), "owner": z.string().min(1), "removal_at": z.string().datetime({ offset: true }).nullable(), "runs_as": z.string().nullable().default(null), "runs_as_fingerprint": z.string().nullable().default(null), "sandbox_profile": z.string(), "sandbox_session_id": z.string().nullable(), "shared_with": z.union([z.array(z.string().min(1)).min(1), z.literal("*"), z.null()]).default(null), "started_builds": z.array(z.number().int()), "state": z.enum(["opening","idle","running","waiting","failed","expired","closing","closed"]), "transferred_at": z.string().datetime({ offset: true }).nullable().default(null), "transferred_by": z.string().min(1).nullable().default(null), "usage": sessionUsage, "visibility": z.enum(["private","shared"]).default("private") });
export type SessionDetail = z.infer<typeof sessionDetail>;

export const sessionFork = z.object({ "turn": z.number().int().gte(1).nullable().default(null) }).strict();
export type SessionFork = z.infer<typeof sessionFork>;

export const sessionInput = z.object({ "attachments": z.array(z.string().min(1)).default([]), "text": z.string().nullable().default(null) }).strict();
export type SessionInput = z.infer<typeof sessionInput>;

export const sessionView = z.object({ "agent": z.string(), "agent_version": z.number().int().gte(1), "built_version": z.number().int().nullable(), "closed_at": z.string().datetime({ offset: true }).nullable(), "compute": z.enum(["creating","running","asleep","none"]), "compute_cause": z.enum(["sleep","recovered"]).nullable().default(null), "compute_detail": z.string().nullable().default(null), "cpu": z.number().nullable(), "disk_class": z.string().nullable(), "enabled": z.boolean().default(true), "expires_at": z.string().datetime({ offset: true }), "expiry_cause": z.enum(["lifetime","kind_state","account_ended"]), "forked_from": forkedFrom.nullable(), "holder": z.string().nullable(), "id": z.string(), "idle_seconds": z.number().int().gt(0), "keep_running": z.boolean(), "key": z.string().nullable(), "kind": z.string(), "kind_state_until": z.string().datetime({ offset: true }).nullable(), "last_files_at": z.string().datetime({ offset: true }).nullable(), "last_turn_at": z.string().datetime({ offset: true }).nullable(), "last_work_at": z.string().datetime({ offset: true }).nullable(), "lease_until": z.string().datetime({ offset: true }).nullable(), "memory_mb": z.number().int().nullable(), "network": z.enum(["none","internal","egress"]), "open_work": z.record(z.string(), z.number().int()), "opened_at": z.string().datetime({ offset: true }), "origin": sessionOrigin.nullable(), "owner": z.string().min(1), "removal_at": z.string().datetime({ offset: true }).nullable(), "runs_as": z.string().nullable().default(null), "runs_as_fingerprint": z.string().nullable().default(null), "sandbox_profile": z.string(), "sandbox_session_id": z.string().nullable(), "shared_with": z.union([z.array(z.string().min(1)).min(1), z.literal("*"), z.null()]).default(null), "started_builds": z.array(z.number().int()), "state": z.enum(["opening","idle","running","waiting","failed","expired","closing","closed"]), "transferred_at": z.string().datetime({ offset: true }).nullable().default(null), "transferred_by": z.string().min(1).nullable().default(null), "visibility": z.enum(["private","shared"]).default("private") });
export type SessionView = z.infer<typeof sessionView>;

export const sessionListing = z.object({ "items": z.array(sessionView), "total": z.number().int() });
export type SessionListing = z.infer<typeof sessionListing>;

export const sessionOpen = z.object({ "agent": z.string().min(1), "agent_version": z.number().int().gte(1).nullable().default(null), "keep_running": z.boolean().nullable().default(null) }).strict();
export type SessionOpen = z.infer<typeof sessionOpen>;

export const sessionRewind = z.object({ "turn": z.number().int().gte(1) }).strict();
export type SessionRewind = z.infer<typeof sessionRewind>;

export const sessionSource = z.object({ "agent": z.string(), "agent_version": z.number().int().gte(1), "kind": z.literal("session").default("session"), "path": z.string(), "session": z.string() }).strict();
export type SessionSource = z.infer<typeof sessionSource>;

export const sessionVersionMove = z.object({ "version": z.number().int().gte(1).nullable().default(null) }).strict();
export type SessionVersionMove = z.infer<typeof sessionVersionMove>;

export const setMcpSecretEnv = z.object({ "key": z.string().nullable().default(null), "key_hint": z.string().nullable().default(null), "manifest_pointer": z.string(), "value": z.string() });
export type SetMcpSecretEnv = z.infer<typeof setMcpSecretEnv>;

export const settingsFieldView = z.object({ "accepted_env_vars": z.array(z.string()), "default": z.unknown().nullable().default(null), "default_namespace_var": z.string().nullable().default(null), "description": z.string().nullable().default(null), "env_var": z.string(), "key_material": z.boolean().default(false), "name": z.string(), "names_stored_refs": z.boolean().default(false), "nested_group": z.string().nullable().default(null), "own_of": z.string().nullable().default(null), "reload_class": z.enum(["hot","recycle","excluded"]).default("hot"), "required": z.boolean(), "secret": z.boolean(), "type": z.string(), "value": jsonValue, "value_source": z.enum(["deployment","stored","default_namespace","field_default"]).nullable() });
export type SettingsFieldView = z.infer<typeof settingsFieldView>;

export const settingsGroupView = z.object({ "fields": z.array(settingsFieldView), "module": z.string(), "name": z.string(), "qualname": z.string() });
export type SettingsGroupView = z.infer<typeof settingsGroupView>;

export const settingsSchemaView = z.object({ "groups": z.array(settingsGroupView) });
export type SettingsSchemaView = z.infer<typeof settingsSchemaView>;

export const settingsWithRunsAs = z.object({ "domain": z.string().nullable().default(null), "runs_as": z.string().nullable().default(null), "sandbox_profile": z.string().nullable().default(null), "target": z.string().nullable().default(null), "tools": z.array(z.string()).default([]) }).strict();
export type SettingsWithRunsAs = z.infer<typeof settingsWithRunsAs>;

export const setupRequest = z.object({ "key_description": z.string().default("owner key"), "key_user_id": z.string().nullable().default(null), "login": z.discriminatedUnion("kind", [passwordCredential, inviteCredential]).nullable().default(null), "owner_display_name": z.string().min(1), "owner_user_id": z.string().nullable().default(null), "setup_token": z.string().default("") }).strict();
export type SetupRequest = z.infer<typeof setupRequest>;

export const setupResult = z.object({ "api_key": z.string(), "invite_token": z.string().nullable().default(null), "key_fingerprint": z.string(), "key_user_id": z.string(), "login_attached": z.boolean(), "login_path": z.string().nullable().default(null), "owner_user_id": z.string() }).strict();
export type SetupResult = z.infer<typeof setupResult>;

export const shareRequest = z.object({ "with": z.union([z.array(z.string().min(1)).min(1), z.literal("*")]) }).strict();
export type ShareRequest = z.infer<typeof shareRequest>;

export const sharedRecordView = z.object({ "name": z.string(), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "visibility": z.enum(["private","shared"]) });
export type SharedRecordView = z.infer<typeof sharedRecordView>;

export const startConnectResponse = z.object({ "authorize_url": z.string(), "flow_id": z.string() });
export type StartConnectResponse = z.infer<typeof startConnectResponse>;

export const startConnectOutcome = z.union([startConnectResponse, connectionFlowView]);
export type StartConnectOutcome = z.infer<typeof startConnectOutcome>;

export const startConnectRequest = z.object({ "ask": z.string().nullable().default(null), "connector_id": z.string(), "fields": z.record(z.string(), z.string()).default({}), "return_url": z.string().nullable().default(null), "way": z.string() }).strict();
export type StartConnectRequest = z.infer<typeof startConnectRequest>;

export const stateApplyRequest = z.object({ "op_id": z.string().nullable().default(null), "ops": z.array(z.record(z.string(), jsonValue)) });
export type StateApplyRequest = z.infer<typeof stateApplyRequest>;

export const stateAttachmentRow = z.object({ "attached": attachedTemplate.nullable(), "declarations": z.record(z.string(), z.unknown()), "parameters": z.record(z.string(), z.unknown()), "path": z.array(z.string().min(1)), "state": z.string(), "template": z.string() }).strict();
export type StateAttachmentRow = z.infer<typeof stateAttachmentRow>;

export const stateAttachmentList = z.array(stateAttachmentRow);
export type StateAttachmentList = z.infer<typeof stateAttachmentList>;

export const stateAttachmentUpdateRequest = z.object({ "declarations": z.record(z.string(), jsonValue), "options": z.record(z.string(), jsonValue).default({}) });
export type StateAttachmentUpdateRequest = z.infer<typeof stateAttachmentUpdateRequest>;

export const stateConsumerList = z.array(referenceHolder);
export type StateConsumerList = z.infer<typeof stateConsumerList>;

export const stateRegimeRule = z.object({ "path": z.array(z.string().min(1)), "regime": z.enum(["single","composing","free"]) }).strict();
export type StateRegimeRule = z.infer<typeof stateRegimeRule>;

export const stateView = z.object({ "default_subject_kind": z.string(), "description": z.string().default(""), "effective_schema": z.record(z.string(), z.unknown()).nullable().default(null), "enabled": z.boolean(), "name": z.string(), "owner": z.string(), "owner_display_name": z.string(), "regimes": z.array(stateRegimeRule).nullable().default(null), "retention_days": z.number().int().gt(0).lte(2147483647).nullable().default(null), "schema": z.union([templatedText, z.record(z.string(), z.unknown())]).optional(), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "subject_kinds": z.array(z.string()).min(1), "transferred_at": z.string().datetime({ offset: true }).nullable(), "transferred_by": z.string().nullable(), "updated_at": z.string().datetime({ offset: true }).nullable().default(null), "visibility": z.enum(["private","shared"]) }).strict();
export type StateView = z.infer<typeof stateView>;

export const stateDeclarationList = z.array(stateView);
export type StateDeclarationList = z.infer<typeof stateDeclarationList>;

export const stateDeclarationPutResponse = z.object({ "default_subject_kind": z.string(), "description": z.string().default(""), "effective_schema": z.record(z.string(), z.unknown()).nullable().default(null), "held": heldPendingSaveList.optional(), "migrated": z.number().int().nullable().default(null), "name": z.string(), "regimes": z.array(stateRegimeRule).nullable().default(null), "retention_days": z.number().int().gt(0).lte(2147483647).nullable().default(null), "schema": z.union([templatedText, z.record(z.string(), z.unknown())]).optional(), "subject_kinds": z.array(z.string()).min(1), "updated_at": z.string().datetime({ offset: true }).nullable().default(null), "version": z.number().int() }).strict();
export type StateDeclarationPutResponse = z.infer<typeof stateDeclarationPutResponse>;

export const stateDeleteResult = z.object({ "deleted": z.boolean(), "name": z.string() });
export type StateDeleteResult = z.infer<typeof stateDeleteResult>;

export const stateDetachRequest = z.object({ "migration": stateMigration.nullable().default(null) }).strict();
export type StateDetachRequest = z.infer<typeof stateDetachRequest>;

export const stateFoldRequest = z.object({ "into": stateSubject, "mode": z.enum(["switch","merge"]) });
export type StateFoldRequest = z.infer<typeof stateFoldRequest>;

export const stateMigrationEntry = z.object({ "actor": z.string().nullable().default(null), "applied_at": z.string().datetime({ offset: true }), "door": z.string().min(1), "from_version": z.number().int(), "path": z.array(z.string()).nullable().default(null), "program": z.string(), "records": z.number().int(), "template": z.string().nullable().default(null), "to_version": z.number().int() }).strict();
export type StateMigrationEntry = z.infer<typeof stateMigrationEntry>;

export const stateMigrationList = z.array(stateMigrationEntry);
export type StateMigrationList = z.infer<typeof stateMigrationList>;

export const statePendingSaveCall = z.object({ "kind": z.string(), "target": z.string() });
export type StatePendingSaveCall = z.infer<typeof statePendingSaveCall>;

export const statePendingSaveSubject = z.object({ "state": z.string(), "subject": stateSubject });
export type StatePendingSaveSubject = z.infer<typeof statePendingSaveSubject>;

export const statePendingSave = z.object({ "attempts": z.number().int(), "calls": z.array(statePendingSaveCall), "created_at": z.string().datetime({ offset: true }), "failed_at": z.string().datetime({ offset: true }).nullable(), "failed_phase": z.enum(["records","calls"]).nullable(), "id": z.string(), "landed_status": z.string().nullable(), "last_error": z.string().nullable(), "run_id": z.string().nullable(), "states": z.array(z.string()), "status": z.enum(["awaiting_outcome","parked","pending","calls","running","failed"]), "subjects": z.array(statePendingSaveSubject) });
export type StatePendingSave = z.infer<typeof statePendingSave>;

export const statePendingSaveDiscarded = z.object({ "discarded": z.string() });
export type StatePendingSaveDiscarded = z.infer<typeof statePendingSaveDiscarded>;

export const statePendingSaveRetried = z.object({ "id": z.string(), "last_error": z.string().nullable(), "status": z.enum(["applied","pending","calls","running","failed"]) });
export type StatePendingSaveRetried = z.infer<typeof statePendingSaveRetried>;

export const statePendingSavesPage = z.object({ "awaiting_outcome": z.number().int(), "failed": z.number().int(), "items": z.array(statePendingSave), "next_cursor": z.string().nullable(), "outstanding": z.number().int(), "parked": z.number().int() });
export type StatePendingSavesPage = z.infer<typeof statePendingSavesPage>;

export const statePutRequest = z.object({ "declaration": z.record(z.string(), jsonValue), "migration": stateMigration.nullable().default(null) }).strict();
export type StatePutRequest = z.infer<typeof statePutRequest>;

export const stateRecord = z.object({ "canonical_subject": stateSubject, "data": z.record(z.string(), z.unknown()).default({}), "folded_from": z.array(stateSubject).default([]), "seq": z.number(), "state": z.string(), "subject": stateSubject }).strict();
export type StateRecord = z.infer<typeof stateRecord>;

export const stateRecordDocument = z.record(z.string(), jsonValue);
export type StateRecordDocument = z.infer<typeof stateRecordDocument>;

export const stateRecordOrNull = stateRecord.nullable();
export type StateRecordOrNull = z.infer<typeof stateRecordOrNull>;

export const stateRecordPatch = z.record(z.string(), jsonValue);
export type StateRecordPatch = z.infer<typeof stateRecordPatch>;

export const stateSubjectEntry = z.object({ "subject": stateSubject, "updated_at": z.number() });
export type StateSubjectEntry = z.infer<typeof stateSubjectEntry>;

export const stateSearchPage = z.object({ "held": heldPendingSaveList.optional(), "matches": z.array(stateSubjectEntry), "next_cursor": z.string().nullable() });
export type StateSearchPage = z.infer<typeof stateSearchPage>;

export const stateSearchRequest = z.object({ "cursor": z.string().nullable().default(null), "filters": z.record(z.string(), jsonValue).default({}), "page_size": z.number().int().gte(1).nullable().default(null) });
export type StateSearchRequest = z.infer<typeof stateSearchRequest>;

export const stateStats = z.object({ "consumers": z.number().int(), "held": heldPendingSaveList.optional(), "per_field": z.record(z.string(), z.number().int()), "per_kind": z.record(z.string(), z.number().int()), "records": z.number().int() });
export type StateStats = z.infer<typeof stateStats>;

export const stateSubjectsPage = z.object({ "held": heldPendingSaveList.optional(), "next_cursor": z.string().nullable(), "subjects": z.array(stateSubjectEntry) });
export type StateSubjectsPage = z.infer<typeof stateSubjectsPage>;

export const stateTemplateDeclarations = z.object({ "check": templatedText.nullable().default(null), "schema": z.record(z.string(), z.unknown()) }).strict();
export type StateTemplateDeclarations = z.infer<typeof stateTemplateDeclarations>;

export const stateTemplateJq = z.record(z.string(), z.unknown());
export type StateTemplateJq = z.infer<typeof stateTemplateJq>;

export const stateTemplateParameter = z.record(z.string(), z.unknown());
export type StateTemplateParameter = z.infer<typeof stateTemplateParameter>;

export const stateTemplateReconcileInput = z.object({ "check": templatedText.nullable().default(null), "schema": z.record(z.string(), z.unknown()) }).strict();
export type StateTemplateReconcileInput = z.infer<typeof stateTemplateReconcileInput>;

export const stateTemplateReconcile = z.object({ "close": templatedText, "input": stateTemplateReconcileInput.nullable().default(null), "orphans": templatedText }).strict();
export type StateTemplateReconcile = z.infer<typeof stateTemplateReconcile>;

export const stateTemplateTrace = z.object({ "enabled": z.boolean().default(false) }).strict();
export type StateTemplateTrace = z.infer<typeof stateTemplateTrace>;

export const stateTemplateCatalogEntry = z.object({ "attached_to_others": z.number().int(), "attached_to_own": z.number().int(), "declarations": stateTemplateDeclarations.nullable().default(null), "delete_refusal": z.string().nullable(), "description": z.string().default(""), "enabled": z.boolean(), "kind": z.literal("state-template").default("state-template"), "name": z.string(), "owner": z.string(), "owner_display_name": z.string(), "parameters": z.record(z.string(), stateTemplateParameter).default({}), "reads": z.enum(["programs","free"]).default("free"), "reconcile": stateTemplateReconcile.nullable().default(null), "regimes": z.array(stateRegimeRule).default([]), "schema": z.union([templatedText, z.record(z.string(), z.unknown())]).optional(), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "shipped_default": z.boolean(), "template_jq": z.record(z.string(), stateTemplateJq).nullable().default(null), "trace": stateTemplateTrace.optional(), "transferred_at": z.string().datetime({ offset: true }).nullable(), "transferred_by": z.string().nullable(), "visibility": z.enum(["private","shared"]) }).strict();
export type StateTemplateCatalogEntry = z.infer<typeof stateTemplateCatalogEntry>;

export const stateTemplateCatalog = z.array(stateTemplateCatalogEntry);
export type StateTemplateCatalog = z.infer<typeof stateTemplateCatalog>;

export const stateTemplateInstall = z.object({ "document": stateTemplateDocument, "jq": z.string().nullable() });
export type StateTemplateInstall = z.infer<typeof stateTemplateInstall>;

export const stateTemplateJqApplyRequest = z.object({ "input": jsonValue.default(null), "op_id": z.string().nullable().default(null) });
export type StateTemplateJqApplyRequest = z.infer<typeof stateTemplateJqApplyRequest>;

export const stateTemplatePutRequest = z.object({ "document": z.record(z.string(), jsonValue), "jq": z.string().nullable().default(null), "migration": stateMigration.nullable().default(null) });
export type StateTemplatePutRequest = z.infer<typeof stateTemplatePutRequest>;

export const stateTemplatePutResponse = z.object({ "declarations": stateTemplateDeclarations.nullable().default(null), "description": z.string().default(""), "kind": z.literal("state-template").default("state-template"), "migrated": z.number().int().nullable().default(null), "name": z.string(), "parameters": z.record(z.string(), stateTemplateParameter).default({}), "reads": z.enum(["programs","free"]).default("free"), "reconcile": stateTemplateReconcile.nullable().default(null), "regimes": z.array(stateRegimeRule).default([]), "schema": z.union([templatedText, z.record(z.string(), z.unknown())]).optional(), "template_jq": z.record(z.string(), stateTemplateJq).nullable().default(null), "trace": stateTemplateTrace.optional(), "version": z.number().int() }).strict();
export type StateTemplatePutResponse = z.infer<typeof stateTemplatePutResponse>;

export const stateValidateRequest = z.record(z.string(), jsonValue);
export type StateValidateRequest = z.infer<typeof stateValidateRequest>;

export const stopAccepted = z.object({ "turn": z.number().int() });
export type StopAccepted = z.infer<typeof stopAccepted>;

export const storageInfo = z.object({ "module": z.string().nullable(), "present": z.boolean(), "provider": z.string().nullable(), "surfaces": z.array(z.enum(["storage","templates"])) });
export type StorageInfo = z.infer<typeof storageInfo>;

export const storageUpload = z.object({ "content_base64": z.string().nullable().default(null), "content_text": z.string().nullable().default(null), "id": z.string() });
export type StorageUpload = z.infer<typeof storageUpload>;

export const storedBinaryEntry = z.object({ "content_type": z.string().nullable(), "id": z.string(), "kind": z.literal("binary"), "size": z.number().int() });
export type StoredBinaryEntry = z.infer<typeof storedBinaryEntry>;

export const storedDocumentEntry = z.object({ "content": z.string(), "content_type": z.string().nullable(), "id": z.string(), "kind": z.literal("document"), "size": z.number().int() });
export type StoredDocumentEntry = z.infer<typeof storedDocumentEntry>;

export const storedTextEntry = z.object({ "content": z.string(), "content_type": z.string().nullable(), "id": z.string(), "kind": z.literal("text"), "size": z.number().int() });
export type StoredTextEntry = z.infer<typeof storedTextEntry>;

export const storedEntry = z.discriminatedUnion("kind", [storedTextEntry, storedDocumentEntry, storedBinaryEntry]);
export type StoredEntry = z.infer<typeof storedEntry>;

export const storedSource = z.object({ "kind": z.literal("stored").default("stored"), "stored": z.string() }).strict();
export type StoredSource = z.infer<typeof storedSource>;

export const stringList = z.array(z.string());
export type StringList = z.infer<typeof stringList>;

export const stringListResponse = z.array(z.string());
export type StringListResponse = z.infer<typeof stringListResponse>;

export const studioPluginListingEntry = z.object({ "api_version": z.number().int(), "contributions": contributions, "entry": z.string(), "integrity": z.record(z.string(), z.string()), "mounts": z.record(z.string(), z.string()), "name": z.string(), "version": z.string() }).strict();
export type StudioPluginListingEntry = z.infer<typeof studioPluginListingEntry>;

export const studioPluginListing = z.array(studioPluginListingEntry);
export type StudioPluginListing = z.infer<typeof studioPluginListing>;

export const subMcpListingEntry = z.object({ "access_pattern": z.string(), "endpoint_url": z.string(), "mount_url": z.string(), "tools": z.array(z.string()), "transport": z.string() });
export type SubMcpListingEntry = z.infer<typeof subMcpListingEntry>;

export const subMcpMapListing = z.record(z.string(), subMcpListingEntry);
export type SubMcpMapListing = z.infer<typeof subMcpMapListing>;

export const subMcpRegistration = z.object({ "slug": z.string().min(1), "tools": z.array(z.string()), "transport": z.string().nullable().default(null) });
export type SubMcpRegistration = z.infer<typeof subMcpRegistration>;

export const subMcpRegistrationResult = z.object({ "slug": z.string(), "tools": z.array(z.string()), "transport": z.string() });
export type SubMcpRegistrationResult = z.infer<typeof subMcpRegistrationResult>;

export const subMcpRemovalResult = z.object({ "removed": z.boolean(), "slug": z.string() });
export type SubMcpRemovalResult = z.infer<typeof subMcpRemovalResult>;

export const systemKindsListing = z.array(kindStatus);
export type SystemKindsListing = z.infer<typeof systemKindsListing>;

export const teamThingView = z.object({ "enabled": z.boolean(), "kind": z.string(), "name": z.string(), "owner": z.string() });
export type TeamThingView = z.infer<typeof teamThingView>;

export const teamThingPageView = z.object({ "items": z.array(teamThingView), "next": teamThingCursorView.nullable() });
export type TeamThingPageView = z.infer<typeof teamThingPageView>;

export const templateBinaryEntry = z.object({ "content_type": z.string().nullable(), "id": z.string(), "kind": z.literal("binary"), "schema": z.null().default(null), "size": z.number().int() });
export type TemplateBinaryEntry = z.infer<typeof templateBinaryEntry>;

export const templateDelete = z.object({ "path": z.string() });
export type TemplateDelete = z.infer<typeof templateDelete>;

export const templateDeleteResult = z.object({ "deleted": z.boolean(), "fanout": fanoutSummary, "path": z.string() });
export type TemplateDeleteResult = z.infer<typeof templateDeleteResult>;

export const templateDirDelete = z.object({ "path": z.string() });
export type TemplateDirDelete = z.infer<typeof templateDirDelete>;

export const templateDocumentEntry = z.object({ "content": z.string(), "content_type": z.string().nullable(), "id": z.string(), "kind": z.literal("document"), "schema": z.null().default(null), "size": z.number().int() });
export type TemplateDocumentEntry = z.infer<typeof templateDocumentEntry>;

export const templateTextEntry = z.object({ "content": z.string(), "content_type": z.string().nullable(), "id": z.string(), "kind": z.literal("text"), "schema": z.record(z.string(), jsonValue).nullable(), "schema_error": z.string().nullable(), "size": z.number().int() });
export type TemplateTextEntry = z.infer<typeof templateTextEntry>;

export const templateEntry = z.discriminatedUnion("kind", [templateTextEntry, templateDocumentEntry, templateBinaryEntry]);
export type TemplateEntry = z.infer<typeof templateEntry>;

export const templateFetch = z.object({ "template_id": z.string() });
export type TemplateFetch = z.infer<typeof templateFetch>;

export const templateJqApplyResult = z.object({ "applied": z.boolean(), "data": z.record(z.string(), z.unknown()).nullable().default(null), "name": z.string(), "seq": z.number().nullable().default(null), "skipped": z.array(z.record(z.string(), z.unknown())).default([]) }).strict();
export type TemplateJqApplyResult = z.infer<typeof templateJqApplyResult>;

export const templateJqResult = z.object({ "name": z.string(), "purpose": z.literal("input").default("input"), "value": z.unknown().default(null) }).strict();
export type TemplateJqResult = z.infer<typeof templateJqResult>;

export const templateRender = z.object({ "text": templatedText });
export type TemplateRender = z.infer<typeof templateRender>;

export const templateUpload = z.object({ "content": z.string(), "path": z.string() });
export type TemplateUpload = z.infer<typeof templateUpload>;

export const templateUploadResult = z.object({ "fanout": fanoutSummary, "path": z.string(), "uploaded": z.boolean() });
export type TemplateUploadResult = z.infer<typeof templateUploadResult>;

export const threadDeleteResult = z.object({ "removed": z.number().int(), "route_name": z.string(), "states_erased": z.number().int(), "thread_id": z.string() });
export type ThreadDeleteResult = z.infer<typeof threadDeleteResult>;

export const threadMessageAck = z.object({ "message_id": z.string(), "thread_id": z.string() });
export type ThreadMessageAck = z.infer<typeof threadMessageAck>;

export const threadMessageSend = z.object({ "address": z.string().nullable().default(null), "footer": z.string().nullable().default(null), "header": z.record(z.string(), jsonValue).nullable().default(null), "location": z.record(z.string(), jsonValue).nullable().default(null), "media": z.array(z.record(z.string(), jsonValue)).nullable().default(null), "options": z.array(z.record(z.string(), jsonValue)).nullable().default(null), "schema": z.record(z.string(), jsonValue).nullable().default(null), "sections": z.array(z.record(z.string(), jsonValue)).nullable().default(null), "template": z.record(z.string(), jsonValue).nullable().default(null), "text": z.string().regex(new RegExp("\\S")).min(1), "thread_id": z.string().regex(new RegExp("\\S")).min(1), "time_zone": z.string().nullable().default(null) });
export type ThreadMessageSend = z.infer<typeof threadMessageSend>;

export const threadModeSet = z.object({ "mode": z.enum(["agent","manual"]), "thread_id": z.string().regex(new RegExp("\\S")).min(1) });
export type ThreadModeSet = z.infer<typeof threadModeSet>;

export const threadModeSetResult = z.object({ "mode": z.enum(["agent","manual"]), "route_name": z.string(), "source": z.enum(["thread","route"]), "thread_id": z.string() });
export type ThreadModeSetResult = z.infer<typeof threadModeSetResult>;

export const threadModeView = z.object({ "mode": z.enum(["agent","manual"]), "source": z.enum(["thread","route"]), "thread_id": z.string() });
export type ThreadModeView = z.infer<typeof threadModeView>;

export const threadSummaryRow = z.object({ "client_address": z.string(), "last_activity_at": z.number(), "last_delivery_status": deliveryStatus, "message_count": z.number().int(), "thread_id": z.string() });
export type ThreadSummaryRow = z.infer<typeof threadSummaryRow>;

export const threadSummaryEnvelope = z.object({ "examined": z.number().int(), "items": z.array(threadSummaryRow), "next_cursor": z.string().nullable(), "page_size": z.number().int(), "total": z.number().int(), "truncated": z.boolean(), "unreadable": z.number().int().default(0) });
export type ThreadSummaryEnvelope = z.infer<typeof threadSummaryEnvelope>;

export const tokenPayloadRow = z.object({ "condition": templatedText.nullable().default(null), "description": z.string(), "orphaned": z.boolean().default(false), "policy_data": z.record(z.string(), z.unknown()).nullable().default(null), "principal": principalRef.nullable().default(null), "scopes": z.array(z.string()).nullable().default(null), "user_id": z.string() });
export type TokenPayloadRow = z.infer<typeof tokenPayloadRow>;

export const tokenPayloadList = z.array(tokenPayloadRow);
export type TokenPayloadList = z.infer<typeof tokenPayloadList>;

export const toolExtensionCombosModified = z.object({ "available": z.array(extensionView), "combos": z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())]))), "span_release_error": z.string().nullable() });
export type ToolExtensionCombosModified = z.infer<typeof toolExtensionCombosModified>;

export const toolExtensionCombosModify = z.object({ "add": z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())]))).default([]), "remove": z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())]))).default([]) });
export type ToolExtensionCombosModify = z.infer<typeof toolExtensionCombosModify>;

export const toolExtensionsUpdate = z.object({ "combos": z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())]))) });
export type ToolExtensionsUpdate = z.infer<typeof toolExtensionsUpdate>;

export const toolExtensionsView = z.object({ "available": z.array(extensionView), "combos": z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())]))) });
export type ToolExtensionsView = z.infer<typeof toolExtensionsView>;

export const toolMetaDeleted = z.object({ "deleted": z.boolean(), "tool_name": z.string() });
export type ToolMetaDeleted = z.infer<typeof toolMetaDeleted>;

export const toolMetaRecord = z.object({ "badges": z.array(z.string()).default([]), "display_name": z.string().nullable().default(null), "folder_id": z.string().nullable().default(null), "hidden": z.boolean().nullable().default(null), "tags": z.array(z.string()).default([]), "tool_name": z.string() });
export type ToolMetaRecord = z.infer<typeof toolMetaRecord>;

export const toolMetaListView = z.object({ "folders": z.array(folderRecord), "meta": z.array(toolMetaRecord) });
export type ToolMetaListView = z.infer<typeof toolMetaListView>;

export const toolMetaUpsert = z.object({ "badges": z.array(z.string()).default([]), "display_name": z.string().nullable().default(null), "folder_id": z.string().nullable().default(null), "hidden": z.boolean().nullable().default(null), "tags": z.array(z.string()).default([]) }).strict();
export type ToolMetaUpsert = z.infer<typeof toolMetaUpsert>;

export const toolReloadRequest = z.object({ "kind": z.string().min(1), "name": z.string().min(1), "targets": z.array(z.string()).nullable().default(null) });
export type ToolReloadRequest = z.infer<typeof toolReloadRequest>;

export const toolRunListItem = z.object({ "finished_at": z.string().nullable().default(null), "run_id": z.string(), "started_at": z.string(), "status": z.string(), "tool_name": z.string() });
export type ToolRunListItem = z.infer<typeof toolRunListItem>;

export const toolRunListResponse = z.array(toolRunListItem);
export type ToolRunListResponse = z.infer<typeof toolRunListResponse>;

export const toolRunSubmission = z.object({ "arguments": z.record(z.string(), z.unknown()).default({}), "retry": retryLevel.default("never_reached"), "subject": stateSubject.nullable().default(null), "tool_name": z.string().min(1) });
export type ToolRunSubmission = z.infer<typeof toolRunSubmission>;

export const toolRunView = z.object({ "error": z.string().nullable().default(null), "finished_at": z.string().nullable().default(null), "outcome": jsonValue.nullable().default(null), "result": jsonValue.nullable().default(null), "resumed_interactions": z.array(z.string()).nullable().default(null), "run_id": z.string(), "started_at": z.string(), "status": z.string(), "tool_name": z.string() });
export type ToolRunView = z.infer<typeof toolRunView>;

export const toolSchemaView = z.object({ "description": z.string().nullable(), "input": z.record(z.string(), jsonValue), "output": z.record(z.string(), jsonValue).nullable() });
export type ToolSchemaView = z.infer<typeof toolSchemaView>;

export const toolTagRow = z.object({ "badges": z.array(z.string()), "description": z.string().nullable(), "hidden": z.boolean(), "name": z.string(), "owner": z.string().nullable(), "schedulable": z.boolean(), "tags": z.array(z.string()) });
export type ToolTagRow = z.infer<typeof toolTagRow>;

export const toolTagListResponse = z.array(toolTagRow);
export type ToolTagListResponse = z.infer<typeof toolTagListResponse>;

export const toolsConfig = z.object({ "connector": z.string().nullable().default(null), "exclude": z.array(z.string()).default([]), "extensions": z.record(z.string(), z.array(z.array(z.union([z.string(), z.record(z.string(), z.unknown())])))).default({}), "include": z.array(z.string()).default([]), "module": z.string(), "title": z.string() }).strict();
export type ToolsConfig = z.infer<typeof toolsConfig>;

export const toolsEntriesAdd = z.object({ "entries": z.array(toolsConfig), "replace": z.boolean().default(false) });
export type ToolsEntriesAdd = z.infer<typeof toolsEntriesAdd>;

export const toolsSchemaMap = z.record(z.string(), toolSchemaView);
export type ToolsSchemaMap = z.infer<typeof toolsSchemaMap>;

export const topicVerifierBinding = z.object({ "config": z.record(z.string(), z.unknown()).default({}), "verifier": z.string().min(1) });
export type TopicVerifierBinding = z.infer<typeof topicVerifierBinding>;

export const topicVerifierView = z.object({ "topic": z.string(), "verifier": z.string() });
export type TopicVerifierView = z.infer<typeof topicVerifierView>;

export const transcriptEnvelope = z.object({ "examined": z.number().int(), "items": z.array(conversationRecordView), "next_cursor": z.string().nullable(), "order": z.enum(["asc","desc"]), "page_size": z.number().int(), "person_addresses": z.array(personAddress).nullable(), "person_id": z.string().nullable(), "total": z.number().int(), "truncated": z.boolean(), "unreadable": z.number().int().default(0) });
export type TranscriptEnvelope = z.infer<typeof transcriptEnvelope>;

export const transferBody = z.object({ "to": z.string().nullable().default(null) }).strict();
export type TransferBody = z.infer<typeof transferBody>;

export const transferredThingView = z.object({ "enabled": z.boolean(), "kind": z.string(), "name": z.string(), "owner": z.string(), "transferred_at": z.string().datetime({ offset: true }), "transferred_by": z.string() });
export type TransferredThingView = z.infer<typeof transferredThingView>;

export const triggerLinkCreate = z.object({ "name": z.string().nullable().default(null), "require_api_key": z.boolean().default(false), "runs_as": z.string().min(1).nullable().default(null), "tool_kwargs": z.record(z.string(), z.unknown()).nullable().default(null), "topic": z.string().min(1), "ttl_seconds": z.number().int().nullable() }).strict();
export type TriggerLinkCreate = z.infer<typeof triggerLinkCreate>;

export const triggerLinkCreated = z.object({ "expires_at": z.string().nullable(), "name": z.string(), "token": z.string(), "topic": z.string(), "trigger_path": z.string() });
export type TriggerLinkCreated = z.infer<typeof triggerLinkCreated>;

export const triggerLinkView = z.object({ "created_at": z.string(), "enabled": z.boolean().default(true), "expires_at": z.string().nullable().default(null), "name": z.string(), "owner": z.string().min(1), "require_api_key": z.boolean(), "runs_as": z.string().min(1).nullable().default(null), "runs_as_fingerprint": z.string().min(1).nullable().default(null), "shared_with": z.union([z.array(z.string().min(1)).min(1), z.literal("*"), z.null()]).default(null), "token_hash_prefix": z.string(), "tool_kwargs": z.record(z.string(), z.unknown()).nullable().default(null), "topic": z.string(), "transferred_at": z.string().datetime({ offset: true }).nullable().default(null), "transferred_by": z.string().min(1).nullable().default(null), "trigger_auth": z.enum(["public","verifier","token","token+api_key","out-of-service"]), "visibility": z.enum(["private","shared"]).default("private") }).strict();
export type TriggerLinkView = z.infer<typeof triggerLinkView>;

export const triggerLinkListView = z.object({ "items": z.array(triggerLinkView), "total": z.number().int() });
export type TriggerLinkListView = z.infer<typeof triggerLinkListView>;

export const uninstallResult = z.object({ "connectors_ended": z.array(endedConnector), "manifest_written": z.boolean(), "notes": z.array(z.string()), "ref": z.string(), "reload": applyResponse.nullable(), "uninstalled": z.boolean() });
export type UninstallResult = z.infer<typeof uninstallResult>;

export const upgradeRow = z.object({ "detail": z.string(), "outcome": z.enum(["upgraded","up-to-date","no-compatible-version","failed"]), "ref": z.string(), "span_release_error": z.string().nullable() });
export type UpgradeRow = z.infer<typeof upgradeRow>;

export const upgradeAllResult = z.object({ "awaiting_respawn": z.array(awaitingWorker).default([]), "recycle": recycleRoll.nullable().default(null), "results": z.array(upgradeRow), "roll_deferred": z.boolean().default(false), "roll_deferred_to": z.string().nullable().default(null) });
export type UpgradeAllResult = z.infer<typeof upgradeAllResult>;

export const uploadSource = z.object({ "kind": z.literal("upload").default("upload") }).strict();
export type UploadSource = z.infer<typeof uploadSource>;

export const urlAck = z.object({ "url": z.string() });
export type UrlAck = z.infer<typeof urlAck>;

export const userUpdateAck = z.object({ "updated": z.boolean(), "user_id": z.string() });
export type UserUpdateAck = z.infer<typeof userUpdateAck>;

export const variableCreate = z.object({ "name": z.string(), "secret": z.boolean().default(false), "value": z.string() }).strict();
export type VariableCreate = z.infer<typeof variableCreate>;

export const variableDeleted = z.object({ "name": z.string() });
export type VariableDeleted = z.infer<typeof variableDeleted>;

export const variableView = z.object({ "created_at": z.string().datetime({ offset: true }), "enabled": z.boolean(), "has_value": z.boolean(), "name": z.string(), "owner": z.string(), "owner_display_name": z.string(), "secret": z.boolean(), "shared_with": z.union([z.array(z.string()), z.literal("*"), z.null()]), "transferred_at": z.string().datetime({ offset: true }).nullable(), "transferred_by": z.string().nullable(), "updated_at": z.string().datetime({ offset: true }), "value": z.string().nullable(), "visibility": z.enum(["private","shared"]) });
export type VariableView = z.infer<typeof variableView>;

export const variableListView = z.object({ "items": z.array(variableView) });
export type VariableListView = z.infer<typeof variableListView>;

export const variableReplace = z.object({ "value": z.string() }).strict();
export type VariableReplace = z.infer<typeof variableReplace>;

export const vendorAppDiscoveryView = z.object({ "authorization_servers": z.array(z.string()), "automatic_client": z.enum(["document","dynamic","none"]), "client_set": z.boolean(), "redirect_uris": z.array(z.string()) });
export type VendorAppDiscoveryView = z.infer<typeof vendorAppDiscoveryView>;

export const vendorAppRequest = z.object({ "client_id": z.string().min(1), "client_secret": z.string().nullable().default(null), "issuer": z.string().nullable().default(null), "token_endpoint_auth_method": z.enum(["client_secret_post","client_secret_basic","none"]).nullable().default(null) }).strict();
export type VendorAppRequest = z.infer<typeof vendorAppRequest>;

export const vendorAppView = z.object({ "client_id": z.string(), "issuer": z.string(), "secret_set": z.boolean().nullable(), "token_endpoint_auth_method": z.enum(["client_secret_post","client_secret_basic","none"]).nullable() });
export type VendorAppView = z.infer<typeof vendorAppView>;

export const versionGoLive = z.object({ "version": z.number().int().gte(1) }).strict();
export type VersionGoLive = z.infer<typeof versionGoLive>;

export const versionPublish = z.object({ "kind": z.string().nullable().default(null), "live": z.boolean().default(true), "path": z.string().nullable().default(null), "port": z.number().int().gte(1).lte(65535).nullable().default(null), "session": z.string().nullable().default(null), "start": z.string().min(1).nullable().default(null), "stored": z.string().nullable().default(null) }).strict();
export type VersionPublish = z.infer<typeof versionPublish>;

export const versionUpload = z.object({ "file": z.array(z.string().base64()).min(1), "kind": z.string().nullable().default(null), "live": z.boolean().default(true), "port": z.number().int().gte(1).lte(65535).nullable().default(null), "start": z.string().min(1).nullable().default(null) }).strict();
export type VersionUpload = z.infer<typeof versionUpload>;

export const workerKind = z.enum(["serve","backend"]);
export type WorkerKind = z.infer<typeof workerKind>;

export const workerState = z.enum(["ready","resyncing","recycling"]);
export type WorkerState = z.infer<typeof workerState>;

export const workerListingRow = z.object({ "beat_at": z.string(), "generation": z.number().int(), "joined_at": z.string(), "kind": workerKind, "last_op": lastOp.nullable().default(null), "name": z.string(), "pid": z.number().int(), "stale": z.boolean(), "state": workerState });
export type WorkerListingRow = z.infer<typeof workerListingRow>;

export const workerListing = z.object({ "workers": z.array(workerListingRow) });
export type WorkerListing = z.infer<typeof workerListing>;

export const writeEntry = z.object({ "at": z.string().datetime({ offset: true }), "origin": completedOrigin, "paths": z.array(z.array(z.union([z.string(), z.number().int()]))).default([]), "seq": z.number() }).strict();
export type WriteEntry = z.infer<typeof writeEntry>;

export const writesPage = z.object({ "items": z.array(writeEntry).default([]), "next_cursor": z.string().nullable().default(null) }).strict();
export type WritesPage = z.infer<typeof writesPage>;

/** The const of each operation's `{"data": …}` success body, by operationId. */
export const responseSchemas = {
  delete_api_agents_config_entries_title: applyResponse,
  delete_api_agents_name: agentTemplateDeleted,
  delete_api_auth_api_keys_user_id: revokeAck,
  delete_api_auth_principals_user_id: principalDeleted,
  delete_api_auth_public_routes: urlAck,
  delete_api_auth_roles_name: roleDeleted,
  delete_api_auth_scopes_scope_id: scopeDeleteResult,
  delete_api_auth_scopes_urls: routeWriteAck,
  delete_api_config_profiles_name: okResult,
  delete_api_connections_connection_id: disconnectResponse,
  delete_api_connectors_connector_id: connectorDeleteResult,
  delete_api_connectors_connector_id_vendor_app: vendorAppView,
  delete_api_conversation_configs_target_kind_target_name: conversationConfigDeleteResult,
  delete_api_conversations_persons_person_id: personDeleteResult,
  delete_api_conversations_route_name: routeRemoveResult,
  delete_api_conversations_route_name_thread: threadDeleteResult,
  delete_api_hook_runs_id: hookRunDiscarded,
  delete_api_hooks_name: removedByName,
  delete_api_hooks_topics_topic_verifier: removedByTopic,
  delete_api_hooks_trigger_links_name: removedByName,
  delete_api_mcp_config_entries_title: applyResponse,
  delete_api_media_formats_conversions_from_format_to_format_tool: mediaConversionRemoved,
  delete_api_media_formats_my_conversions_from_format_to_format_tool: mediaConversionRemoved,
  delete_api_presets_name: presetDeleteResult,
  delete_api_publications_name: publicationDeleted,
  delete_api_sandbox_profiles_name: sandboxProfileDeleted,
  delete_api_schedules_schedule_name: opaqueJson,
  delete_api_state_pending_saves_id: statePendingSaveDiscarded,
  delete_api_state_templates_name: stateDeleteResult,
  delete_api_states_name: stateDeleteResult,
  delete_api_states_name_attachments_template: detachAck,
  delete_api_states_name_records_target_kind_target_name_kind_key: eraseAck,
  delete_api_storage_dirs_dir_path: dirDeleted,
  delete_api_storage_resources_resource_id: resourceDeleted,
  delete_api_sub_mcp_slug: subMcpRemovalResult,
  delete_api_tool_meta_folders_folder_id: folderDeleted,
  delete_api_tool_meta_tools_tool_name: toolMetaDeleted,
  delete_api_tools_config_entries_title: applyResponse,
  delete_api_variables_name: variableDeleted,
  get_api_agent_defaults: agentTemplateDefaults,
  get_api_agent_kinds: agentKindListing,
  get_api_agents: agentTemplateListing,
  get_api_agents_name: agentTemplateView,
  get_api_agents_name_versions: agentTemplateVersionList,
  get_api_agents_name_versions_version: agentTemplateVersionView,
  get_api_auth_api_keys_user_id_policy_versions: documentVersionList,
  get_api_auth_capabilities: mintCapabilities,
  get_api_auth_me: projectionResult,
  get_api_auth_member_actions: memberActionCatalog,
  get_api_auth_members: memberDirectory,
  get_api_auth_principals: principalListing,
  get_api_auth_principals_user_id_end: principalEndView,
  get_api_auth_public_routes: stringList,
  get_api_auth_roles: roleDefinitionList,
  get_api_auth_roles_name_versions: roleVersionsView,
  get_api_auth_routes: routeMappingList,
  get_api_auth_scopes: scopeUrlMap,
  get_api_auth_tokens_payload: tokenPayloadList,
  get_api_backend: backendInfo,
  get_api_backup_sections: backupSectionListing,
  get_api_channels: channelListing,
  get_api_config_env: envView,
  get_api_config_mode: configModeView,
  get_api_config_profiles: profileListResponse,
  get_api_config_profiles_name: settingsProfileBody,
  get_api_config_profiles_name_versions: profileVersionListResponse,
  get_api_config_profiles_name_versions_version: profileVersionView,
  get_api_config_settings_schema: settingsSchemaView,
  get_api_connections: connectionsListResponse,
  get_api_connections_connection_id: connectionView,
  get_api_connectors: connectorsView,
  get_api_connectors_connector_id: oneConnectorView,
  get_api_connectors_connector_id_vendor_app: vendorAppView,
  get_api_connectors_connector_id_vendor_app_discovery: vendorAppDiscoveryView,
  get_api_conversation_configs: conversationConfigListEnvelope,
  get_api_conversation_configs_target_kind_target_name: targetConversationConfig,
  get_api_conversation_reply_codes: conversationReplyCodes,
  get_api_conversations: conversationRouteListEnvelope,
  get_api_conversations_messages_failed: failedConversationsEnvelope,
  get_api_conversations_persons_person_id: person,
  get_api_conversations_route_name: conversationRouteViewBody,
  get_api_conversations_route_name_messages_message_id: conversationRecordView,
  get_api_conversations_route_name_messages_search: messageSearchEnvelope,
  get_api_conversations_route_name_thread_mode: threadModeView,
  get_api_conversations_route_name_threads: threadSummaryEnvelope,
  get_api_conversations_route_name_transcript: transcriptEnvelope,
  get_api_doors: doorListing,
  get_api_extensions: extensionListing,
  get_api_fleet_workers: workerListing,
  get_api_hook_runs: hookRunsPage,
  get_api_hooks: hookListView,
  get_api_hooks_trigger_links: triggerLinkListView,
  get_api_hooks_verifiers: stringListResponse,
  get_api_interactions: interactionWindow,
  get_api_interactions_pending: pendingInteractionListing,
  get_api_jq_library_files: jqLibraryFileList,
  get_api_limits_person: personLimits,
  get_api_login_methods: loginMethodsListing,
  get_api_manifest: preservedManifestView,
  get_api_manifest_mcp_env_refs: mcpEnvRefList,
  get_api_manifest_preserved: preservedManifestView,
  get_api_marketplace_advisories: advisorySnapshot,
  get_api_marketplace_categories: stringList,
  get_api_marketplace_installed: installedInventory,
  get_api_marketplace_kinds: stringList,
  get_api_marketplace_plugins_ns_name: opaqueJson,
  get_api_marketplace_search: opaqueJson,
  get_api_mcp_config_schema: opaqueJson,
  get_api_mcp_status: mcpStatusSnapshot,
  get_api_mcp_status_failed: fleetResult,
  get_api_mcp_status_title_advertised_tools: mcpAdvertisedTools,
  get_api_me_limits: myLimits,
  get_api_media_formats: mediaFormatListView,
  get_api_media_formats_conversions: mediaConversionListView,
  get_api_media_formats_places: conversionPlaceListView,
  get_api_notifications: notificationListing,
  get_api_observability_capabilities: observabilityCapabilities,
  get_api_observability_metrics: metricsResult,
  get_api_observability_runs_trace_id_spans_span_id_resolved: resolvedSpanValue,
  get_api_observability_runs_trace_id_trace: runTraceView,
  get_api_observability_runs_trace_id_trace_outline: runTraceOutlineView,
  get_api_ownership_my_things: myThingsPageView,
  get_api_ownership_team_things: teamThingPageView,
  get_api_plugins: studioPluginListing,
  get_api_presets: presetRecordList,
  get_api_presets_name: presetDetailView,
  get_api_presets_name_referees: holdersPreview,
  get_api_presets_name_versions: documentVersionList,
  get_api_presets_name_versions_version: documentVersion,
  get_api_publications: publicationListView,
  get_api_publications_name: publicationView,
  get_api_publications_name_app: publicationAppView,
  get_api_publications_name_versions: publicationVersionListView,
  get_api_publications_name_versions_version: publicationVersionView,
  get_api_publishing: publishingView,
  get_api_resources_get: resourceContent,
  get_api_runs: runsPage,
  get_api_sandbox: sandboxInfo,
  get_api_sandbox_profiles: sandboxProfileListView,
  get_api_sandbox_profiles_name: profileView,
  get_api_schedules: scheduleListResponse,
  get_api_schedules_server_datetime: opaqueJson,
  get_api_sessions: sessionListing,
  get_api_sessions_session_id: sessionDetail,
  get_api_skills: installedSkillListing,
  get_api_state_pending_saves: statePendingSavesPage,
  get_api_state_templates: stateTemplateCatalog,
  get_api_state_templates_name: stateTemplateInstall,
  get_api_states: stateDeclarationList,
  get_api_states_name: servedStateView,
  get_api_states_name_attachments: stateAttachmentList,
  get_api_states_name_attachments_template: stateAttachmentRow,
  get_api_states_name_attachments_template_referees: holdersPreview,
  get_api_states_name_consumers: stateConsumerList,
  get_api_states_name_migrations: stateMigrationList,
  get_api_states_name_records_check: recordCheckPage,
  get_api_states_name_records_target_kind_target_name_kind_key: stateRecordOrNull,
  get_api_states_name_records_target_kind_target_name_kind_key_template_jq_program: templateJqResult,
  get_api_states_name_records_target_kind_target_name_kind_key_writes: writesPage,
  get_api_states_name_stats: stateStats,
  get_api_states_name_subjects: stateSubjectsPage,
  get_api_storage: storageInfo,
  get_api_storage_entries_resource_id: storedEntry,
  get_api_storage_resources: resourceList,
  get_api_storage_resources_resource_id_stat: resourceStat,
  get_api_sub_mcp: subMcpMapListing,
  get_api_system_kinds: systemKindsListing,
  get_api_templates: stringListResponse,
  get_api_tool_meta: toolMetaListView,
  get_api_tool_runs: toolRunListResponse,
  get_api_tool_runs_run_id: toolRunView,
  get_api_tools: stringListResponse,
  get_api_tools_name_extensions: toolExtensionsView,
  get_api_tools_schema: toolsSchemaMap,
  get_api_tools_tags: toolTagListResponse,
  get_api_tools_tool_name_schema: toolSchemaView,
  get_api_variables: variableListView,
  get_api_variables_name: variableView,
  patch_api_states_name_attachments_template: attachUpdateAck,
  patch_api_states_name_records_target_kind_target_name_kind_key: stateRecord,
  patch_api_tool_meta_tools_tool_name: toolMetaRecord,
  post_api_agents: agentTemplateView,
  post_api_agents_config_entries: applyResponse,
  post_api_agents_name_rename: agentTemplateView,
  post_api_agents_name_rollback: agentTemplateView,
  post_api_agents_name_share: sharedRecordView,
  post_api_agents_name_unshare: sharedRecordView,
  post_api_agents_name_versions: agentTemplateView,
  post_api_agents_validate: agentTemplateValidation,
  post_api_api_tools: applyResponse,
  post_api_auth_api_keys: apiKeyCreateResult,
  post_api_auth_api_keys_user_id_policy_rollback: policyRollbackResult,
  post_api_auth_api_keys_user_id_scopes: scopesUpdateAck,
  post_api_auth_claim_links: claimLinkResult,
  post_api_auth_logout: logoutResult,
  post_api_auth_member_actions_invoke: invokeMemberActionResult,
  post_api_auth_principals: principal,
  post_api_auth_public_routes: routeWriteAck,
  post_api_auth_roles: roleDefinition,
  post_api_auth_roles_name_grants: roleDefinition,
  post_api_auth_roles_name_rollback: roleDefinition,
  post_api_auth_scopes: scopeUrlAck,
  post_api_auth_validate_condition: conditionCheckResult,
  post_api_backup_import: backupImportResult,
  post_api_backup_publication_files: publicationFilesReport,
  post_api_checkpoints_sweep: checkpointSweepResult,
  post_api_clear_templates_cache: cacheClearResult,
  post_api_config_env: applyResponse,
  post_api_config_profiles_name_apply: profileApplyResponse,
  post_api_config_profiles_name_diff: profileDiff,
  post_api_config_profiles_name_rollback: profileWriteResult,
  post_api_config_reload: fleetReloadResponse,
  post_api_connections_connection_id_confirm_ask: connectionFlowView,
  post_api_connections_connection_id_list_tools: connectionView,
  post_api_connections_connection_id_reconnect: startConnectOutcome,
  post_api_connections_connection_id_share: connectionShareView,
  post_api_connections_connection_id_unshare: sharedRecordView,
  post_api_connections_oauth_complete: oAuthCompletionResult,
  post_api_connections_start: startConnectOutcome,
  post_api_connections_tokens_reencrypt: connectorReencryptResult,
  post_api_connectors: connectorView,
  post_api_connectors_connector_id_share: connectorView,
  post_api_connectors_connector_id_unshare: connectorView,
  post_api_connectors_discover: connectorDiscoveryView,
  post_api_conversations_route_name: conversationRouteCreateResult,
  post_api_conversations_route_name_events: conversationTurnAck,
  post_api_conversations_route_name_messages: conversationTurnAck,
  post_api_conversations_route_name_messages_message_id_reaction: messageReactionAck,
  post_api_conversations_route_name_share: sharedRecordView,
  post_api_conversations_route_name_thread_messages: threadMessageAck,
  post_api_conversations_route_name_unshare: sharedRecordView,
  post_api_delete_template: templateDeleteResult,
  post_api_delete_template_dir: templateDeleteResult,
  post_api_fleet_reload_config: fleetReloadResponse,
  post_api_hook_runs_id_retry: hookRunView,
  post_api_hooks: hookRegisterResult,
  post_api_hooks_name_share: sharedRecordView,
  post_api_hooks_name_unshare: sharedRecordView,
  post_api_hooks_trigger_links: triggerLinkCreated,
  post_api_hooks_trigger_links_name_share: sharedRecordView,
  post_api_hooks_trigger_links_name_unshare: sharedRecordView,
  post_api_interactions_callback_ticket: interactionCallbackAck,
  post_api_interactions_callback_ticket_react: interactionReactionAck,
  post_api_interactions_interaction_id_answer: interactionActionResult,
  post_api_interactions_interaction_id_cancel: interactionActionResult,
  post_api_interactions_interaction_id_react: interactionReactionResult,
  post_api_jq_library_files_key_share: sharedRecordView,
  post_api_jq_library_files_key_unshare: sharedRecordView,
  post_api_login_claim: claimExchangeResult,
  post_api_manifest_replace: applyResponse,
  post_api_marketplace_install: installResult,
  post_api_marketplace_install_preview: installPreview,
  post_api_marketplace_uninstall: uninstallResult,
  post_api_marketplace_update: installResult,
  post_api_marketplace_upgrade_all: upgradeAllResult,
  post_api_mcp_config: applyResponse,
  post_api_mcp_config_entries: applyResponse,
  post_api_mcp_config_secret_env: applyResponse,
  post_api_mcp_status_reload_failed: fleetResult,
  post_api_mcp_status_title_deregister: fleetResult,
  post_api_mcp_status_title_reload: fleetResult,
  post_api_media: mediaAccepted,
  post_api_media_formats_conversions: mediaConversion,
  post_api_media_formats_my_conversions: mediaConversion,
  post_api_model_call: modelCallAnswer,
  post_api_notifications: notifyResult,
  post_api_ownership_team_things_kind_name_disable: teamThingView,
  post_api_ownership_team_things_kind_name_enable: teamThingView,
  post_api_ownership_team_things_kind_name_transfer: transferredThingView,
  post_api_presets: presetCreateResult,
  post_api_presets_name_rename: presetRenameResult,
  post_api_presets_name_rollback: presetRollbackResult,
  post_api_presets_name_share: sharedRecordView,
  post_api_presets_name_unshare: sharedRecordView,
  post_api_presets_name_versions: presetVersionSaveResult,
  post_api_presets_name_versions_validate: presetValidateVerdict,
  post_api_presets_validate: presetValidateVerdict,
  post_api_publications: publicationView,
  post_api_publications_name_live: publicationView,
  post_api_publications_name_rename: publicationView,
  post_api_publications_name_share: publicationView,
  post_api_publications_name_unshare: publicationView,
  post_api_publications_name_versions: publishedVersionView,
  post_api_render_template: renderedTemplate,
  post_api_resources_get: resourceContent,
  post_api_run_tool: runAnswerResponse,
  post_api_runs_prune: runsPruneResult,
  post_api_sandbox_profiles: profileView,
  post_api_sandbox_profiles_name_share: sharedRecordView,
  post_api_sandbox_profiles_name_unshare: sharedRecordView,
  post_api_schedules: opaqueJson,
  post_api_schedules_schedule_name_share: sharedRecordView,
  post_api_schedules_schedule_name_unshare: sharedRecordView,
  post_api_sessions: sessionView,
  post_api_sessions_session_id_agent_version: sessionView,
  post_api_sessions_session_id_close: sessionView,
  post_api_sessions_session_id_fork: sessionView,
  post_api_sessions_session_id_input: inputAccepted,
  post_api_sessions_session_id_rewind: sessionView,
  post_api_sessions_session_id_stop: stopAccepted,
  post_api_setup: setupResult,
  post_api_state_pending_saves_id_retry: statePendingSaveRetried,
  post_api_state_retention_prune: pruneResult,
  post_api_state_templates_name_share: sharedRecordView,
  post_api_state_templates_name_unshare: sharedRecordView,
  post_api_states_name_attachments_template_check: attachCheck,
  post_api_states_name_records_search: stateSearchPage,
  post_api_states_name_records_target_kind_target_name_kind_key_deltas: applyResult,
  post_api_states_name_records_target_kind_target_name_kind_key_fold: foldReport,
  post_api_states_name_records_target_kind_target_name_kind_key_template_jq_program: templateJqApplyResult,
  post_api_states_name_records_validate: recordValidation,
  post_api_states_name_share: sharedRecordView,
  post_api_states_name_unshare: sharedRecordView,
  post_api_storage_resources: resourceStored,
  post_api_storage_resources_resource_id_share: sharedRecordView,
  post_api_storage_resources_resource_id_unshare: sharedRecordView,
  post_api_sub_mcp: subMcpRegistrationResult,
  post_api_template: templateEntry,
  post_api_tool_meta_folders: folderRecord,
  post_api_tool_meta_folders_folder_id_move: folderRecord,
  post_api_tool_meta_folders_folder_id_rename: folderRecord,
  post_api_tool_runs: runSubmitted,
  post_api_tools_config_entries: applyResponse,
  post_api_tools_name_extensions: applyResponse,
  post_api_tools_name_extensions_combos: toolExtensionCombosModified,
  post_api_tools_reload: fleetResult,
  post_api_tools_remove: fleetResult,
  post_api_upload_template: templateUploadResult,
  post_api_variables: variableView,
  post_api_variables_name_share: sharedRecordView,
  post_api_variables_name_unshare: sharedRecordView,
  put_api_agents_name_versions_version_tags: agentTemplateVersionTags,
  put_api_auth_api_keys_user_id: userUpdateAck,
  put_api_auth_principals_user_id: principal,
  put_api_auth_roles_name: roleDefinition,
  put_api_config_profiles_name: profileWriteResult,
  put_api_connections_connection_id_settings: connectionSettingsResponse,
  put_api_connections_connection_id_sub_services: patchSubServicesResponse,
  put_api_connectors_connector_id: connectorEditResult,
  put_api_connectors_connector_id_vendor_app: vendorAppView,
  put_api_conversation_configs_target_kind_target_name: conversationConfigSetResult,
  put_api_conversations_persons_person_id_locale: personLocaleSetResult,
  put_api_conversations_route_name_thread_mode: threadModeSetResult,
  put_api_hooks_topics_topic_verifier: topicVerifierView,
  put_api_jq_library_files: jqLibraryFilesResult,
  put_api_limits_person: personLimits,
  put_api_mcp_config_entries_title_settings: applyResponse,
  put_api_mcp_config_entries_title_tool_filter: applyResponse,
  put_api_media_formats_conversions_from_format_to_format_default: mediaConversion,
  put_api_media_formats_my_conversions_from_format_to_format_default: mediaConversion,
  put_api_media_formats_places_kind_name: conversionPlace,
  put_api_presets_name_versions_version_tags: presetVersionTagsResult,
  put_api_publications_name_settings: settingsWithRunsAs,
  put_api_sandbox_profiles_name: profileView,
  put_api_sessions_session_id_files_path: filePut,
  put_api_state_templates_name: stateTemplatePutResponse,
  put_api_states_name: stateDeclarationPutResponse,
  put_api_states_name_attachments_template: attachAck,
  put_api_states_name_records_target_kind_target_name_kind_key: stateRecord,
  put_api_variables_name: variableView,
} as const;
