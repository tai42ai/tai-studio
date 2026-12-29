/**
 * The route form's in-form errors: the document's own constraints, each shown with its
 * field's display text, then the blank checks of the required text fields and the
 * overlap policy's cross-field rule. The form shows them inline and submits only when
 * none remain; the execution key is the server's to refuse.
 */
import {
  type JsonSchema,
  type SchemaFormErrors,
  TARGET_NAME_REQUIRED,
  validateAgainstSchema,
} from '@tai42/studio-sdk';

import { isBlank, type RouteFormValue } from './route-schema';

/** The form path of the API door's callback URL. */
const CALLBACK_URL_PATH = 'delivery.callback_url';

const IDENTITY_REQUIRED = 'An identity is required.';

/**
 * The display text a field shows when its value breaks the document's constraint, in
 * place of the SDK validator's generic message ("must match the required pattern").
 */
const FIELD_TEXT: Readonly<Record<string, string>> = {
  route_name: 'Use lowercase letters, digits and hyphens.',
  [CALLBACK_URL_PATH]: 'Must be an absolute https URL with no user name or password.',
  'delivery.channel': 'Use a ":"-free channel name.',
  'delivery.our_identity': IDENTITY_REQUIRED,
};

/** The path prefix of every reply text: `reply_texts.<member>.<language tag>`. */
const REPLY_TEXT_PATHS = 'reply_texts.';

/** The display text of the field at `path`, or `undefined` for the validator's own message. */
function fieldText(path: string): string | undefined {
  return path.startsWith(REPLY_TEXT_PATHS)
    ? 'Enter the reply text (up to 2,000 characters).'
    : FIELD_TEXT[path];
}

/**
 * The SDK validator's errors over the document-derived schema, each shown with its field's
 * display text; a blank callback URL is a poll-only route and carries no error.
 */
function constraintErrors(schema: JsonSchema, value: RouteFormValue): SchemaFormErrors {
  const errors: Record<string, string> = {};
  for (const [path, message] of Object.entries(validateAgainstSchema(schema, value))) {
    if (path === CALLBACK_URL_PATH && isBlank(value.delivery?.callback_url)) continue;
    errors[path] = fieldText(path) ?? message;
  }
  return errors;
}

/**
 * Every in-form error of a route value: the document's constraints, then the blank checks
 * of the required text fields and the overlap cross-field rule. `connectorId` is the picked
 * channel's connector, absent where it has none or is not known.
 */
export function routeFormErrors(
  schema: JsonSchema,
  value: RouteFormValue,
  editing: boolean,
  connectorId?: string | null,
): SchemaFormErrors {
  return {
    ...constraintErrors(schema, value),
    ...requiredFieldErrors(value, editing, connectorId),
  };
}

/** The create-only route-name blank check (edit pins it read-only). */
function routeNameError(value: RouteFormValue, editing: boolean): Record<string, string> {
  if (editing) return {};
  return isBlank(value.route_name) ? { route_name: 'A route name is required.' } : {};
}

/** The target-name blank check, scoped to the selected target variant. */
function targetNameError(target: NonNullable<RouteFormValue['target']>): Record<string, string> {
  if (target.target_kind === undefined || !isBlank(target.target_name)) return {};
  return { 'target.target_name': TARGET_NAME_REQUIRED[target.target_kind] };
}

/**
 * The channel-door blank checks: a channel and its account are required, the account a
 * connection where the channel names a connector and an identity where it does not.
 */
function deliveryErrors(
  delivery: NonNullable<RouteFormValue['delivery']>,
  connectorId: string | null | undefined,
): Record<string, string> {
  if (delivery.door !== 'channel') return {};
  const errors: Record<string, string> = {};
  if (isBlank(delivery.channel)) errors['delivery.channel'] = 'A channel is required.';
  if (typeof connectorId === 'string') {
    if (isBlank(delivery.connection_id)) {
      errors['delivery.connection_id'] = 'A connection is required.';
    }
  } else if (isBlank(delivery.our_identity)) {
    errors['delivery.our_identity'] = IDENTITY_REQUIRED;
  }
  return errors;
}

/**
 * The overlap cross-field rule, mirroring the contract's `OverlapPolicy` validator:
 * a positive settle window is only meaningful with `deliver: all` or `running:
 * cancel`; with `continue` + `one` it would delay every turn for nothing and the
 * server refuses it. Keyed under the settle field so the message shows inline there.
 * The 0..30 integer bounds stay the schema's (and the server's) authority.
 */
function overlapError(overlap: NonNullable<RouteFormValue['overlap']>): Record<string, string> {
  const settle = overlap.settle_seconds;
  if (settle === undefined || settle <= 0) return {};
  if (overlap.deliver === 'all' || overlap.running === 'cancel') return {};
  return {
    'overlap.settle_seconds':
      'A settle window needs Deliver set to all or Running turn set to cancel.',
  };
}

/**
 * Blank checks for the required text fields, as path-keyed errors `SchemaForm` displays
 * inline — the house style (see the hooks `RegisterHookForm`). The SDK's
 * `validateAgainstSchema` catches a MISSING required field, but a required string kept as
 * `""` reads as "present" there; these fill that gap so a blank field is caught in-form,
 * not only by the server's 400. Scoped to the active variant (an unselected variant is the
 * schema's own required-union error, not a field error here).
 */
export function requiredFieldErrors(
  value: RouteFormValue,
  editing: boolean,
  connectorId?: string | null,
): SchemaFormErrors {
  return {
    ...routeNameError(value, editing),
    ...targetNameError(value.target ?? {}),
    ...deliveryErrors(value.delivery ?? {}, connectorId),
    ...overlapError(value.overlap ?? {}),
  };
}
