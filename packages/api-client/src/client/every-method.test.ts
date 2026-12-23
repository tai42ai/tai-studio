/**
 * Every method of the client flows through the one transport seam: it sends the API key, a
 * 401 throws, and a success body that does not match its schema throws. The methods are read
 * from the built client.
 */
import { describe, expect, it, vi } from 'vitest';

import { ApiLoginFailedError, ApiSchemaError, ApiUnauthorizedError } from '../index';
import { createApiClient } from './index';

type Method = (...args: readonly unknown[]) => unknown;

/** Stands for any argument: a string whose unknown members are strings too. */
const anyArgument: unknown = new Proxy(new String('x'), {
  get(target, key) {
    const own: unknown = Reflect.get(target, key, target);
    if (typeof own === 'function') return own.bind(target) as unknown;
    if (own !== undefined || typeof key === 'symbol' || key === 'then') return own;
    return 'x';
  },
});

/** Read a value already in hand and send nothing. */
const READERS = new Set([
  'holdersFromError',
  'storedPresetFaultFromError',
  'stateMigrationRefusalFromError',
  'failedReplyRoll',
  'isMcpStartingError',
  'isMcpNotLoadedError',
  'isReloadingError',
  'isWorkerLeavingError',
  'isCompletionOwedError',
]);
/** Send a credential, so a 401 is the refusal of that credential. */
const LOGINS = new Set(['exchangeSsoCode', 'claimLogin', 'submitLoginForm']);
/** Answer with a file, a stream or plain text, which no JSON schema describes. */
const NOT_JSON = new Set([
  'downloadStorageResource',
  'getSessionFile',
  'exportBackup',
  'exportTrace',
  'exportRuns',
  'streamSessionEvents',
  'streamInteractions',
  'getHealth',
]);
/** Answer with JSON the contract leaves open, or that the caller's own schema describes. */
const OPEN_JSON = new Set(['addSchedule', 'deleteSchedule', 'request']);

function mount(status: number, body = '{}') {
  const sent = vi.fn((_url: RequestInfo | URL, _init?: RequestInit) =>
    Promise.resolve(
      new Response(body, { status, headers: { 'content-type': 'application/json' } }),
    ),
  );
  const client = createApiClient({ getToken: () => 'k', fetch: sent });
  const call = async (name: string): Promise<unknown> => {
    const method = Reflect.get(client, name) as Method;
    const first = name === 'submitLoginForm' ? '/api/login' : anyArgument;
    return method(first, ...Array.from({ length: 7 }, () => anyArgument));
  };
  return { client, sent, call };
}

const methods = Object.entries(mount(200).client)
  .filter(([, member]) => typeof member === 'function')
  .map(([name]) => name);
const senders = methods.filter((name) => !READERS.has(name));

describe('every client method', () => {
  it('named as an exception exists', () => {
    expect(methods).toEqual(
      expect.arrayContaining([...READERS, ...LOGINS, ...NOT_JSON, ...OPEN_JSON]),
    );
  });

  it.each(senders)('%s sends the key once and throws on a 401', async (name) => {
    const { sent, call } = mount(401);
    await expect(call(name)).rejects.toBeInstanceOf(
      LOGINS.has(name) ? ApiLoginFailedError : ApiUnauthorizedError,
    );
    expect(sent).toHaveBeenCalledTimes(1);
    expect(new Headers(sent.mock.calls[0]?.[1]?.headers).get('x-api-key')).toBe('k');
  });

  // No JSON schema of the contract describes a bare fractional number.
  it.each(senders.filter((name) => !NOT_JSON.has(name) && !OPEN_JSON.has(name)))(
    '%s throws on a body outside its schema',
    async (name) => {
      const { call } = mount(200, '{"data":12345.5}');
      await expect(call(name)).rejects.toBeInstanceOf(ApiSchemaError);
    },
  );

  it.each([...OPEN_JSON])('%s throws on a body outside the data envelope', async (name) => {
    const { call } = mount(200);
    await expect(call(name)).rejects.toBeInstanceOf(ApiSchemaError);
  });
});
