/**
 * Pure-unit coverage of the route form's in-form errors: the required-field blank checks
 * scoped to the selected variants, and the document-constraint errors with their field
 * display text (a blank callback URL carrying none).
 */
import type { LocalizedReplyText } from '@tai42/api-client';
import type { SchemaFormErrors } from '@tai42/studio-sdk';
import { describe, expect, it } from 'vitest';

import { requiredFieldErrors, routeFormErrors } from './route-form-errors';
import { formValueToBody, routeFormSchema, type RouteFormValue } from './route-schema';

describe('requiredFieldErrors', () => {
  it('flags the blank required identity fields on a create', () => {
    const errors = requiredFieldErrors({ initial_mode: 'agent', runs_as: '' }, false);
    expect(errors.route_name).toBe('A route name is required.');
  });

  it("leaves a blank execution key to the server's refusal", () => {
    expect(requiredFieldErrors({ initial_mode: 'agent', runs_as: '' }, false)).not.toHaveProperty(
      'runs_as',
    );
  });

  it('rejects a non-slug route name with the field text', () => {
    expect(routeFormErrors(routeFormSchema(), { route_name: 'Bad Name' }, false).route_name).toBe(
      'Use lowercase letters, digits and hyphens.',
    );
  });

  it('skips the route-name check on edit (the name is read-only)', () => {
    expect(requiredFieldErrors({ initial_mode: 'agent' }, true).route_name).toBeUndefined();
  });

  it('names the blank field per target kind and per door', () => {
    const toolChannel = requiredFieldErrors(
      {
        route_name: 'ok',
        runs_as: 'svc',
        target: { target_kind: 'tool', target_name: '  ' },
        delivery: { door: 'channel', channel: '', our_identity: '' },
      },
      false,
    );
    expect(toolChannel['target.target_name']).toBe('A tool is required.');
    expect(toolChannel['delivery.channel']).toBe('A channel is required.');
    expect(toolChannel['delivery.our_identity']).toBe('An identity is required.');

    const agentApi = requiredFieldErrors(
      {
        route_name: 'ok',
        runs_as: 'svc',
        target: { target_kind: 'agent', target_name: '' },
        delivery: { door: 'api', callback_url: '' },
      },
      false,
    );
    expect(agentApi['target.target_name']).toBe('An agent is required.');
  });

  it("asks for a connection on a connector's channel, and for an identity on any other", () => {
    const value: RouteFormValue = {
      route_name: 'ok',
      target: { target_kind: 'agent', target_name: 'assistant' },
      delivery: { door: 'channel', channel: 'chat' },
    };
    expect(routeFormErrors(routeFormSchema(), value, false, 'acme_chat')).toEqual({
      'delivery.connection_id': 'A connection is required.',
    });
    for (const none of [null, undefined]) {
      expect(routeFormErrors(routeFormSchema(), value, false, none)).toEqual({
        'delivery.our_identity': 'An identity is required.',
      });
    }
    const picked = {
      ...value,
      delivery: { ...value.delivery, connection_id: 'conn-1', our_identity: '+1' },
    };
    expect(routeFormErrors(routeFormSchema(), picked, false, 'acme_chat')).toEqual({});
  });

  it('asks for a session where the Session target has none picked', () => {
    const errors = requiredFieldErrors(
      { route_name: 'ok', runs_as: 'svc', target: { target_kind: 'session', target_name: '' } },
      false,
    );
    expect(errors['target.target_name']).toBe('A session is required.');
  });
});

describe('routeFormErrors', () => {
  const apiRoute = (callback_url: string): RouteFormValue => ({
    route_name: 'ok',
    runs_as: 'svc',
    target: { target_kind: 'agent', target_name: 'assistant' },
    delivery: { door: 'api', callback_url },
  });
  const callbackError = (callback_url: string): string | undefined =>
    routeFormErrors(routeFormSchema(), apiRoute(callback_url), false)['delivery.callback_url'];

  it('accepts a poll-only api route, with no callback URL', () => {
    expect(routeFormErrors(routeFormSchema(), apiRoute(''), false)).toEqual({});
    expect(formValueToBody(apiRoute(''))).toMatchObject({
      door: 'api:conversations-messages',
      callback_url: null,
    });
  });

  it('refuses a callback URL with a user name in-form, with the field text', () => {
    expect(callbackError('https://user@host')).toBe(
      'Must be an absolute https URL with no user name or password.',
    );
  });

  it('refuses a non-https or relative callback URL and passes an absolute https one', () => {
    const text = 'Must be an absolute https URL with no user name or password.';
    expect(callbackError('http://sink.example/cb')).toBe(text);
    expect(callbackError('sink.example/cb')).toBe(text);
    expect(callbackError('https://sink.example/cb')).toBeUndefined();
  });

  it('refuses a channel name carrying a colon in-form and passes a clean one', () => {
    const withChannel = (channel: string): string | undefined =>
      routeFormErrors(
        routeFormSchema(),
        {
          route_name: 'ok',
          runs_as: 'svc',
          target: { target_kind: 'agent', target_name: 'assistant' },
          delivery: { door: 'channel', channel, our_identity: '+1' },
        },
        false,
      )['delivery.channel'];
    expect(withChannel('whats:app')).toBe('Use a ":"-free channel name.');
    expect(withChannel('whatsapp')).toBeUndefined();
  });

  it('shows a reply text out of its bounds, a blank one included, as its field text', () => {
    const replyErrors = (texts: LocalizedReplyText): SchemaFormErrors =>
      routeFormErrors(
        routeFormSchema(),
        { ...apiRoute('https://sink.example/cb'), reply_texts: { error: texts } },
        false,
      );
    const refused = 'Enter the reply text (up to 2,000 characters).';
    expect(replyErrors({ en: 'x'.repeat(2001), de: 'Moment.' })).toEqual({
      'reply_texts.error.en': refused,
    });
    expect(replyErrors({ en: 'One moment.', de: '   ', fr: '' })).toEqual({
      'reply_texts.error.de': refused,
      'reply_texts.error.fr': refused,
    });
    expect(replyErrors({ en: { other: '', one: 'x'.repeat(2001), few: 'Few.' } })).toEqual({
      'reply_texts.error.en.other': refused,
      'reply_texts.error.en.one': refused,
    });
    expect(replyErrors({ en: 'One moment.', de: 'Moment.' })).toEqual({});
    expect(replyErrors({})).toEqual({});
  });

  it("shows an own setting out of its bounds under its field, and takes the typing indicator's 0", () => {
    const withSettings = (settings: Partial<RouteFormValue>): string[] =>
      Object.keys(routeFormErrors(routeFormSchema(), { ...apiRoute(''), ...settings }, false));
    for (const name of [
      'answer_retention_ttl_seconds',
      'sync_wait_max_seconds',
      'max_outbound_chunks',
      'pair_code_ttl_seconds',
      'owed_greeting_ttl_seconds',
    ] as const) {
      expect(withSettings({ [name]: 0 })).toEqual([name]);
      expect(withSettings({ [name]: 1 })).toEqual([]);
    }
    expect(withSettings({ working_signal_max_seconds: -1 })).toEqual([
      'working_signal_max_seconds',
    ]);
    expect(withSettings({ working_signal_max_seconds: 0 })).toEqual([]);
    expect(withSettings({ working_signal_max_seconds: 2.5 })).toEqual([]);
  });

  it('reads the route-name slug and the door rules from the contract document', () => {
    const props = routeFormSchema().properties;
    expect(props?.route_name?.pattern).toBe('^[a-z0-9-]+$');
    const [api, channel] = props?.delivery?.oneOf ?? [];
    expect(api?.required).toEqual(['door']);
    expect(channel?.required).toEqual(['door', 'channel']);
    // The channel name's rule is the channel door's, read without its `channel:` prefix.
    expect(channel?.properties?.channel?.pattern).toBe('^[^:]*[^:\\s][^:]*$');
    for (const name of [
      'turns_per_hour_override',
      'answer_retention_ttl_seconds',
      'sync_wait_max_seconds',
      'max_outbound_chunks',
      'pair_code_ttl_seconds',
      'owed_greeting_ttl_seconds',
    ]) {
      expect(props?.[name]).toMatchObject({ type: ['integer', 'null'], exclusiveMinimum: 0 });
    }
    expect(props?.working_signal_max_seconds).toMatchObject({
      type: ['number', 'null'],
      minimum: 0,
    });
  });

  it('refuses a turn rate of zero in the words of its bound', () => {
    const errors = (turns: number): SchemaFormErrors =>
      routeFormErrors(
        routeFormSchema(),
        { ...apiRoute('https://sink.example/cb'), turns_per_hour_override: turns },
        false,
      );
    expect(errors(0)).toEqual({ turns_per_hour_override: 'must be greater than 0' });
    expect(errors(1)).toEqual({});
  });

  it('returns no errors for a complete, valid value', () => {
    expect(
      requiredFieldErrors(
        {
          route_name: 'ok-1',
          runs_as: 'svc',
          target: { target_kind: 'tool', target_name: 'lookup' },
          delivery: { door: 'channel', channel: 'sms', our_identity: '+1' },
        },
        false,
      ),
    ).toEqual({});
  });
});
