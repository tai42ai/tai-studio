/**
 * The CLIENT-AUTHORED JSON Schema that drives the per-target conversation-config
 * form through the SDK's `SchemaForm`, plus the mappers between the form value and
 * the `TargetConversationConfig` wire body.
 *
 * There is no server schema for this body: the upsert door takes flat parameters,
 * so the form authors its own schema here, mirroring
 * `tai42_contract.conversations.TargetConversationConfig`. The config is a FLAT row
 * (no discriminated unions — unlike the route form), keyed by
 * `(target_kind, target_name)`. On the CREATE path the key is picked by the dialog's
 * `ConversationTargetFields`, outside this schema; on the EDIT path both key fields are pinned
 * read-only (`const`) here: the key IS the config's identity, so a re-key would target
 * a different config.
 *
 * `greeting_template` is a `str.format` template, NOT a jq expression, so it carries
 * NO `x-tai42-expression` — it renders as a plain text field. It may reference at
 * most the `{pairing_code}` placeholder (minted at greeting time); a blank template
 * means "no greeting" and is mapped to `null` on the wire (the server refuses a
 * blank string, `null` being the explicit spelling). The common placeholder mistake
 * is caught in-form by {@link requiredFieldErrors}; the full template grammar
 * (unbalanced braces, format specs) stays server-enforced and surfaces via
 * `ErrorState`.
 */
import {
  type ConversationTargetKind,
  schemas,
  type StateBinding,
  type TargetConversationConfig,
} from '@tai42/api-client';
import type { JsonSchema, SchemaFormErrors } from '@tai42/studio-sdk';

/** The one placeholder a greeting template may reference (minted at greeting time). */
const GREETING_PLACEHOLDER = 'pairing_code';

/**
 * The first `{...}` placeholder in a template that is NOT exactly `{pairing_code}`,
 * or `null` when every placeholder is supported. Escaped braces (`{{` / `}}`) are
 * stripped first so they never read as a placeholder edge. This mirrors the server's
 * most common refusal inline; residual grammar faults stay the server's authority.
 */
export function unsupportedGreetingPlaceholder(template: string): string | null {
  const stripped = template.replace(/\{\{|\}\}/g, '');
  const matches = stripped.match(/\{([^{}]*)\}/g) ?? [];
  for (const raw of matches) {
    const name = raw.slice(1, -1);
    if (name !== GREETING_PLACEHOLDER) return name;
  }
  return null;
}

/** The helper text of the create path's target picker. */
export const CONFIG_TARGET_DESCRIPTION =
  'The registered agent or tool this config presents — its stable identity. It cannot be changed later.';

/** The identity of a config to edit: its `(target_kind, target_name)` key. */
export interface ConfigKey {
  readonly target_kind: ConversationTargetKind;
  readonly target_name: string;
}

/**
 * The config form's schema. `fixedKey` pins the `(target_kind, target_name)` pair to
 * read-only const values for the edit path (the key IS the config's identity);
 * leaving it undefined leaves the key out, for the create path's target picker.
 */
export function configFormSchema(fixedKey?: ConfigKey): JsonSchema {
  return {
    type: 'object',
    ...(fixedKey === undefined
      ? {}
      : {
          required: ['target_kind', 'target_name'],
        }),
    properties: {
      ...(fixedKey === undefined
        ? {}
        : {
            target_kind: { const: fixedKey.target_kind, title: 'Target kind' },
            target_name: { const: fixedKey.target_name, title: 'Target name' },
          }),
      multichannel: {
        type: 'boolean',
        default: false,
        title: 'Multichannel',
        description:
          'Opt this target into person linking, so one participant reached across several channels is one conversation.',
      },
      greeting_template: {
        type: ['string', 'null'],
        title: 'Greeting template',
        description:
          'The first-contact greeting, sent when a participant first writes to this target with Multichannel on; it may reference the {pairing_code} placeholder and nothing else. Leave it blank for no greeting. With Multichannel off no greeting is sent.',
      },
    },
  };
}

/** The form's value shape — the mirror image of {@link configFormSchema}. */
export interface ConfigFormValue {
  target_kind?: ConversationTargetKind;
  target_name?: string;
  multichannel?: boolean;
  greeting_template?: string;
  // The conversation door's state binding, authored by the dialog's binding section
  // (outside the schema form); `null` is no binding.
  state_binding?: StateBinding | null;
}

/**
 * The blank create value. `target_kind` is seeded to the common `agent` case so its
 * select starts with a selection (the operator flips it for a tool); `multichannel`
 * carries its schema default off.
 */
export function blankConfigValue(): ConfigFormValue {
  return { target_kind: 'agent', multichannel: false };
}

/** Prefill the form from a stored config (the edit path). */
export function configToFormValue(config: TargetConversationConfig): ConfigFormValue {
  return {
    target_kind: config.target_kind,
    target_name: config.target_name,
    multichannel: config.multichannel,
    // The config type is the wire's input shape (defaults optional); the editor takes
    // the complete binding, so the stored one is parsed into it.
    state_binding:
      config.state_binding == null ? null : schemas.stateBinding.parse(config.state_binding),
    ...(config.greeting_template !== null ? { greeting_template: config.greeting_template } : {}),
  };
}

/**
 * Non-empty and value-shape checks the schema does not carry, as path-keyed errors the
 * form displays inline — the house style (see the route form's `requiredFieldErrors`).
 * On the create path the target is picked outside the schema, so its name is required
 * here (an edit pins the key read-only). The greeting's unsupported-placeholder check
 * mirrors the server's common refusal inline.
 */
export function requiredFieldErrors(value: ConfigFormValue, editing: boolean): SchemaFormErrors {
  const errors: Record<string, string> = {};

  // The `(target_kind, target_name)` key is picked only on create; on edit both are
  // read-only consts.
  if (!editing && (value.target_name ?? '').trim() === '') {
    errors.target_name = 'A target name is required.';
  }

  // A blank greeting is "no greeting" (mapped to null), never an error; but a
  // non-blank one may reference only {pairing_code}.
  const greeting = value.greeting_template ?? '';
  if (greeting.trim() !== '') {
    const bad = unsupportedGreetingPlaceholder(greeting);
    if (bad !== null) {
      errors.greeting_template = `The greeting may reference only {${GREETING_PLACEHOLDER}}, not {${bad}}.`;
    }
  }

  return errors;
}

/**
 * Flatten a validated form value into the wire body. Runs only AFTER
 * `validateAgainstSchema` and {@link requiredFieldErrors} have passed, so the key is
 * present; the `??`
 * fallbacks satisfy the type checker for the unreachable unset case. A blank greeting
 * is sent as `null` — the explicit "no greeting" the server accepts (it refuses a
 * blank string).
 */
export function formValueToBody(value: ConfigFormValue): TargetConversationConfig {
  const greeting = (value.greeting_template ?? '').trim();
  return {
    target_kind: value.target_kind ?? 'agent',
    target_name: value.target_name ?? '',
    multichannel: value.multichannel ?? false,
    greeting_template: greeting === '' ? null : greeting,
    // The upsert replaces the whole row, so the binding always rides the body; an
    // empty editor is `null` (no binding).
    state_binding: value.state_binding ?? null,
  };
}
