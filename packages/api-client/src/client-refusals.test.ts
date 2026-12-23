/** The client's refusal readers recognise the errors that same client throws: a refused
 *  call through an injected `fetch` is read back through the client's own members. */
import { describe, expect, it, vi } from 'vitest';

import { type ApiClient, createApiClient } from './client';
import type { CompletionOwedError } from './generated/openapi-schemas';

const holder = {
  kind: 'hook',
  tag: 'hooks',
  name: 'h',
  locator: { hook: 'h' },
  summary: "hook 'h' names 'p'",
  owned_kind: null,
};

function clientAnswering(status: number, body: unknown) {
  const fetchImpl = vi.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
  );
  return createApiClient({ getToken: () => 'k', fetch: fetchImpl });
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('the call resolved; a refusal was expected');
}

describe('client refusal readers', () => {
  it('reads the holders of a 409 this client raised', async () => {
    const client = clientAnswering(409, {
      error: "preset 'p' cannot be deleted — held by:\nhook 'h' names 'p'",
      holders: [holder],
    });
    const error = await rejectionOf(client.deletePreset('p'));
    expect(client.holdersFromError(error)).toEqual([holder]);
    expect(client.storedPresetFaultFromError(error)).toBeNull();
  });

  it('reads the stored preset of a stored-preset-unreadable 500 this client raised', async () => {
    const client = clientAnswering(500, {
      error: "stored preset 'nightly' cannot be read",
      code: 'stored-preset-unreadable',
      preset: 'nightly',
    });
    const error = await rejectionOf(client.listPresets());
    expect(client.storedPresetFaultFromError(error)).toBe('nightly');
    expect(client.holdersFromError(error)).toBeNull();
  });

  it('answers null for an error no client raised', () => {
    const client = createApiClient({ getToken: () => null });
    expect(client.holdersFromError(new Error('boom'))).toBeNull();
    expect(client.storedPresetFaultFromError(new Error('boom'))).toBeNull();
    expect(client.stateMigrationRefusalFromError(new Error('boom'))).toBeNull();
    expect(client.isMcpStartingError(new Error('boom'))).toBe(false);
    expect(client.isMcpNotLoadedError(new Error('boom'))).toBe(false);
    expect(client.isReloadingError(new Error('boom'))).toBe(false);
    expect(client.isWorkerLeavingError(new Error('boom'))).toBe(false);
    expect(client.isCompletionOwedError(new Error('boom'))).toBe(false);
  });

  const declaration = {
    name: 'notes',
    schema: { type: 'object' },
    subject_kinds: ['thread'],
    default_subject_kind: 'thread',
  };

  it('reads the narrowing 409 this client raised as the refusal a migration resolves', async () => {
    const client = clientAnswering(409, {
      error: 'the schema narrows the stored one',
      code: 'state-schema-narrows',
      state: 'notes',
      reasons: ['body is removed'],
    });
    const error = await rejectionOf(client.putState('notes', declaration));
    expect(client.stateMigrationRefusalFromError(error)).toEqual({
      kind: 'narrows',
      state: 'notes',
    });
  });

  it('reads the record a failed migration this client raised names', async () => {
    const subject = { target_kind: 'agent', target_name: 'assistant', kind: 'thread', key: 't-1' };
    const client = clientAnswering(409, {
      error: 'the migration failed',
      code: 'state-migration-failed',
      state: 'notes',
      subject,
      reason: 'title is required',
    });
    const error = await rejectionOf(client.putState('notes', declaration, { program: '.' }));
    expect(client.stateMigrationRefusalFromError(error)).toEqual({
      kind: 'failed',
      state: 'notes',
      subject,
      reason: 'title is required',
    });
  });

  it("reads the reload gate's 503 this client raised as the gate's refusal", async () => {
    const client = clientAnswering(503, {
      error: 'reloading — the server is applying a config reload; retry shortly',
      reloading: true,
    });
    const error = await rejectionOf(client.listMcpAdvertisedTools('relay'));
    expect(client.isReloadingError(error)).toBe(true);
    expect(client.isWorkerLeavingError(error)).toBe(false);
  });

  it('reads the leaving 503 this client raised as a worker that begins no change', async () => {
    const client = clientAnswering(503, {
      error: 'leaving — this worker is leaving (recycle) and begins no change; retry shortly',
      leaving: 'recycle',
    });
    const error = await rejectionOf(client.listMcpAdvertisedTools('relay'));
    expect(client.isWorkerLeavingError(error)).toBe(true);
    expect(client.isReloadingError(error)).toBe(false);
  });

  it.each<[string, CompletionOwedError, (client: ApiClient) => Promise<unknown>]>([
    [
      'principal create',
      {
        error: 'principal p-1 was created; its enforcement is not yet refreshed: the store is down',
        completion_owed: true,
      },
      (client) =>
        client.createPrincipal({ kind: 'service', display_name: 'Robot', role: 'viewer' }),
    ],
    [
      'principal removal',
      {
        error: 'principal p-1 was removed; its enforcement is not yet refreshed: the store is down',
        completion_owed: true,
      },
      (client) => client.deletePrincipal('p-1'),
    ],
  ])('reads the completion-owed 503 of a %s as a change that landed', async (_act, body, act) => {
    const client = clientAnswering(503, body);
    const error = await rejectionOf(act(client));
    expect(client.isCompletionOwedError(error)).toBe(true);
    expect(client.isReloadingError(error)).toBe(false);
    expect(client.isWorkerLeavingError(error)).toBe(false);
    expect(error).toMatchObject({ message: body.error, status: 503, body });
  });

  it.each([
    ['a reloading worker', { error: 'reloading', reloading: true }],
    ['a leaving worker', { error: 'leaving', leaving: 'recycle' }],
    ['an unbound identity', { error: 'no identity provider is bound' }],
    ['a starting worker', { error: 'the worker is starting' }],
  ])('reads the 503 of %s as no landed change', async (_what, body) => {
    const client = clientAnswering(503, body);
    const error = await rejectionOf(client.deletePrincipal('p-1'));
    expect(client.isCompletionOwedError(error)).toBe(false);
  });

  it('reads a 503 without either envelope as neither refusal', async () => {
    const client = clientAnswering(503, { error: 'upstream connect error or disconnect/reset' });
    const error = await rejectionOf(client.listMcpAdvertisedTools('relay'));
    expect(client.isReloadingError(error)).toBe(false);
    expect(client.isWorkerLeavingError(error)).toBe(false);
  });

  it('reads a 503 mcp-server-starting this client raised as a server start in progress', async () => {
    const client = clientAnswering(503, {
      error:
        "mcp server 'relay' did not list its tools: MCP server 'relay' start still in progress",
      code: 'mcp-server-starting',
    });
    const error = await rejectionOf(client.listMcpAdvertisedTools('relay'));
    expect(client.isMcpStartingError(error)).toBe(true);
    expect(client.holdersFromError(error)).toBeNull();
  });

  it('reads a 503 mcp-server-not-loaded this client raised as a server the worker has not loaded', async () => {
    const client = clientAnswering(503, {
      error:
        "mcp server 'relay' did not list its tools: MCP server 'relay' is not loaded on this worker; a reload binds it",
      code: 'mcp-server-not-loaded',
    });
    const error = await rejectionOf(client.listMcpAdvertisedTools('relay'));
    expect(client.isMcpNotLoadedError(error)).toBe(true);
    expect(client.isMcpStartingError(error)).toBe(false);
  });

  it('reads a 502 listing failure this client raised as no start in progress', async () => {
    const client = clientAnswering(502, {
      error: "mcp server 'relay' did not list its tools: connection refused",
    });
    const error = await rejectionOf(client.listMcpAdvertisedTools('relay'));
    expect(client.isMcpStartingError(error)).toBe(false);
    expect(client.isMcpNotLoadedError(error)).toBe(false);
  });
});
