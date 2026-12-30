/**
 * Pure-unit coverage of the route form's schema builder and the value <-> wire-body
 * mappers: the create/edit schema shape, prefill from every route variant, the flat
 * body a form value flattens to (with the per-variant field exclusivity the contract
 * enforces), and the inline required-field guard.
 */
import { type JsonSchema, validateAgainstSchema } from '@tai42/studio-sdk';
import { describe, expect, it } from 'vitest';

import { API_VARIANT, CHANNEL_VARIANT, TEMPLATED_TEXT } from './route-document';
import { requiredFieldErrors } from './route-form-errors';
import {
  blankRouteValue,
  formValueToBody,
  routeFormSchema,
  type RouteFormValue,
  routeSettingsSchema,
  routeToFormValue,
} from './route-schema';
import { makeRoute } from './test-utils';

/** A catalogue with every member the form authors unset. */
const NO_REPLY_TEXTS = {
  error: null,
  unavailable: null,
  slow_down: null,
  pairing_code: null,
  pairing_code_invalid: null,
  pairing_code_own_conversation: null,
  pairing_linked: null,
  pairing_unlinked: null,
  pairing_not_linked: null,
  pairing_link_unavailable: null,
  pairing_unlink_unavailable: null,
  rejected_unsupported_type: null,
  rejected_too_large: null,
  rejected_could_not_receive: null,
  rejected_unreadable: null,
  rejected_choice_unavailable: null,
};

const DOOR_EXPR_FIELDS = [
  'start_expr',
  'reply_expr',
  'cancel_expr',
  'resume_expr',
  'extras_expr',
] as const;

/** The form schema's `target` variant of one kind. */
function targetVariant(kind: 'agent' | 'tool' | 'session'): JsonSchema | undefined {
  return routeFormSchema().properties?.target?.oneOf?.find(
    (variant) => variant.properties?.target_kind?.const === kind,
  );
}

describe('routeFormSchema', () => {
  it('makes route_name an editable string on create', () => {
    const props = routeFormSchema().properties;
    expect(props?.route_name).toMatchObject({ type: 'string', title: 'Route name' });
  });

  it('pins route_name to a read-only const on edit', () => {
    const props = routeFormSchema('chat').properties;
    expect(props?.route_name).toMatchObject({ const: 'chat', title: 'Route name' });
  });

  it('carries the five door-contract jq annotations on the tool variant', () => {
    const tool = targetVariant('tool');
    for (const field of DOOR_EXPR_FIELDS) {
      expect(tool?.properties?.[field]?.['x-tai42-expression']).toMatchObject({ language: 'jq' });
    }
  });

  it.each(['agent', 'session'] as const)(
    'names a(n) %s target by its kind and its name, with its start and reply programs',
    (kind) => {
      const variant = targetVariant(kind);
      expect(Object.keys(variant?.properties ?? {})).toEqual([
        'target_kind',
        'target_name',
        'start_expr',
        'reply_expr',
      ]);
      expect(variant?.properties?.start_expr).toMatchObject({
        title: 'Start expression',
        description:
          "jq over the message payload building the session's input {text, attachments, unseen}; null starts no turn",
        'x-tai42-expression': API_VARIANT.properties.start_expr['x-tai42-expression'],
      });
      expect(variant?.properties?.reply_expr).toMatchObject({
        title: 'Reply expression',
        description:
          'jq over each final message {text, structured} building the reply parts; null sends nothing',
      });
    },
  );

  it('declares $parked on the four door jqs and $turn/$asks/$parked on reply', () => {
    const tool = targetVariant('tool');
    const variableNames = (field: string): string[] => {
      const annotation = tool?.properties?.[field]?.['x-tai42-expression'] as
        { readonly variables?: readonly { readonly name: string }[] } | undefined;
      return (annotation?.variables ?? []).map((variable) => variable.name);
    };
    for (const field of ['start_expr', 'cancel_expr', 'resume_expr', 'extras_expr']) {
      expect(variableNames(field)).toEqual(['parked']);
    }
    expect(variableNames('reply_expr')).toEqual(['turn', 'asks', 'parked']);
  });

  it("draws each jq field as the contract's templated text, with the contract's own annotation", () => {
    const tool = targetVariant('tool');
    expect(routeFormSchema().$defs?.TemplatedText).toBe(TEMPLATED_TEXT);
    for (const contract of [API_VARIANT, CHANNEL_VARIANT]) {
      for (const field of DOOR_EXPR_FIELDS) {
        expect(tool?.properties?.[field]).toMatchObject({
          anyOf: contract.properties[field].anyOf,
          'x-tai42-expression': contract.properties[field]['x-tai42-expression'],
        });
      }
    }
  });

  it('accepts a fully-populated tool + channel value under its own schema', () => {
    const value: RouteFormValue = {
      route_name: 'events',
      target: {
        target_kind: 'tool',
        target_name: 'lookup',
        start_expr: { content: '.' },
        reply_expr: { content: '.' },
      },
      delivery: { door: 'channel', channel: 'whatsapp', our_identity: '+1' },
      runs_as: 'svc',
      initial_mode: 'agent',
    };
    expect(validateAgainstSchema(routeFormSchema(), value)).toEqual({});
  });
});

describe('blankRouteValue', () => {
  it('seeds only the defaulted mode, leaving the variant pickers unselected', () => {
    expect(blankRouteValue()).toEqual({ initial_mode: 'agent' });
  });
});

describe('routeToFormValue', () => {
  it('prefills a tool + api route, keeping the set expressions and override', () => {
    const value = routeToFormValue(
      makeRoute({
        route_name: 'acct',
        door: 'api:conversations-messages',
        our_identity: null,
        callback_url: 'https://x/y',
        target_kind: 'tool',
        target_name: 'lookup',
        retry: 'not_known',
        start_expr: { content: '.message' },
        reply_expr: { content: '.result' },
        initial_mode: 'manual',
        turns_per_hour_override: 30,
        reply_texts: {
          ...NO_REPLY_TEXTS,
          error: { en: 'sorry', de: 'Entschuldigung' },
          slow_down: { en: 'One moment.' },
        },
      }),
    );
    expect(value).toEqual({
      route_name: 'acct',
      runs_as: 'svc-chat',
      initial_mode: 'manual',
      overlap: { running: 'continue', deliver: 'one', settle_seconds: 0 },
      turns_per_hour_override: 30,
      reply_texts: {
        error: { en: 'sorry', de: 'Entschuldigung' },
        slow_down: { en: 'One moment.' },
      },
      target: {
        target_kind: 'tool',
        target_name: 'lookup',
        retry: 'not_known',
        start_expr: { content: '.message' },
        reply_expr: { content: '.result' },
      },
      delivery: { door: 'api', callback_url: 'https://x/y' },
    });
  });

  it('prefills an agent + channel route, dropping the null expressions and override', () => {
    const value = routeToFormValue(
      makeRoute({
        target_kind: 'agent',
        target_name: 'assistant',
        start_expr: null,
        reply_expr: null,
        door: 'channel:sms',
        our_identity: '+1555',
        turns_per_hour_override: null,
        reply_texts: null,
      }),
    );
    expect(value.target).toEqual({
      target_kind: 'agent',
      target_name: 'assistant',
      retry: 'never_reached',
    });
    expect(value.delivery).toEqual({ door: 'channel', channel: 'sms', our_identity: '+1555' });
    expect(value.turns_per_hour_override).toBeUndefined();
    expect(value.reply_texts).toBeUndefined();
  });
});

describe("a channel route's connection", () => {
  it('sends the connection a stored route names, and not the identity it gives', () => {
    const value = routeToFormValue(
      makeRoute({
        door: 'channel:sms',
        our_identity: '+1555',
        connection_id: 'conn-1',
        connection: { connection_id: 'conn-1', account_identity: '+1555', refusal: null },
      }),
    );
    expect(value.delivery).toEqual({
      door: 'channel',
      channel: 'sms',
      our_identity: '+1555',
      connection_id: 'conn-1',
    });
    const body = formValueToBody(value);
    expect(body).toMatchObject({ door: 'channel:sms', connection_id: 'conn-1' });
    expect(body).not.toHaveProperty('our_identity');
  });

  it('sends the identity alone where the route names no connection', () => {
    const body = formValueToBody(routeToFormValue(makeRoute({ our_identity: '+1555' })));
    expect(body).toMatchObject({ our_identity: '+1555' });
    expect(body).not.toHaveProperty('connection_id');
  });
});

describe('stored door expressions', () => {
  it('round-trips a stored-template expression and its kwargs through an edit unchanged', () => {
    const stored = { id: 'route-start', kwargs: { greeting: 'hi' } };
    const inline = { content: '.result', kwargs: { limit: 3 } };
    const route = makeRoute({
      target_kind: 'tool',
      target_name: 'lookup',
      start_expr: stored,
      reply_expr: inline,
      cancel_expr: null,
    });

    const body = formValueToBody(routeToFormValue(route));

    expect(body.start_expr).toEqual(stored);
    expect(body.reply_expr).toEqual(inline);
    expect(body.cancel_expr).toBeNull();
  });

  it.each(['agent', 'session'] as const)(
    "keeps the start and reply programs of a route at a(n) %s through an edit's save",
    (kind) => {
      const start = { content: '{ text: .message.text }' };
      const reply = { id: 'route-reply' };
      const route = makeRoute({
        target_kind: kind,
        target_name: kind === 'agent' ? 'assistant' : 's-1',
        start_expr: start,
        reply_expr: reply,
      });

      const body = formValueToBody(routeToFormValue(route));

      expect(body.start_expr).toEqual(start);
      expect(body.reply_expr).toEqual(reply);
    },
  );
});

describe('formValueToBody', () => {
  it('flattens a tool + channel value, carrying the door jqs and nulling the api-only field', () => {
    const body = formValueToBody({
      route_name: 'events',
      target: {
        target_kind: 'tool',
        target_name: 'lookup',
        start_expr: { content: '.a' },
        reply_expr: { content: '.b' },
        cancel_expr: { content: '$parked[].id' },
      },
      delivery: { door: 'channel', channel: 'whatsapp', our_identity: '+1' },
      runs_as: 'svc',
      initial_mode: 'agent',
      turns_per_hour_override: 12,
      reply_texts: {
        error: { en: 'oops', de: 'hoppla' },
        pairing_code: { en: 'Your code: {pairing_code}' },
        slow_down: {},
      },
    });
    expect(body).toEqual({
      route_name: 'events',
      door: 'channel:whatsapp',
      target_kind: 'tool',
      target_name: 'lookup',
      start_expr: { content: '.a' },
      reply_expr: { content: '.b' },
      cancel_expr: { content: '$parked[].id' },
      resume_expr: null,
      extras_expr: null,
      initial_mode: 'agent',
      runs_as: 'svc',
      our_identity: '+1',
      callback_url: null,
      turns_per_hour_override: 12,
      answer_retention_ttl_seconds: null,
      sync_wait_max_seconds: null,
      working_signal_max_seconds: null,
      max_outbound_chunks: null,
      pair_code_ttl_seconds: null,
      owed_greeting_ttl_seconds: null,
      reply_texts: {
        error: { en: 'oops', de: 'hoppla' },
        pairing_code: { en: 'Your code: {pairing_code}' },
      },
      locale: null,
    });
  });

  it('sends an agent target its start and reply programs, and none of the parked-run three', () => {
    const body = formValueToBody({
      route_name: 'acct',
      target: {
        target_kind: 'agent',
        target_name: 'assistant',
        start_expr: { content: '{ q: .message }' },
        reply_expr: { id: 'route-reply' },
        cancel_expr: { content: '$parked[].id' },
        resume_expr: { content: '[]' },
        extras_expr: { content: '{}' },
      },
      delivery: { door: 'api', callback_url: 'https://x/y' },
      runs_as: 'svc',
      initial_mode: 'manual',
    });
    expect(body).toMatchObject({
      target_kind: 'agent',
      target_name: 'assistant',
      start_expr: { content: '{ q: .message }' },
      reply_expr: { id: 'route-reply' },
      cancel_expr: null,
      resume_expr: null,
      extras_expr: null,
      door: 'api:conversations-messages',
      callback_url: 'https://x/y',
      our_identity: null,
      turns_per_hour_override: null,
      reply_texts: null,
    });
  });

  it('falls back safely on an entirely empty value (unreachable post-validation)', () => {
    const body = formValueToBody({});
    expect(body).toEqual({
      route_name: '',
      door: 'api:conversations-messages',
      target_kind: 'agent',
      target_name: '',
      start_expr: null,
      reply_expr: null,
      cancel_expr: null,
      resume_expr: null,
      extras_expr: null,
      initial_mode: 'agent',
      our_identity: null,
      callback_url: null,
      turns_per_hour_override: null,
      answer_retention_ttl_seconds: null,
      sync_wait_max_seconds: null,
      working_signal_max_seconds: null,
      max_outbound_chunks: null,
      pair_code_ttl_seconds: null,
      owed_greeting_ttl_seconds: null,
      reply_texts: null,
      locale: null,
    });
  });
});

describe('overlap policy', () => {
  it('inserts the overlap group after delivery and before runs_as', () => {
    const keys = Object.keys(routeFormSchema().properties ?? {});
    expect(keys.indexOf('overlap')).toBe(keys.indexOf('delivery') + 1);
    expect(keys.indexOf('overlap')).toBe(keys.indexOf('runs_as') - 1);
  });

  it('is a plain-object group titled Overlap with no required fields', () => {
    const overlap = routeFormSchema().properties?.overlap;
    expect(overlap).toMatchObject({ type: 'object', title: 'Overlap' });
    expect(overlap?.description).toMatch(/Leave every field blank for the defaults/);
    expect(overlap?.required).toBeUndefined();
  });

  it('orders running, deliver, settle_seconds with their enums and bounds', () => {
    const overlap = routeFormSchema().properties?.overlap;
    expect(Object.keys(overlap?.properties ?? {})).toEqual([
      'running',
      'deliver',
      'settle_seconds',
    ]);
    expect(overlap?.properties?.running).toMatchObject({
      enum: ['continue', 'cancel'],
      title: 'Running turn',
    });
    expect(overlap?.properties?.deliver).toMatchObject({ enum: ['one', 'all'], title: 'Deliver' });
    expect(overlap?.properties?.settle_seconds).toMatchObject({
      type: ['integer', 'null'],
      minimum: 0,
      maximum: 30,
      title: 'Settle window (seconds)',
    });
  });

  it('validates a partially-filled overlap group with no spurious required errors', () => {
    const value: RouteFormValue = {
      route_name: 'events',
      target: { target_kind: 'agent', target_name: 'assistant' },
      delivery: { door: 'channel', channel: 'whatsapp', our_identity: '+1' },
      runs_as: 'svc',
      overlap: { running: 'cancel' },
    };
    expect(validateAgainstSchema(routeFormSchema(), value)).toEqual({});
  });

  it('copies the stored policy in on prefill', () => {
    const value = routeToFormValue(
      makeRoute({ overlap: { running: 'cancel', deliver: 'all', settle_seconds: 5 } }),
    );
    expect(value.overlap).toEqual({ running: 'cancel', deliver: 'all', settle_seconds: 5 });
  });

  it('omits overlap from the body when the operator set nothing', () => {
    const body = formValueToBody({
      route_name: 'acct',
      target: { target_kind: 'agent', target_name: 'assistant' },
      delivery: { door: 'api', callback_url: 'https://x/y' },
      runs_as: 'svc',
    });
    expect('overlap' in body).toBe(false);
  });

  it('sends only the keys the operator set, never a null policy field', () => {
    const body = formValueToBody({
      route_name: 'acct',
      target: { target_kind: 'agent', target_name: 'assistant' },
      delivery: { door: 'api', callback_url: 'https://x/y' },
      runs_as: 'svc',
      overlap: { deliver: 'all' },
    });
    expect(body.overlap).toEqual({ deliver: 'all' });
  });

  it('carries a full policy through the body', () => {
    const body = formValueToBody({
      route_name: 'acct',
      target: { target_kind: 'agent', target_name: 'assistant' },
      delivery: { door: 'api', callback_url: 'https://x/y' },
      runs_as: 'svc',
      overlap: { running: 'cancel', deliver: 'all', settle_seconds: 5 },
    });
    expect(body.overlap).toEqual({ running: 'cancel', deliver: 'all', settle_seconds: 5 });
  });

  const settleError = (overlap: RouteFormValue['overlap']): string | undefined =>
    requiredFieldErrors(
      {
        route_name: 'ok',
        runs_as: 'svc',
        target: { target_kind: 'agent', target_name: 'assistant' },
        delivery: { door: 'channel', channel: 'sms', our_identity: '+1' },
        overlap,
      },
      false,
    )['overlap.settle_seconds'];

  it('refuses a settle window under continue + one', () => {
    expect(settleError({ settle_seconds: 5 })).toBe(
      'A settle window needs Deliver set to all or Running turn set to cancel.',
    );
    expect(settleError({ running: 'continue', deliver: 'one', settle_seconds: 5 })).toBe(
      'A settle window needs Deliver set to all or Running turn set to cancel.',
    );
  });

  it('allows a settle window once deliver is all or running is cancel', () => {
    expect(settleError({ deliver: 'all', settle_seconds: 5 })).toBeUndefined();
    expect(settleError({ running: 'cancel', settle_seconds: 5 })).toBeUndefined();
  });

  it('allows a zero (or unset) settle window under any combination', () => {
    expect(settleError({ settle_seconds: 0 })).toBeUndefined();
    expect(settleError({ running: 'continue', deliver: 'one' })).toBeUndefined();
    expect(settleError(undefined)).toBeUndefined();
  });
});

describe('reply texts', () => {
  const apiRoute = (callback_url: string): RouteFormValue => ({
    route_name: 'ok',
    runs_as: 'svc',
    target: { target_kind: 'agent', target_name: 'assistant' },
    delivery: { door: 'api', callback_url },
  });

  it('groups one optional map per member the form authors, its texts under the document bounds', () => {
    const group = routeFormSchema().properties?.reply_texts;
    expect(group).toMatchObject({ type: 'object', title: 'Reply texts' });
    expect(group?.required).toBeUndefined();
    expect(Object.keys(group?.properties ?? {}).sort()).toEqual(Object.keys(NO_REPLY_TEXTS).sort());
    for (const field of Object.values(group?.properties ?? {})) {
      expect(field).toMatchObject({
        type: 'object',
        propertyNames: { examples: ['de'] },
        additionalProperties: {
          type: 'string',
          minLength: 1,
          maxLength: 2000,
          pattern: '\\S',
          control: 'textarea',
        },
      });
      expect(field.title).toEqual(expect.any(String));
      expect(field.description).toEqual(expect.any(String));
    }
  });

  it("names the pairing-code reply's two tokens", () => {
    const field = routeFormSchema().properties?.reply_texts?.properties?.pairing_code;
    expect(field?.description).toContain('{pairing_code}');
    expect(field?.description).toContain('{expires_at}');
  });

  it("words the reply to a person's own code after the refused code's", () => {
    const members = routeFormSchema().properties?.reply_texts?.properties ?? {};
    const names = Object.keys(members);
    expect(names[names.indexOf('pairing_code_invalid') + 1]).toBe('pairing_code_own_conversation');
    expect(members.pairing_code_own_conversation).toMatchObject({
      title: 'Own code',
      description: 'Sent when a pairing code is sent back in the conversation it was minted for.',
    });
  });

  it("places the group last, after the route's own settings", () => {
    const keys = Object.keys(routeFormSchema().properties ?? {});
    expect(keys.at(-1)).toBe('reply_texts');
  });

  it('sends a catalogue whose replies hold no text as null, never an empty object', () => {
    const body = formValueToBody({
      ...apiRoute('https://sink.example/cb'),
      reply_texts: { error: {}, slow_down: {} },
    });
    expect(body.reply_texts).toBeNull();
  });

  it('carries a stored member the form does not draw through an edit unchanged', () => {
    const stored = {
      ...NO_REPLY_TEXTS,
      unavailable: { en: 'Back on Monday.' },
      error: { en: 'Sorry.', de: 'Entschuldigung.' },
    };
    const value = routeToFormValue(makeRoute({ reply_texts: stored }));
    expect(value.reply_texts).toEqual({
      unavailable: { en: 'Back on Monday.' },
      error: { en: 'Sorry.', de: 'Entschuldigung.' },
    });
    expect(formValueToBody(value).reply_texts).toEqual({
      unavailable: { en: 'Back on Monday.' },
      error: { en: 'Sorry.', de: 'Entschuldigung.' },
    });
  });

  it('round-trips a stored catalogue through the form unchanged', () => {
    const stored = {
      ...NO_REPLY_TEXTS,
      unavailable: null,
      pairing_linked: { en: 'Linked.' },
      rejected_too_large: { en: 'Too big.', 'pt-BR': 'Grande demais.' },
    };
    const value = routeToFormValue(makeRoute({ reply_texts: stored }));
    expect(formValueToBody(value).reply_texts).toEqual({
      pairing_linked: { en: 'Linked.' },
      rejected_too_large: { en: 'Too big.', 'pt-BR': 'Grande demais.' },
    });
  });
});

describe("the route's own settings", () => {
  const OWN = {
    answer_retention_ttl_seconds: 86400,
    sync_wait_max_seconds: 20,
    working_signal_max_seconds: 0,
    max_outbound_chunks: 3,
    pair_code_ttl_seconds: 600,
    owed_greeting_ttl_seconds: 120,
  };

  it.each([
    ['channel', {}],
    ['api', { door: 'api:conversations-messages', our_identity: null }],
  ] as const)(
    "prefills a(n) %s route's own values and sends them back, the 0 among them",
    (_, door) => {
      const value = routeToFormValue(makeRoute({ ...door, ...OWN }));
      expect(value).toMatchObject(OWN);
      expect(formValueToBody(value)).toMatchObject(OWN);
    },
  );

  it('leaves an unset value blank and sends it as null', () => {
    const value = routeToFormValue(makeRoute());
    for (const name of Object.keys(OWN)) expect(value).not.toHaveProperty(name);
    expect(formValueToBody(value)).toMatchObject(
      Object.fromEntries(Object.keys(OWN).map((name) => [name, null])),
    );
  });

  it('draws each as the validation schema holds it, titled and described', () => {
    const drawn = routeSettingsSchema('agent').properties;
    const held = routeFormSchema().properties;
    for (const name of Object.keys(OWN)) expect(drawn?.[name]).toEqual(held?.[name]);
    expect(drawn?.answer_retention_ttl_seconds).toMatchObject({
      title: 'Answer retention (seconds)',
      description:
        'How long a finished answer record of this route is kept, or blank for the global value.',
    });
    expect(drawn?.working_signal_max_seconds).toMatchObject({
      title: 'Typing indicator limit (seconds)',
      description:
        'The longest stretch the typing indicator is shown on this route while a reply is prepared; 0 turns it off. Blank uses the global value.',
    });
  });
});

describe('routeSettingsSchema', () => {
  it('holds the route-level settings alone while no target kind is picked', () => {
    expect(Object.keys(routeSettingsSchema(undefined).properties ?? {})).toEqual([
      'overlap',
      'initial_mode',
      'turns_per_hour_override',
      'answer_retention_ttl_seconds',
      'sync_wait_max_seconds',
      'working_signal_max_seconds',
      'max_outbound_chunks',
      'pair_code_ttl_seconds',
      'owed_greeting_ttl_seconds',
      'reply_texts',
    ]);
  });

  it.each(['agent', 'session'] as const)(
    'groups the start and reply programs of a(n) %s target as "Expressions", first',
    (kind) => {
      const schema = routeSettingsSchema(kind);
      expect(Object.keys(schema.properties ?? {})[0]).toBe('target');
      const target = schema.properties?.target;
      expect(target?.title).toBe('Expressions');
      expect(target?.properties).toEqual({
        start_expr: targetVariant(kind)?.properties?.start_expr,
        reply_expr: targetVariant(kind)?.properties?.reply_expr,
      });
    },
  );

  it('groups the five jq fields of a tool target as "Expressions", first', () => {
    const schema = routeSettingsSchema('tool');
    expect(Object.keys(schema.properties ?? {})).toEqual([
      'target',
      'overlap',
      'initial_mode',
      'turns_per_hour_override',
      'answer_retention_ttl_seconds',
      'sync_wait_max_seconds',
      'working_signal_max_seconds',
      'max_outbound_chunks',
      'pair_code_ttl_seconds',
      'owed_greeting_ttl_seconds',
      'reply_texts',
    ]);
    const target = schema.properties?.target;
    expect(target?.title).toBe('Expressions');
    expect(Object.keys(target?.properties ?? {})).toEqual(DOOR_EXPR_FIELDS);
  });

  it('draws each jq field as the validation schema holds it', () => {
    const drawn = routeSettingsSchema('tool').properties?.target?.properties;
    for (const field of DOOR_EXPR_FIELDS) {
      expect(drawn?.[field]).toEqual(targetVariant('tool')?.properties?.[field]);
    }
  });

  it('holds none of the fields the dialog authors itself', () => {
    const keys = Object.keys(routeSettingsSchema('agent').properties ?? {});
    for (const authored of ['route_name', 'delivery', 'runs_as']) {
      expect(keys).not.toContain(authored);
    }
    const target = routeSettingsSchema('tool').properties?.target?.properties ?? {};
    expect(Object.keys(target)).not.toContain('target_name');
  });
});

describe('the retry choice of a route', () => {
  const stored = makeRoute({ target_kind: 'tool', target_name: 'lookup', retry: 'never' });

  it("carries a stored tool route's choice through an edit", () => {
    expect(formValueToBody(routeToFormValue(stored)).retry).toBe('never');
  });

  it('leaves it out once the route is moved to an agent', () => {
    const value = routeToFormValue(stored);
    const moved = { ...value, target: { ...value.target, target_kind: 'agent' as const } };
    expect(formValueToBody(moved)).not.toHaveProperty('retry');
  });
});
