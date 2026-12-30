import { describe, expect, it } from 'vitest';

import {
  filled,
  type Found,
  newDraft,
  offeredKinds,
  retyped,
  signInUrl,
  slugOf,
  storedDraft,
} from './custom-connector-draft';
import { customSource } from './test-utils';
import {
  codeType,
  commandType,
  definitionField,
  storedCodeTool,
  storedConnector,
  urlType,
} from './test-utils-custom-connector';

const SIGN_IN: Found = {
  signIn: { issuer: 'https://login.acme.example', automatic_client: 'dynamic' },
  nameHint: 'Acme Tools',
};

describe('slugOf', () => {
  it.each([
    ['Acme Tools', 'acme_tools'],
    ['  42 Acme -- Tools! ', 'acme_tools'],
    ['A'.repeat(31) + ' b', 'a'.repeat(31)],
    ['名前', ''],
  ])('makes %j a name the server takes', (text, name) => {
    expect(slugOf(text)).toBe(name);
  });
});

describe('a new draft', () => {
  it('starts each field at its example', () => {
    const type = urlType({
      definition: [
        definitionField({ field: 'code', label: 'Code', kind: 'code', example: 'def run():' }),
        definitionField({ field: 'args', label: 'Args', kind: 'lines', example: ['-y', 'x'] }),
        definitionField({ field: 'env', label: 'Env', kind: 'pairs', example: { A: '1' } }),
      ],
    });
    expect(newDraft(type).definition).toEqual({
      code: { kind: 'text', text: 'def run():' },
      args: { kind: 'text', text: '-y\nx' },
      env: { kind: 'pairs', rows: [{ id: 0, key: 'A', value: '1', originalKey: 'A' }] },
    });
  });

  it('starts at a bearer header where the type takes a prefix, else at an empty field', () => {
    expect(newDraft(urlType()).fields).toEqual([
      { id: 0, name: 'Authorization', label: '', prefix: 'Bearer ', secret: true, required: true },
    ]);
    expect(newDraft(commandType()).fields).toEqual([
      { id: 0, name: '', label: '', prefix: '', secret: true, required: true },
    ]);
  });

  it('takes the names from what the look-up found until they are typed', () => {
    const draft = newDraft(urlType());
    expect(filled(urlType(), draft, SIGN_IN)).toMatchObject({
      displayName: 'Acme Tools',
      name: 'acme_tools',
    });
    expect(filled(urlType(), { ...draft, displayName: 'Mine' }, SIGN_IN)).toMatchObject({
      displayName: 'Mine',
      name: 'mine',
    });
    expect(filled(urlType(), { ...draft, name: '' }, SIGN_IN).name).toBe('');
  });

  it('is a sign-in where one was found, fields where none was, and what was picked after', () => {
    const type = urlType();
    const draft = newDraft(type);
    expect(filled(type, draft, null).kind).toBe('form');
    expect(filled(type, draft, { ...SIGN_IN, signIn: null }).kind).toBe('form');
    expect(filled(type, draft, SIGN_IN).kind).toBe('oauth');
    expect(filled(type, { ...draft, kind: 'none' }, SIGN_IN).kind).toBe('none');
  });

  it('keeps the names and the session life and drops the fields when its type changes', () => {
    const draft = {
      ...newDraft(urlType()),
      name: 'mine',
      sessionLife: '3600',
      kind: 'none' as const,
    };
    expect(retyped(draft, commandType())).toMatchObject({
      name: 'mine',
      sessionLife: '3600',
      kind: null,
      definition: { command: { kind: 'text', text: '' }, args: { kind: 'text', text: '' } },
    });
  });
});

describe('a stored draft', () => {
  it.each([
    [3600, '3600'],
    [null, ''],
  ])('holds a session life of %j as %j', (seconds, sessionLife) => {
    const source = customSource({ type: 'by-url', session_ttl_seconds: seconds });
    expect(storedDraft(urlType(), storedConnector({ source })).sessionLife).toBe(sessionLife);
  });
});

describe('a type', () => {
  it('offers its kinds sign-in first', () => {
    expect(offeredKinds(urlType())).toEqual(['oauth', 'form', 'none']);
    expect(offeredKinds(commandType())).toEqual(['form', 'none']);
  });

  it('looks an address up only where people may sign in', () => {
    const stored = storedDraft(urlType(), storedConnector());
    expect(signInUrl(urlType(), stored)).toBe('https://acme.example/mcp');
    const noSignIn = urlType({ credential: commandType().credential });
    expect(signInUrl(noSignIn, stored)).toBe('');
  });

  it('holds the variables it names by name', () => {
    expect(newDraft(codeType()).definition.variables).toEqual({ kind: 'ids', ids: [] });
    expect(storedDraft(codeType(), storedCodeTool()).definition.variables).toEqual({
      kind: 'ids',
      ids: ['API_KEY', 'REGION'],
    });
  });
});
