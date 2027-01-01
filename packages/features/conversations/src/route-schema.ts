/**
 * The route form is built from the contract's published `ConversationRouteCreate`
 * document; the grouping into target/delivery is UI-only. The form's JSON Schema drives
 * the SDK's `SchemaForm`, and two mappers convert between the form's (nested) value and the
 * flat `ConversationRouteCreate` wire body.
 *
 * The document's own constraints — the route-name slug, each door's delivery fields (an
 * `api` door's optional absolute-https `callback_url`; a `channel:<channel>` door's
 * `:`-free channel name and its account), the bounds
 * of the route's own settings and of the overlap policy — are read from it, so the SDK validator
 * refuses what the server refuses, in-form (`route-form-errors` shows those errors). The two discriminated unions keep an invalid
 * target-kind/door combination unauthorable:
 *   - `target` is discriminated on `target_kind`: every kind carries the start and reply
 *     programs (`start_expr`, `reply_expr`), each with its kind's text; the three parked-run
 *     programs (`cancel_expr`, `resume_expr`, `extras_expr`) belong to the `tool` variant
 *     alone.
 *   - `delivery` is discriminated on `door`: an `api` door carries an optional
 *     `callback_url` (blank is a poll-only route); a `channel` door carries `channel` and
 *     its account: a `connection_id`, or an `our_identity` where the channel has no connector.
 *
 * Each jq field is the document's own property: a templated text (inline jq, or the id
 * of a stored template, plus its render kwargs) carrying the document's
 * `x-tai42-expression` annotation. The SDK's `SchemaForm` draws a templated-text field
 * for it, whose inline editor is the visual jq editor when the host's ambient
 * `ExpressionFieldContext` is wired (it is, app-wide) and whose stored source lists the
 * templates of the ambient `TemplatedTextCatalogContext`. The value is the templated
 * text itself, carried from a stored route to the wire body unchanged. The feature
 * builds NO seam of its own.
 */
import {
  API_ROUTE_DOOR,
  type ApiConversationRouteCreate,
  CHANNEL_DOOR_PREFIX,
  type ChannelConversationRouteCreate,
  channelDoor,
  type ConversationMode,
  type ConversationRouteCreate,
  type ConversationRouteView,
  type ConversionLine,
  doorChannel,
  isChannelRoute,
  type ReplyTexts,
  type RetryLevel,
  type TemplatedText,
} from '@tai42/api-client';
import { type JsonSchema, RUNS_AS_LABEL, runsAsDescription } from '@tai42/studio-sdk';

import {
  API_VARIANT,
  CHANNEL_VARIANT,
  documentConstraints,
  OVERLAP_POLICY,
  TEMPLATED_TEXT,
} from './route-document';
import {
  ownSettingsBody,
  ownSettingsProperties,
  type OwnSettingsValue,
  ownSettingsValue,
} from './route-own-settings';
import { replyTextsBody } from './route-reply-texts';

/** Whether a text field is unset or whitespace-only. */
export function isBlank(candidate: string | undefined): boolean {
  return (candidate ?? '').trim() === '';
}

/** The route-name field's create-path description. */
export const ROUTE_NAME_DESCRIPTION =
  'A ":"-free slug (lowercase letters, digits, hyphens) — the route\'s stable identity. It cannot be changed later.';

/** The callback-URL field's description. */
export const CALLBACK_URL_DESCRIPTION =
  'Optional. The absolute https URL the signed answer callback is delivered to. Leave blank for a poll-only route.';

/** The `route_name` property — a free slug on create, fixed (read-only) on edit. */
function routeNameProperty(fixed: string | undefined): JsonSchema {
  if (fixed !== undefined) {
    return { const: fixed, title: 'Route name' };
  }
  return {
    ...documentConstraints(API_VARIANT.properties.route_name),
    title: 'Route name',
    description: ROUTE_NAME_DESCRIPTION,
  };
}

/** The five door-contract jq fields, in the order the form draws them. */
const DOOR_EXPR_KEYS = [
  'start_expr',
  'reply_expr',
  'cancel_expr',
  'resume_expr',
  'extras_expr',
] as const;

type DoorExprKey = (typeof DOOR_EXPR_KEYS)[number];

/** The programs every target kind carries; the rest of the five are a tool's alone. */
type SessionExprKey = 'start_expr' | 'reply_expr';

/** Each jq field's heading and helper text on a tool target. */
const DOOR_EXPR_TEXT: Readonly<Record<DoorExprKey, readonly [string, string]>> = {
  start_expr: [
    'Start expression',
    "Optional jq mapping the inbound turn to the tool's keyword arguments; blank uses { message, sender }.",
  ],
  reply_expr: [
    'Reply expression',
    'Optional jq mapping the run result to the reply; blank passes a null / string / parts result straight through. Reads $turn, $asks and $parked.',
  ],
  cancel_expr: [
    'Cancel expression',
    'Optional jq over the inbound turn naming the parked interactions to cancel; reads $parked.',
  ],
  resume_expr: [
    'Resume expression',
    'Optional jq over the inbound turn naming the parked interactions to resume with an answer or to take; reads $parked.',
  ],
  extras_expr: [
    'Extras expression',
    'Optional jq over the inbound turn building the extras mapping handed to the started run; reads $parked.',
  ],
};

/** The start and reply fields' heading and helper text on an agent or a session target. */
const SESSION_EXPR_TEXT: Readonly<Record<SessionExprKey, readonly [string, string]>> = {
  start_expr: [
    'Start expression',
    "jq over the message payload building the session's input {text, attachments, unseen}; null starts no turn",
  ],
  reply_expr: [
    'Reply expression',
    'jq over each final message {text, structured} building the reply parts; null sends nothing',
  ],
};

/** The `$defs` a schema holding the jq fields carries, so their `$ref` resolves. */
const DOOR_EXPR_DEFS = { TemplatedText: TEMPLATED_TEXT } as const;

/**
 * One jq field: the document's property (an optional templated text, with the document's
 * `x-tai42-expression` annotation naming what `.` is and the variables it reads) under
 * the form's heading and helper text. Both door variants carry the same property.
 */
function doorExprProperty(key: DoorExprKey, title: string, description: string): JsonSchema {
  const property = API_VARIANT.properties[key];
  return {
    anyOf: property.anyOf,
    title,
    description,
    'x-tai42-expression': property['x-tai42-expression'],
  };
}

/** The start and reply programs an agent or a session target carries. */
function sessionJqProperties(): Record<SessionExprKey, JsonSchema> {
  return {
    start_expr: doorExprProperty('start_expr', ...SESSION_EXPR_TEXT.start_expr),
    reply_expr: doorExprProperty('reply_expr', ...SESSION_EXPR_TEXT.reply_expr),
  };
}

/** The jq fields a target of `kind` carries: a tool's five, another kind's start and reply. */
function targetJqProperties(kind: RouteTargetKind): Record<string, JsonSchema> {
  return kind === 'tool' ? doorContractJqProperties() : sessionJqProperties();
}

/** The five door-contract jq fields a tool target carries. */
function doorContractJqProperties(): Record<DoorExprKey, JsonSchema> {
  return {
    start_expr: doorExprProperty('start_expr', ...DOOR_EXPR_TEXT.start_expr),
    reply_expr: doorExprProperty('reply_expr', ...DOOR_EXPR_TEXT.reply_expr),
    cancel_expr: doorExprProperty('cancel_expr', ...DOOR_EXPR_TEXT.cancel_expr),
    resume_expr: doorExprProperty('resume_expr', ...DOOR_EXPR_TEXT.resume_expr),
    extras_expr: doorExprProperty('extras_expr', ...DOOR_EXPR_TEXT.extras_expr),
  };
}

/** The `agent`-kind branch of the discriminated `target` union. */
function targetAgentVariant(): JsonSchema {
  return {
    title: 'Agent',
    type: 'object',
    required: ['target_kind', 'target_name'],
    properties: {
      target_kind: { const: 'agent', title: 'Target kind' },
      target_name: {
        type: 'string',
        title: 'Agent name',
        description: 'A registered agent the turn runs as a threaded conversation.',
      },
      ...sessionJqProperties(),
    },
  };
}

/** The `tool`-kind branch of the discriminated `target` union. */
function targetToolVariant(): JsonSchema {
  return {
    title: 'Tool',
    type: 'object',
    required: ['target_kind', 'target_name'],
    properties: {
      target_kind: { const: 'tool', title: 'Target kind' },
      target_name: {
        type: 'string',
        title: 'Tool name',
        description: 'A registered tool dispatched statelessly per message.',
      },
      ...doorContractJqProperties(),
    },
  };
}

/** The `session`-kind branch of the discriminated `target` union. */
function targetSessionVariant(): JsonSchema {
  return {
    title: 'Session',
    type: 'object',
    required: ['target_kind', 'target_name'],
    properties: {
      target_kind: { const: 'session', title: 'Target kind' },
      target_name: { type: 'string', title: 'Session', description: 'One of your open sessions.' },
      ...sessionJqProperties(),
    },
  };
}

/** The `target` field: a union discriminated on `target_kind` (agent, tool or session). */
function targetSchema(): JsonSchema {
  return {
    title: 'Target',
    description: 'What an inbound turn on this route runs.',
    discriminator: { propertyName: 'target_kind' },
    oneOf: [targetAgentVariant(), targetToolVariant(), targetSessionVariant()],
  };
}

/** The `api`-door branch of the discriminated `delivery` union. */
function deliveryApiVariant(): JsonSchema {
  return {
    title: 'API',
    type: 'object',
    required: deliveryRequired(API_VARIANT.required),
    properties: {
      door: { const: 'api', title: 'Door' },
      callback_url: {
        ...documentConstraints(API_VARIANT.properties.callback_url),
        title: 'Callback URL',
        description: CALLBACK_URL_DESCRIPTION,
      },
    },
  };
}

/** The delivery fields among a door variant's required fields. */
function deliveryRequired(required: readonly string[]): string[] {
  return required.filter((field) => DELIVERY_FIELDS.has(field));
}

/** The fields the `delivery` group holds; the rest of a variant is the route's own. */
const DELIVERY_FIELDS = new Set(['door', 'callback_url', 'our_identity', 'connection_id']);

/**
 * The channel name's constraints: the channel door's own pattern, read without its
 * `channel:` prefix, since the form picks the channel and the door is named from it.
 */
function channelNameConstraints(): JsonSchema {
  const door = documentConstraints(CHANNEL_VARIANT.properties.door);
  const pattern = door.pattern?.replace(`^${CHANNEL_DOOR_PREFIX}`, '^');
  return { type: 'string', ...(pattern !== undefined ? { pattern } : {}) };
}

/** The `channel`-door branch of the discriminated `delivery` union. */
function deliveryChannelVariant(): JsonSchema {
  return {
    title: 'Channel',
    type: 'object',
    required: [...deliveryRequired(CHANNEL_VARIANT.required), 'channel'],
    properties: {
      door: { const: 'channel', title: 'Door' },
      channel: {
        ...channelNameConstraints(),
        title: 'Channel',
        description: 'The registry channel name (":"-free) the medium adapter delivers through.',
      },
      our_identity: {
        ...documentConstraints(CHANNEL_VARIANT.properties.our_identity),
        title: 'Our identity',
        description: 'The medium address this route is texted at.',
      },
      connection_id: {
        ...documentConstraints(CHANNEL_VARIANT.properties.connection_id),
        title: 'Connection',
        description: 'The connection of the account this route answers from.',
      },
    },
  };
}

/** The `delivery` field: a union discriminated on `door` (api vs channel). */
function deliverySchema(): JsonSchema {
  return {
    title: 'Door',
    description: "How a turn's answer is delivered back.",
    discriminator: { propertyName: 'door' },
    oneOf: [deliveryApiVariant(), deliveryChannelVariant()],
  };
}

/**
 * The `overlap` property — the route's overlap policy: what happens to a running
 * turn and the newer participant messages that arrive while it runs. A nested plain
 * object (rendered as a labelled group, not a union), every field optional: an unset
 * field, or an unset whole object, is the server default (`continue` / `one` / `0`).
 */
function overlapProperty(): JsonSchema {
  return {
    title: 'Overlap',
    type: 'object',
    description:
      'What happens when a message arrives while an earlier one on the same thread is still being answered. Leave every field blank for the defaults: the running turn continues, each message is delivered on its own, and there is no settle window.',
    properties: {
      running: {
        ...documentConstraints(OVERLAP_POLICY.properties.running),
        title: 'Running turn',
        description:
          'Whether a turn already in progress continues or is cancelled when a newer message arrives.',
      },
      deliver: {
        ...documentConstraints(OVERLAP_POLICY.properties.deliver),
        title: 'Deliver',
        description:
          'Whether the next turn answers one message at a time or carries every message that arrived while the previous turn ran.',
      },
      settle_seconds: {
        ...documentConstraints(OVERLAP_POLICY.properties.settle_seconds),
        type: ['integer', 'null'],
        title: 'Settle window (seconds)',
        description:
          'How long the next turn waits for further messages before it starts, 0 to 30. Needs Deliver set to all or Running turn set to cancel.',
      },
    },
  };
}

/** The `runs_as` property — the key a turn runs as. */
function runsAsProperty(): JsonSchema {
  return { type: 'string', title: RUNS_AS_LABEL, description: runsAsDescription('route') };
}

/** The `initial_mode` property — the thread control mode when none is overridden. */
function initialModeProperty(): JsonSchema {
  return {
    type: 'string',
    enum: ['agent', 'manual'],
    default: 'agent',
    title: 'Initial mode',
    description:
      'The thread control mode when none is overridden: agent runs the turn, manual suppresses it for an operator to answer.',
  };
}

/**
 * The route form's schema. `fixedRouteName` pins `route_name` to a read-only value
 * for the edit path (the name IS the route's identity and its URL key, so a rename
 * would target a different route); leaving it undefined renders the editable slug
 * input for the create path.
 */
export function routeFormSchema(fixedRouteName?: string): JsonSchema {
  return {
    $defs: DOOR_EXPR_DEFS,
    type: 'object',
    required: ['route_name', 'target', 'delivery'],
    properties: {
      route_name: routeNameProperty(fixedRouteName),
      target: targetSchema(),
      delivery: deliverySchema(),
      overlap: overlapProperty(),
      runs_as: runsAsProperty(),
      initial_mode: initialModeProperty(),
      ...ownSettingsProperties(),
    },
  };
}

/**
 * The part of the route form a `SchemaForm` renders: once a target kind is picked, its jq
 * fields (grouped under `target` as "Expressions": a tool's five, another kind's start and
 * reply, each with its kind's text), then the overlap
 * policy, the initial mode and the route's own settings. The route name,
 * the target kind and name, the door and its delivery fields, the execution key and the
 * reply texts are
 * authored by the dialog's own fields; `routeFormSchema` stays the whole value's
 * validation schema.
 */
export function routeSettingsSchema(targetKind: RouteTargetKind | undefined): JsonSchema {
  return {
    $defs: DOOR_EXPR_DEFS,
    type: 'object',
    properties: {
      ...(targetKind !== undefined
        ? {
            target: {
              type: 'object',
              title: 'Expressions',
              properties: targetJqProperties(targetKind),
            },
          }
        : {}),
      overlap: overlapProperty(),
      initial_mode: initialModeProperty(),
      ...ownSettingsProperties(),
    },
  };
}

/** A route's target kind: an agent, a tool or a session. */
export type RouteTargetKind = ConversationRouteView['target_kind'];

/** The form's (nested) value shape — the mirror image of {@link routeFormSchema}. */
export interface RouteFormValue extends OwnSettingsValue {
  route_name?: string;
  // Absent when access control is off: the route then runs as the deployment.
  runs_as?: string;
  initial_mode?: ConversationMode;
  // The route's own texts by reply code; a code just added holds none yet.
  reply_texts?: ReplyTexts;
  // The route locale the platform keys, not authored by this form; carried through an
  // edit so an upsert never drops one set elsewhere.
  locale?: string | null;
  // The route's conversion lines, not authored by this form; absent on a new route.
  conversions?: readonly ConversionLine[];
  overlap?: {
    running?: 'continue' | 'cancel';
    deliver?: 'one' | 'all';
    settle_seconds?: number;
  };
  target?: {
    target_kind?: RouteTargetKind;
    target_name?: string;
    // A tool target's retry choice, kept while another kind is picked.
    retry?: RetryLevel;
    // The target's jq fields, each inline jq or a stored template; an unset field is absent.
    // Every kind carries the start and reply; the other three are a tool's. All five stay in
    // the value while another kind is picked, so picking the tool kind again shows them.
    start_expr?: TemplatedText;
    reply_expr?: TemplatedText;
    cancel_expr?: TemplatedText;
    resume_expr?: TemplatedText;
    extras_expr?: TemplatedText;
  };
  delivery?: {
    door?: 'api' | 'channel';
    callback_url?: string;
    channel?: string;
    // The address the route answers as: typed, or the account identity of `connection_id`.
    our_identity?: string;
    connection_id?: string;
  };
}

/** The blank create value: only the defaulted `initial_mode` is seeded; the target
 * and door variant pickers start unselected so the operator makes an explicit choice. */
export function blankRouteValue(): RouteFormValue {
  return { initial_mode: 'agent' };
}

/** The target sub-value prefilled from a stored route: its kind/name, its retry choice and each
 * set door jq as the route stores it (inline or a stored template, with its kwargs). */
function routeTargetValue(route: ConversationRouteView): NonNullable<RouteFormValue['target']> {
  const target: NonNullable<RouteFormValue['target']> = {
    target_kind: route.target_kind,
    target_name: route.target_name,
    retry: route.retry,
  };
  for (const key of DOOR_EXPR_KEYS) {
    const expr = route[key];
    if (expr !== null) target[key] = expr;
  }
  return target;
}

/** Prefill the form from a stored route (the edit path). */
export function routeToFormValue(route: ConversationRouteView): RouteFormValue {
  return {
    route_name: route.route_name,
    ...(route.runs_as !== null ? { runs_as: route.runs_as } : {}),
    initial_mode: route.initial_mode,
    // The platform always returns the resolved policy on a route read; copy it in so
    // the group shows the stored values and an edit round-trips them unchanged.
    overlap: {
      running: route.overlap.running,
      deliver: route.overlap.deliver,
      settle_seconds: route.overlap.settle_seconds,
    },
    ...(route.locale !== null ? { locale: route.locale } : {}),
    conversions: route.conversions,
    ...ownSettingsValue(route),
    ...(route.reply_texts !== null ? { reply_texts: route.reply_texts } : {}),
    target: routeTargetValue(route),
    delivery: isChannelRoute(route)
      ? {
          door: 'channel',
          channel: doorChannel(route.door) ?? '',
          our_identity: route.our_identity,
          ...(route.connection_id !== null ? { connection_id: route.connection_id } : {}),
        }
      : { door: 'api', callback_url: route.callback_url ?? '' },
  };
}

/** The target-kind/name fields plus the five door-contract jq expressions. An unset
 * expression rides the wire as `null`, as do the three parked-run programs of a target that
 * is no tool; a tool target's retry choice rides only once one is made. */
function targetBodyFields(
  target: NonNullable<RouteFormValue['target']>,
): Pick<
  ConversationRouteCreate,
  | 'target_kind'
  | 'target_name'
  | 'retry'
  | 'start_expr'
  | 'reply_expr'
  | 'cancel_expr'
  | 'resume_expr'
  | 'extras_expr'
> {
  const parked: Pick<typeof target, Exclude<DoorExprKey, SessionExprKey>> = target.target_kind ===
  'tool'
    ? target
    : {};
  return {
    target_kind: target.target_kind ?? 'agent',
    target_name: target.target_name ?? '',
    ...(target.target_kind === 'tool' && target.retry !== undefined ? { retry: target.retry } : {}),
    start_expr: target.start_expr ?? null,
    reply_expr: target.reply_expr ?? null,
    cancel_expr: parked.cancel_expr ?? null,
    resume_expr: parked.resume_expr ?? null,
    extras_expr: parked.extras_expr ?? null,
  };
}

/** The flat scalar tail — the route-level fields with no target/delivery variant fork. */
function scalarBodyFields(
  value: RouteFormValue,
): Pick<
  ConversationRouteCreate,
  | 'route_name'
  | 'initial_mode'
  | 'runs_as'
  | 'reply_texts'
  | 'locale'
  | 'conversions'
  | keyof OwnSettingsValue
> {
  return {
    route_name: value.route_name ?? '',
    initial_mode: value.initial_mode ?? 'agent',
    ...(value.runs_as !== undefined ? { runs_as: value.runs_as } : {}),
    ...ownSettingsBody(value),
    reply_texts: replyTextsBody(value.reply_texts ?? {}),
    // Carried through unchanged — the form does not author the locale, and the upsert
    // replaces the whole row, so echoing it back keeps one set elsewhere.
    locale: value.locale ?? null,
    // Carried through unchanged, as the locale is.
    ...(value.conversions !== undefined ? { conversions: [...value.conversions] } : {}),
  };
}

/**
 * The overlap-policy body: only the keys the operator actually set, and the whole
 * `overlap` object omitted when none is — the contract defaults each field, so an
 * absent policy IS the default policy. A policy field is never sent as `null`.
 */
function overlapBodyFields(
  value: RouteFormValue,
): Pick<ConversationRouteCreate, 'overlap'> | Record<string, never> {
  const overlap = value.overlap ?? {};
  const body: NonNullable<ConversationRouteCreate['overlap']> = {};
  if (overlap.running !== undefined) body.running = overlap.running;
  if (overlap.deliver !== undefined) body.deliver = overlap.deliver;
  if (overlap.settle_seconds !== undefined) body.settle_seconds = overlap.settle_seconds;
  return Object.keys(body).length > 0 ? { overlap: body } : {};
}

/**
 * Flatten a validated form value into the flat wire body. Runs only AFTER the form's
 * errors are clear, so the required fields are present; the `??` fallbacks satisfy the
 * type checker for the unreachable unset case. The body is the door's variant of the
 * route-create union: an `api` route carries its callback URL (blank is a poll-only
 * route, sent as `null`) and a `channel` route its `channel:<channel>` door and its account:
 * the connection where the value names one, which gives the identity, else the identity.
 */
export function formValueToBody(value: RouteFormValue): ConversationRouteCreate {
  const delivery = value.delivery ?? {};
  const shared = {
    ...scalarBodyFields(value),
    ...targetBodyFields(value.target ?? {}),
    ...overlapBodyFields(value),
  };
  if (delivery.door === 'channel') {
    const channelRoute: ChannelConversationRouteCreate = {
      ...shared,
      door: channelDoor(delivery.channel ?? ''),
      ...(delivery.connection_id !== undefined
        ? { connection_id: delivery.connection_id }
        : { our_identity: delivery.our_identity ?? '' }),
      callback_url: null,
    };
    return channelRoute;
  }
  const apiRoute: ApiConversationRouteCreate = {
    ...shared,
    door: API_ROUTE_DOOR,
    callback_url: isBlank(delivery.callback_url) ? null : (delivery.callback_url ?? null),
    our_identity: null,
  };
  return apiRoute;
}
