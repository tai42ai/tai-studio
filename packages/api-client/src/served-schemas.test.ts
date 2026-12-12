/**
 * The generated served-document schemas: they parse a served payload, they reject a
 * body that drifted back to a bare string (the marker guarantee), and the generator
 * detects a drifted bundle (the freshness gate reds on real drift).
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// The generator is the freshness gate's engine; `generate` is pure (no I/O). Its
// types come from scripts/gen-schemas.d.mts.
import { generate } from '../scripts/gen-schemas.mjs';
import * as schemas from './schemas';
import { templatedText } from './templated-text';

const here = dirname(fileURLToPath(import.meta.url));
const bundlePath = resolve(here, '../contract-schema/contract-schema.json');
const specPath = resolve(here, '../contract-schema/openapi.json');
const generatedDir = resolve(here, 'generated');
const bundle = JSON.parse(readFileSync(bundlePath, 'utf8')) as {
  contract_version: string;
  documents: Record<string, unknown>;
  $defs: Record<string, unknown>;
};
const spec: unknown = JSON.parse(readFileSync(specPath, 'utf8'));

/** The generated served-schemas module source for a bundle, against the vendored spec. */
const servedSource = (fromBundle: unknown): string => {
  const source = generate(fromBundle, spec).files['served-schemas.ts'];
  if (source === undefined) throw new Error('the generator emitted no served-schemas.ts');
  return source;
};

describe('generated served-document schemas parse served payloads', () => {
  it('parses a HookSubject whose key_expr is a templated text', () => {
    const parsed = schemas.hookSubject.parse({
      target_kind: 'tool',
      target_name: 'notes',
      kind: 'thread',
      key_expr: { content: '.thread_id' },
    });
    expect(parsed.key_expr).toEqual({ content: '.thread_id' });
  });

  it('parses a tool ConversationRoute whose start_expr is a templated text', () => {
    const parsed = schemas.conversationRoute.parse({
      route_name: 'r',
      door: 'api:conversations-messages',
      owner: 'alice',
      target_kind: 'tool',
      target_name: 't',
      runs_as: 'k',
      runs_as_fingerprint: 'fp',
      start_expr: { content: '{ message }' },
    });
    expect(parsed.start_expr).toEqual({ content: '{ message }' });
    // A nullable templated-text field the platform defaults to null is present, not undefined.
    expect(parsed.reply_expr).toBeNull();
  });

  it('defaults a ConversationRoute overlap the payload omits, and keeps a supplied one', () => {
    const base = {
      route_name: 'r',
      door: 'channel:sms',
      owner: 'alice',
      our_identity: '+1',
      target_kind: 'agent',
      target_name: 't',
      runs_as: 'k',
      runs_as_fingerprint: 'fp',
    } as const;
    expect(schemas.conversationRoute.parse(base).overlap).toEqual({
      running: 'continue',
      deliver: 'one',
      settle_seconds: 0,
    });
    expect(
      schemas.conversationRoute.parse({
        ...base,
        overlap: { running: 'cancel', deliver: 'all', settle_seconds: 5 },
      }).overlap,
    ).toEqual({ running: 'cancel', deliver: 'all', settle_seconds: 5 });
  });

  it('parses a poll-only api route create, with no callback URL', () => {
    const created = schemas.conversationRouteCreate.parse({
      route_name: 'r',
      door: 'api:conversations-messages',
      target_kind: 'agent',
      target_name: 't',
    });
    expect(created).toMatchObject({
      door: 'api:conversations-messages',
      callback_url: null,
      runs_as: null,
    });
  });

  it("tells the two route shapes apart by the door's family", () => {
    const base = { route_name: 'r', target_kind: 'agent', target_name: 't' } as const;
    expect(
      schemas.conversationRouteCreate.parse({ ...base, door: 'channel:sms', our_identity: '+1' }),
    ).toMatchObject({ door: 'channel:sms', our_identity: '+1' });
    // A channel door needs its identity; the api door's shape takes none of it.
    expect(() => schemas.conversationRouteCreate.parse({ ...base, door: 'channel:sms' })).toThrow();
  });

  it('refuses a route create for an unknown door', () => {
    expect(() =>
      schemas.conversationRouteCreate.parse({
        route_name: 'r',
        door: 'email',
        target_kind: 'agent',
        target_name: 't',
        runs_as: 'k',
      }),
    ).toThrow();
  });

  it('makes overlap optional on a ConversationRouteCreate body, defaulting the policy', () => {
    const created = schemas.conversationRouteCreate.parse({
      route_name: 'r',
      door: 'channel:sms',
      our_identity: '+1',
      target_kind: 'agent',
      target_name: 't',
      runs_as: 'k',
    });
    expect(created.overlap).toEqual({ running: 'continue', deliver: 'one', settle_seconds: 0 });
  });
});

describe('a served body is a templated text, never a bare string (the marker guarantee)', () => {
  it('the shared templatedText is the schema behind a marked field', () => {
    // The exact object the generator maps `x-tai42-templated-text` to.
    expect(
      schemas.hookSubject.parse({
        target_kind: 'tool',
        target_name: 'n',
        kind: 'k',
        key_expr: { id: 'stored-jq' },
      }).key_expr,
    ).toEqual(templatedText.parse({ id: 'stored-jq' }));
  });

  it('rejects a HookSubject whose key_expr regressed to a bare string', () => {
    expect(() =>
      schemas.hookSubject.parse({
        target_kind: 'tool',
        target_name: 'n',
        kind: 'k',
        key_expr: '.thread_id',
      }),
    ).toThrow();
  });

  it('rejects a ConversationRoute whose start_expr regressed to a bare string', () => {
    expect(() =>
      schemas.conversationRoute.parse({
        route_name: 'r',
        door: 'api:conversations-messages',
        owner: 'alice',
        target_kind: 'tool',
        target_name: 't',
        runs_as: 'k',
        runs_as_fingerprint: 'fp',
        start_expr: '{ message }',
      }),
    ).toThrow();
  });
});

describe('a stored folder carries its mark in the vendored artifact', () => {
  it('marks both modes of StoredFolder, so a kind settings reader finds it by the mark', () => {
    const components = (
      spec as { components: { schemas: Record<string, Record<string, unknown>> } }
    ).components.schemas;
    for (const name of ['StoredFolder-Input', 'StoredFolder-Output']) {
      expect(components[name]?.['x-tai42-stored-folder']).toBe(true);
    }
  });
});

describe('the freshness gate reds on a drifted bundle', () => {
  it('every committed generated file matches a fresh generation from the vendored artifacts', () => {
    for (const [name, source] of Object.entries(generate(bundle, spec).files)) {
      expect(readFileSync(resolve(generatedDir, name), 'utf8')).toBe(source);
    }
  });

  it('a bundle whose served shape drifts generates a different file', () => {
    const baseline = servedSource(bundle);
    // Inject drift: a served document field the platform did not publish.
    const drifted = structuredClone(bundle);
    const doc = drifted.$defs.ApiConversationRoute as { properties: Record<string, unknown> };
    doc.properties.injected_field = { type: 'string' };
    expect(servedSource(drifted)).not.toBe(baseline);
  });

  it('a body demoted to a bare string generates a different file (the anti-string drift)', () => {
    const baseline = servedSource(bundle);
    const drifted = structuredClone(bundle);
    const doc = drifted.$defs.ApiConversationRoute as { properties: Record<string, unknown> };
    // The platform marker gone: start_expr as a plain string instead of a $ref to
    // TemplatedText — the exact regression the marker override prevents.
    doc.properties.start_expr = { type: 'string' };
    const drifted_source = servedSource(drifted);
    expect(drifted_source).not.toBe(baseline);
    expect(drifted_source).toContain('"start_expr": z.string()');
  });
});
