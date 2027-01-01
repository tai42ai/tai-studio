/**
 * What the Media formats suite writes and reads through the real HTTP API: the members it signs
 * in as, the conversions of the two lists, and one place of each kind. Every write raises on a
 * non-2xx, and each `with…` helper leaves the stack as it found it.
 */
import { type APIRequestContext, expect, request as apiRequest } from '@playwright/test';

import { BASE_URL } from '../playwright.config';
import { EXECUTION_KEY_ID, gone, ok } from './helpers';

const CONVERSIONS = '/api/media-formats/conversions';
const MY_CONVERSIONS = '/api/media-formats/my-conversions';

export const PDF = 'application/pdf';
export const TEXT = 'text/plain';

/** A name no other run has taken; a route's takes lowercase letters, digits and `-` alone. */
export function fresh(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}`;
}

/** The `data` of the answer to `GET path`. */
export async function dataOf<Data>(api: APIRequestContext, path: string): Promise<Data> {
  const res = await api.get(path);
  await ok(res, `read ${path}`);
  return ((await res.json()) as { data: Data }).data;
}

// ---- The conversions ---------------------------------------------------------------

interface Pair {
  readonly from_format: string;
  readonly to_format: string;
}

export interface Conversion extends Pair {
  readonly owner: string | null;
  readonly tool: string;
  readonly file_argument: string;
  readonly is_default: boolean;
}

/** The conversions for everyone and those of the caller behind `api`. */
export async function conversionsOf(api: APIRequestContext): Promise<Conversion[]> {
  return (await dataOf<{ items: Conversion[] }>(api, CONVERSIONS)).items;
}

const listPath = (owner: string | null): string => (owner === null ? CONVERSIONS : MY_CONVERSIONS);

async function removeConversion(api: APIRequestContext, conversion: Conversion): Promise<void> {
  const { owner, from_format, to_format, tool } = conversion;
  const path = [from_format, to_format, tool].map(encodeURIComponent).join('/');
  await gone(await api.delete(`${listPath(owner)}/${path}`), `remove ${tool}`);
}

async function declareConversion(api: APIRequestContext, conversion: Conversion): Promise<void> {
  const { owner, from_format, to_format, tool, file_argument } = conversion;
  await ok(
    await api.post(listPath(owner), { data: { from_format, to_format, tool, file_argument } }),
    `declare ${tool}`,
  );
}

const keyOf = ({ owner, from_format, to_format, tool }: Conversion): string =>
  [owner ?? '', from_format, to_format, tool].join(' ');

/** Remove each conversion that `before` does not hold from the lists of the caller. */
async function removeAdded(api: APIRequestContext, before: readonly Conversion[]): Promise<void> {
  const held = new Set(before.map(keyOf));
  for (const conversion of await conversionsOf(api)) {
    if (!held.has(keyOf(conversion))) await removeConversion(api, conversion);
  }
}

/** Run `work`, then remove the conversions it added to the lists of the caller. */
export async function keepingConversions(
  api: APIRequestContext,
  work: () => Promise<void>,
): Promise<void> {
  const before = await conversionsOf(api);
  try {
    await work();
  } finally {
    await removeAdded(api, before);
  }
}

/** Run `work` with both lists of the caller empty, then declare what they held again. */
export async function withoutConversions(
  api: APIRequestContext,
  work: () => Promise<void>,
): Promise<void> {
  const before = await conversionsOf(api);
  try {
    for (const conversion of before) await removeConversion(api, conversion);
    await work();
  } finally {
    const standing = new Set((await conversionsOf(api)).map(keyOf));
    // The first declared of a pair becomes its default.
    const defaultsFirst = [...before].sort((a, b) => Number(b.is_default) - Number(a.is_default));
    for (const conversion of defaultsFirst) {
      if (!standing.has(keyOf(conversion))) await declareConversion(api, conversion);
    }
  }
}

/** Declare `tool` for PDF to Text in the caller's own list. */
export async function declareMyPdfToText(api: APIRequestContext, tool: string): Promise<void> {
  await ok(
    await api.post(MY_CONVERSIONS, { data: { from_format: PDF, to_format: TEXT, tool } }),
    `declare ${tool} in one's own list`,
  );
}

// ---- The places --------------------------------------------------------------------

export type PlaceKind = 'routes' | 'agents' | 'presets';

/** The pairs set on the place, as the server holds them. */
export async function linesOf(
  api: APIRequestContext,
  kind: PlaceKind,
  name: string,
): Promise<Pair[]> {
  const { items } = await dataOf<{ items: { kind: string; name: string; conversions: Pair[] }[] }>(
    api,
    '/api/media-formats/places',
  );
  const place = items.find((each) => each.kind === kind && each.name === name);
  if (place === undefined) throw new Error(`${kind}/${name} is not listed as a place`);
  return place.conversions.map(({ from_format, to_format }) => ({ from_format, to_format }));
}

/** Set PDF to Text as the one line of the place. */
export async function setPdfToText(
  api: APIRequestContext,
  kind: PlaceKind,
  name: string,
): Promise<void> {
  await ok(
    await api.put(`/api/media-formats/places/${kind}/${name}`, {
      data: { conversions: [{ from_format: PDF, to_format: TEXT }] },
    }),
    `set the lines of ${name}`,
  );
}

const API_DOOR = {
  door: 'api:conversations-messages',
  callback_url: 'https://media-formats-route.invalid/cb',
};

/** Create a route to the echo tool at `door`, an API one with a callback URL unless given. */
export async function createRoute(
  api: APIRequestContext,
  name: string,
  {
    runsAs = EXECUTION_KEY_ID,
    door = API_DOOR,
  }: { readonly runsAs?: string; readonly door?: Readonly<Record<string, string>> } = {},
): Promise<void> {
  await ok(
    await api.post(`/api/conversations/${name}`, {
      data: {
        ...door,
        target_kind: 'tool',
        target_name: 'studio_demo_echo',
        start_expr: { content: '{ message: .message }' },
        reply_expr: { content: '{ text: .result }' },
        runs_as: runsAs,
      },
    }),
    `create route ${name}`,
  );
}

export async function deleteRoute(api: APIRequestContext, name: string): Promise<void> {
  await gone(await api.delete(`/api/conversations/${name}`), `delete route ${name}`);
}

/** The stored route `name`, every field the server answers. */
export async function storedRoute(
  api: APIRequestContext,
  name: string,
): Promise<Record<string, unknown>> {
  const { items } = await dataOf<{ items: Record<string, unknown>[] }>(api, '/api/conversations');
  const route = items.find(({ route_name }) => route_name === name);
  if (route === undefined) throw new Error(`route ${name} is not listed`);
  return route;
}

export async function createAgent(api: APIRequestContext, name: string): Promise<void> {
  await ok(
    await api.post('/api/agents', {
      data: { name, kind: 'e2e-fake-kind', instructions: 'Answer in one line.' },
    }),
    `create agent ${name}`,
  );
}

export async function deleteAgent(api: APIRequestContext, name: string): Promise<void> {
  await gone(await api.delete(`/api/agents/${name}`), `delete agent ${name}`);
}

async function createPreset(
  api: APIRequestContext,
  name: string,
  body: Readonly<Record<string, unknown>>,
): Promise<void> {
  await ok(
    await api.post('/api/presets', { data: { name, fixed_kwargs: {}, ...body } }),
    `create preset ${name}`,
  );
  // The preset is bound as a tool a moment after its create answers.
  await expect
    .poll(async () => {
      const tools = await api.get('/api/tools');
      return tools.ok() && ((await tools.json()) as { data: string[] }).data.includes(name);
    })
    .toBe(true);
}

/** Create a private preset that turns a file into text. */
export async function createReaderPreset(api: APIRequestContext, name: string): Promise<void> {
  await createPreset(api, name, {
    base_tool: 'e2e_convert_to_text',
    description: 'Reads the text of a file.',
  });
}

/** Create a preset of the echo tool whose caller gives it a file, so that it is a place. */
export async function createFilePreset(api: APIRequestContext, name: string): Promise<void> {
  await createPreset(api, name, {
    base_tool: 'studio_demo_echo',
    description: 'Repeats the text of a file.',
    input_schema: {
      type: 'object',
      properties: { document: { type: 'string', 'x-tai42-attachment': true } },
      required: ['document'],
    },
    input_map: { content: '{ message: $converted[.document].text }' },
  });
}

export async function deletePreset(api: APIRequestContext, name: string): Promise<void> {
  await gone(await api.delete(`/api/presets/${name}`), `delete preset ${name}`);
}

// ---- The members -------------------------------------------------------------------

export interface Member {
  readonly id: string;
  /** The raw key the member signs in with, and its id. */
  readonly key: string;
  readonly keyId: string;
  readonly api: APIRequestContext;
}

/**
 * Run `work` for a new member of `role`, signed in with a key of their own, then remove the
 * member with what they own.
 */
export async function withMember(
  admin: APIRequestContext,
  role: string,
  work: (member: Member) => Promise<void>,
): Promise<void> {
  const id = fresh('e2e-member-');
  const keyId = `${id}-key`;
  await ok(
    await admin.post('/api/auth/principals', {
      data: { user_id: id, kind: 'human', display_name: 'Alice', role },
    }),
    `create member ${id}`,
  );
  try {
    const minted = await admin.post('/api/auth/api-keys', {
      data: {
        user_id: keyId,
        description: "A member's own key (e2e)",
        scopes: ['studio'],
        owner_user_id: id,
      },
    });
    await ok(minted, `mint a key of ${id}`);
    const key = ((await minted.json()) as { data: { api_key: string } }).data.api_key;
    const api = await apiRequest.newContext({
      baseURL: BASE_URL,
      extraHTTPHeaders: { 'x-api-key': key, 'content-type': 'application/json' },
    });
    try {
      await keepingConversions(api, () => work({ id, key, keyId, api }));
    } finally {
      await api.dispose();
    }
  } finally {
    await gone(
      await admin.delete(`/api/auth/principals/${id}`, { data: { owned: 'delete' } }),
      `delete member ${id}`,
    );
  }
}

/** Run `work` with a role that writes conversation routes and is granted nothing else. */
export async function withRoutesRole(
  admin: APIRequestContext,
  work: (role: string) => Promise<void>,
): Promise<void> {
  const name = fresh('e2e-routes-');
  await ok(
    await admin.post('/api/auth/roles', {
      data: {
        name,
        description: 'Edits conversation routes.',
        base_tier: 'editor',
        grants: { conversations: 'write' },
      },
    }),
    `create role ${name}`,
  );
  try {
    await work(name);
  } finally {
    await gone(await admin.delete(`/api/auth/roles/${name}`), `delete role ${name}`);
  }
}
