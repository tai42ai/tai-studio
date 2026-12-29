import { ApiError } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { placedRefusal } from './custom-connector-refusal';
import { codeType, commandType, urlType } from './test-utils-custom-connector';

const NAMES = { name: 'acme', displayName: 'Acme' };

const refused = (text: string, body?: unknown, code?: string, status = 400) =>
  new ApiError(text, status, code, undefined, body);

describe('placedRefusal — a control of the server step', () => {
  it.each([
    ['connector name Acme must match ^[a-z][a-z0-9_]{0,31}$', 'name'],
    ['connector name a__b must not hold __ or end in _', 'name'],
    ['acme is taken by the preset acme', 'name'],
    ['connector tools cannot be renamed — held by:\n- a hook', 'name'],
    ['connector acme: url must be an https URL (http for a loopback host)', 'definition.url'],
    ['connector acme: headers must be texts by name', 'definition.headers'],
    ['connector acme: category x is not one of: dev', 'category'],
    ['connector acme: durations may not exceed 999,999,999 days', 'session_ttl_seconds'],
    ['connector acme: field name 1 must match ^[A-Za-z]+$', 'credential'],
    ["connector acme: a way's field keys must be unique", 'credential'],
    ['client_secret_basic needs a client secret', 'client_secret'],
    ['none takes no client secret', 'client_secret'],
    [
      "the sign-in service does not accept the authentication method 'none'; it lists: x",
      'token_endpoint_auth_method',
    ],
  ])('places %j', (text, control) => {
    const error = refused(text);
    expect(placedRefusal(error, urlType(), NAMES)).toEqual({ at: 'control', control, text, error });
  });

  it.each([
    ['name: Input should be a valid string', 'name'],
    [
      'display_name: Value error, display_name must be a single line with no control characters',
      'display_name',
    ],
    [
      'description: Value error, description must be a single line with no control characters',
      'description',
    ],
    ['category: Input should be a valid string', 'category'],
    ['sandbox_profile: Input should be a valid string', 'sandbox_profile'],
    ['runs_as: Input should be a valid string', 'runs_as'],
    ['session_ttl_seconds: Input should be greater than 0', 'session_ttl_seconds'],
    ['credential.fields: Value error, field Authorization is declared twice', 'credential'],
    ['credential.fields.1.label: String should have at least 1 character', 'credential'],
  ])('places the body check of %j by the path it opens with', (refusal, control) => {
    const text = `invalid connector: ${refusal}`;
    const error = refused(text);
    expect(placedRefusal(error, urlType(), NAMES)).toEqual({ at: 'control', control, text, error });
  });

  it('places a package that is not pinned at the packages', () => {
    const text = 'connector acme: package httpx must be pinned as name==version';
    expect(placedRefusal(refused(text), codeType(), NAMES)).toMatchObject({
      control: 'definition.packages',
      text,
    });
  });

  it('places a connector of several accounts at the field that names it', () => {
    const text = 'connections: Acme holds several accounts per person and cannot be used by code';
    expect(placedRefusal(refused(text), codeType(), NAMES)).toMatchObject({
      control: 'definition.connections',
      text,
    });
    expect(placedRefusal(refused(text), urlType(), NAMES)).toMatchObject({ at: 'form' });
  });

  it.each([
    ['connector mail is not yours or does not exist', 'definition.connections'],
    ['variable API_KEY is not yours or does not exist', 'definition.variables'],
    ['variable API_KEY is disabled', 'definition.variables'],
  ])(
    'places %j at the field of its kind, and with the form where there is none',
    (text, control) => {
      const error = refused(text);
      expect(placedRefusal(error, codeType(), NAMES)).toEqual({
        at: 'control',
        control,
        text,
        error,
      });
      expect(placedRefusal(error, urlType(), NAMES)).toEqual({ at: 'form', error });
    },
  );

  it('leaves the edited connector out of reach with the form', () => {
    const error = refused(
      'connector cc-1 is not yours or does not exist',
      undefined,
      undefined,
      404,
    );
    expect(placedRefusal(error, codeType(), NAMES)).toEqual({ at: 'form', error });
  });

  it('places a failed look-up at the address', () => {
    const failed = refused('no answer', undefined, 'connector-discovery-failed');
    expect(placedRefusal(failed, urlType(), NAMES)).toMatchObject({ control: 'definition.url' });
  });

  it.each([
    ['sandbox_profile', 'sandbox_profile small is not yours or does not exist'],
    ['sandbox_profile', 'sandbox profile small is disabled'],
    ['runs_as', 'not yours'],
  ])('places a refusal that names %s there, whatever its words: %j', (field, text) => {
    const error = refused(text, { error: text, field });
    for (const type of [codeType(), commandType()]) {
      expect(placedRefusal(error, type, NAMES)).toEqual({
        at: 'control',
        control: field,
        text,
        error,
      });
    }
  });
});

describe('placedRefusal — elsewhere', () => {
  it.each([
    'sharing with everyone is done signed in, not with a key',
    'Alice may not share with everyone',
    'principal u-bob does not exist',
  ])('leaves %j with the sharing', (text) => {
    expect(placedRefusal(refused(text), urlType(), NAMES)).toMatchObject({ at: 'sharing', text });
  });

  it('takes the cause out of a server that did not start', () => {
    const error = refused('Acme did not start: exit 1\nno module');
    expect(placedRefusal(error, commandType(), NAMES)).toEqual({
      at: 'start',
      text: 'Acme did not start:',
      cause: 'exit 1\nno module',
      error,
    });
  });

  it.each([
    'Failed to fetch',
    'invalid connector: Extra inputs are not permitted',
    'invalid connector: definition: Input should be a valid dictionary',
  ])('leaves %j with the form', (text) => {
    const error = refused(text);
    expect(placedRefusal(error, urlType(), NAMES)).toEqual({ at: 'form', error });
  });
});
