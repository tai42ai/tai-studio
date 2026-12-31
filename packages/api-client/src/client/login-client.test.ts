/**
 * Transport-level tests for the login-methods client methods: the public
 * `getLoginMethods` union parse (and its loud rejection of an unknown method
 * shape), `submitLoginForm`'s flat POST body + relative-`/api/` path guard + the
 * 401/4xx → `ApiLoginFailedError` mapping (vs 5xx rethrown as `ApiError`),
 * `exchangeSsoCode`'s `{ code }` body, the app sign-in request's three calls, and
 * `getAuthCapabilities`. A fake `fetch`
 * records each request and returns a canned body.
 */
import { describe, expect, it, vi } from 'vitest';

import {
  type ApiConfig,
  ApiError,
  ApiLoginFailedError,
  ApiSchemaError,
  ApiSetupFailedError,
} from '../index';
import { createApiClient, isSafeApiPath } from './index';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface Captured {
  url: string;
  method: string;
  body: unknown;
  hasAuthHeader: boolean;
}

function urlString(url: RequestInfo | URL): string {
  if (typeof url === 'string') return url;
  if (url instanceof URL) return url.href;
  return url.url;
}

function harness(responder: () => Response, token: string | null = 'k') {
  const captured: Captured[] = [];
  const fetchImpl = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    captured.push({
      url: urlString(url),
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      hasAuthHeader: headers.has('x-api-key'),
    });
    return Promise.resolve(responder());
  });
  const config: ApiConfig = { getToken: () => token, fetch: fetchImpl };
  return { client: createApiClient(config), captured };
}

describe('isSafeApiPath', () => {
  it('accepts relative /api/ paths and rejects everything else', () => {
    expect(isSafeApiPath('/api/login/password')).toBe(true);
    expect(isSafeApiPath('/api/')).toBe(true);
    expect(isSafeApiPath('/other/x')).toBe(false);
    expect(isSafeApiPath('//evil.test/api/x')).toBe(false);
    expect(isSafeApiPath('https://evil.test/api/x')).toBe(false);
    expect(isSafeApiPath('api/login')).toBe(false);
  });
});

describe('getLoginMethods client transport', () => {
  it('GETs /api/login/methods and parses the form|button union', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({
        data: {
          needs_setup: false,
          claim_fragment_key: 'claim',
          methods: [
            {
              shape: 'form',
              id: 'password',
              title: 'Sign in',
              fields: [{ name: 'email', label: 'Email', secret: false }],
              submit_path: '/api/login/password',
            },
            { shape: 'button', id: 'sso', label: 'Continue', href: '/api/login/sso/start' },
          ],
        },
      }),
    );
    const out = await client.getLoginMethods();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/login/methods');
    expect(out.methods).toHaveLength(2);
    // The `form` method's `purpose` defaults to 'login' when the payload omits it.
    expect(out.methods[0]).toMatchObject({ shape: 'form', purpose: 'login' });
    // A false `needs_setup` and an absent `setup_login` (read as null) parse.
    expect(out.needs_setup).toBe(false);
    expect(out.setup_login).toBeNull();
  });

  it('carries needs_setup:true and the setup_login kinds through', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: {
          needs_setup: true,
          claim_fragment_key: 'claim',
          methods: [],
          setup_login: { kinds: ['password', 'invite'] },
        },
      }),
    );
    const out = await client.getLoginMethods();
    expect(out.needs_setup).toBe(true);
    expect(out.setup_login).toEqual({ kinds: ['password', 'invite'] });
  });

  it('is public: unauthenticated (no token) carries no auth header', async () => {
    const { client, captured } = harness(
      () =>
        jsonResponse({ data: { methods: [], needs_setup: false, claim_fragment_key: 'claim' } }),
      null,
    );
    await client.getLoginMethods();
    expect(captured[0]?.hasAuthHeader).toBe(false);
  });

  it('REJECTS an unknown method shape as an ApiSchemaError (contract drift, not a soft skip)', async () => {
    const { client } = harness(() =>
      jsonResponse({ data: { needs_setup: false, methods: [{ shape: 'magic-link', id: 'x' }] } }),
    );
    await expect(client.getLoginMethods()).rejects.toBeInstanceOf(ApiSchemaError);
  });
});

describe('submitLoginForm client transport', () => {
  it('POSTs the field values as a FLAT body and parses the login result', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { token: 'tai-sess-1', user_id: 'u1' } }),
    );
    const out = await client.submitLoginForm('/api/login/password', {
      email: 'a@b.co',
      password: 'pw',
    });
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/login/password');
    expect(captured[0]?.body).toEqual({ email: 'a@b.co', password: 'pw' });
    expect(out).toEqual({ token: 'tai-sess-1', user_id: 'u1' });
  });

  it('maps a transport 401 to a generic ApiLoginFailedError (not an ApiUnauthorizedError)', async () => {
    const { client } = harness(() => jsonResponse({ error: 'nope' }, 401));
    const error = await client
      .submitLoginForm('/api/login/password', { password: 'x' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiLoginFailedError);
    expect((error as ApiLoginFailedError).status).toBe(401);
    expect((error as ApiLoginFailedError).message).toBe('Sign-in failed — check your credentials.');
  });

  it('carries a 429 rate-limit message through as an ApiLoginFailedError', async () => {
    const { client } = harness(() =>
      jsonResponse({ error: 'Too many attempts — try again in 15 minutes' }, 429),
    );
    const error = await client
      .submitLoginForm('/api/login/password', { password: 'x' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiLoginFailedError);
    expect((error as ApiLoginFailedError).message).toBe(
      'Too many attempts — try again in 15 minutes',
    );
  });

  it('rethrows a 500 UNCHANGED (ApiError, the loud generic-failure branch)', async () => {
    const { client } = harness(() => jsonResponse({ error: 'boom' }, 500));
    const error = await client
      .submitLoginForm('/api/login/password', { password: 'x' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).not.toBeInstanceOf(ApiLoginFailedError);
    expect((error as ApiError).status).toBe(500);
  });

  it('throws a programming Error (never a login failure) on an off-origin submit_path', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { token: 't', user_id: 'u' } }),
    );
    await expect(client.submitLoginForm('https://evil.test/api/x', {})).rejects.toBeInstanceOf(
      Error,
    );
    await expect(client.submitLoginForm('https://evil.test/api/x', {})).rejects.not.toBeInstanceOf(
      ApiLoginFailedError,
    );
    await expect(client.submitLoginForm('//evil.test/api/x', {})).rejects.toBeInstanceOf(Error);
    // The guard fires before any request leaves the client.
    expect(captured).toHaveLength(0);
  });
});

describe('exchangeSsoCode client transport', () => {
  it('POSTs { code } to the exchange route and parses the token', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { token: 'tai-sess-2', user_id: 'u2' } }),
    );
    const out = await client.exchangeSsoCode('abc');
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/login/sso/exchange');
    expect(captured[0]?.body).toEqual({ code: 'abc' });
    expect(out).toEqual({ token: 'tai-sess-2', user_id: 'u2' });
  });

  it('maps an expired/reused code (400) to an ApiLoginFailedError', async () => {
    const { client } = harness(() => jsonResponse({ error: 'code expired' }, 400));
    const error = await client.exchangeSsoCode('stale').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiLoginFailedError);
    expect((error as ApiLoginFailedError).status).toBe(400);
  });
});

describe('app sign-in request client transport', () => {
  const request = {
    client_name: 'Acme Editor',
    redirect_host: 'localhost:4000',
    resource: 'https://studio.example/mcp',
  };
  type Client = ReturnType<typeof harness>['client'];
  const calls: [string, string, string, unknown, (client: Client) => Promise<unknown>][] = [
    ['reads', 'GET', '', request, (client) => client.getSignInRequest('req/1')],
    [
      'approves',
      'POST',
      '/approve',
      { redirect_to: 'http://localhost:4000/callback?code=c' },
      (client) => client.approveSignInRequest('req/1'),
    ],
    [
      'denies',
      'POST',
      '/deny',
      { redirect_to: 'http://localhost:4000/callback?error=access_denied' },
      (client) => client.denySignInRequest('req/1'),
    ],
  ];

  it.each(calls)('%s the request on its route', async (_name, method, suffix, data, call) => {
    const { client, captured } = harness(() => jsonResponse({ data }));
    expect(await call(client)).toEqual(data);
    expect(captured).toEqual([
      {
        url: `/api/login/oauth/request/req%2F1${suffix}`,
        method,
        body: undefined,
        hasAuthHeader: true,
      },
    ]);
  });

  it.each(calls)('%s: an answer of another shape is refused', async (...row) => {
    const { client } = harness(() => jsonResponse({ data: { client_name: 5 } }));
    await expect(row[4](client)).rejects.toBeInstanceOf(ApiSchemaError);
  });

  it.each(
    calls.flatMap(([name, , , , call]) =>
      [404, 403, 503].map((status) => [name, status, call] as const),
    ),
  )('%s: a %i passes as the ApiError with its message', async (_name, status, call) => {
    const { client } = harness(() => jsonResponse({ error: 'the reason' }, status));
    const error = await call(client).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).not.toBeInstanceOf(ApiLoginFailedError);
    expect((error as ApiError).status).toBe(status);
    expect((error as ApiError).message).toBe('the reason');
  });
});

describe('submitSetup client transport', () => {
  const okResult = {
    owner_user_id: 'usr-owner',
    key_user_id: 'usr-owner-key',
    api_key: 'sk-owner-1',
    key_fingerprint: 'kf-owner-1',
    login_attached: true,
    invite_token: null,
    login_path: null,
  };

  it('POSTs the setup body to /api/setup, carries no auth header, and parses the once-shown key', async () => {
    const { client, captured } = harness(() => jsonResponse({ data: okResult }), null);
    const body = {
      setup_token: 'tok',
      owner_display_name: 'Owner',
      login: { kind: 'password' as const, email: 'a@b.co', password: 'a-strong-pass' },
    };
    const out = await client.submitSetup(body);
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.url).toBe('/api/setup');
    expect(captured[0]?.body).toEqual(body);
    expect(captured[0]?.hasAuthHeader).toBe(false);
    expect(out.api_key).toBe('sk-owner-1');
    expect(out.login_attached).toBe(true);
  });

  it('parses a keys-only result (no login) and an invite result (token + path)', async () => {
    const { client } = harness(() =>
      jsonResponse({
        data: {
          ...okResult,
          login_attached: false,
          invite_token: 'inv-9',
          login_path: '/login',
        },
      }),
    );
    const out = await client.submitSetup({ setup_token: 't', owner_display_name: 'Owner' });
    expect(out.login_attached).toBe(false);
    expect(out.invite_token).toBe('inv-9');
    expect(out.login_path).toBe('/login');
  });

  it('maps a 403 bad/throttled token to an ApiSetupFailedError carrying the message', async () => {
    const { client } = harness(() => jsonResponse({ error: 'Forbidden' }, 403));
    const error = await client
      .submitSetup({ setup_token: 'x', owner_display_name: 'Owner' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiSetupFailedError);
    expect((error as ApiSetupFailedError).status).toBe(403);
    expect((error as ApiSetupFailedError).message).toBe('Forbidden');
  });

  it('maps a 409 already-initialized to an ApiSetupFailedError', async () => {
    const { client } = harness(() => jsonResponse({ error: 'Already initialized' }, 409));
    const error = await client
      .submitSetup({ setup_token: 'x', owner_display_name: 'Owner' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiSetupFailedError);
    expect((error as ApiSetupFailedError).status).toBe(409);
  });

  it('maps a 501 unsupported setup door to an ApiSetupFailedError', async () => {
    const { client } = harness(() =>
      jsonResponse({ error: 'setup is not supported on this server' }, 501),
    );
    const error = await client
      .submitSetup({ setup_token: 'x', owner_display_name: 'Owner' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiSetupFailedError);
    expect((error as ApiSetupFailedError).status).toBe(501);
  });

  it('maps a 429 throttled token to an ApiSetupFailedError', async () => {
    const { client } = harness(() => jsonResponse({ error: 'Too many attempts' }, 429));
    const error = await client
      .submitSetup({ setup_token: 'x', owner_display_name: 'Owner' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiSetupFailedError);
    expect((error as ApiSetupFailedError).status).toBe(429);
  });

  it('maps a 400 invalid body to an ApiSetupFailedError', async () => {
    const { client } = harness(() => jsonResponse({ error: 'invalid setup body' }, 400));
    const error = await client
      .submitSetup({ setup_token: 'x', owner_display_name: 'Owner' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiSetupFailedError);
    expect((error as ApiSetupFailedError).status).toBe(400);
  });

  it('maps a 422 invalid body to an ApiSetupFailedError', async () => {
    const { client } = harness(() => jsonResponse({ error: 'unprocessable setup body' }, 422));
    const error = await client
      .submitSetup({ setup_token: 'x', owner_display_name: 'Owner' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiSetupFailedError);
    expect((error as ApiSetupFailedError).status).toBe(422);
  });

  it('rethrows a 500 UNCHANGED (ApiError, the loud generic-failure branch)', async () => {
    const { client } = harness(() => jsonResponse({ error: 'boom' }, 500));
    const error = await client
      .submitSetup({ setup_token: 'x', owner_display_name: 'Owner' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).not.toBeInstanceOf(ApiSetupFailedError);
    expect((error as ApiError).status).toBe(500);
  });
});

describe('getAuthCapabilities client transport', () => {
  it('GETs /api/auth/capabilities and parses { mintable, providers }', async () => {
    const { client, captured } = harness(() =>
      jsonResponse({ data: { mintable: false, providers: [{ name: 'sso', mintable: false }] } }),
    );
    const out = await client.getAuthCapabilities();
    expect(captured[0]?.method).toBe('GET');
    expect(captured[0]?.url).toBe('/api/auth/capabilities');
    expect(out).toEqual({ mintable: false, providers: [{ name: 'sso', mintable: false }] });
  });
});
