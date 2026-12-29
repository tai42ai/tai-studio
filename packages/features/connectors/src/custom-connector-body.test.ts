import { describe, expect, it } from 'vitest';

import { EMPTY_CLIENT } from './client-fields';
import { createBodyOf, editBodyOf, editReachOf, missingOf } from './custom-connector-body';
import {
  type FieldDraft,
  filled,
  type FilledDraft,
  newDraft,
  storedDraft,
} from './custom-connector-draft';
import {
  commandType,
  definitionField,
  OAUTH_CREDENTIAL,
  storedConnector,
  urlType,
} from './test-utils-custom-connector';

const text = (value: string): FieldDraft => ({ kind: 'text', text: value });

const TYPE = urlType();
const STORED = filled(TYPE, storedDraft(TYPE, storedConnector()), null);
const SIGNED = filled(
  TYPE,
  storedDraft(TYPE, storedConnector({ credential: OAUTH_CREDENTIAL })),
  null,
);

function withUrl(draft: FilledDraft, url: string): FilledDraft {
  return { ...draft, definition: { ...draft.definition, url: text(url) } };
}

describe('createBodyOf', () => {
  const made: FilledDraft = {
    ...filled(TYPE, newDraft(TYPE), null),
    displayName: ' Acme ',
    name: 'acme',
    kind: 'none',
  };

  it('sends what is filled, trimmed, and leaves an empty field out', () => {
    expect(createBodyOf(TYPE, withUrl(made, ' https://acme.example '), null)).toEqual({
      name: 'acme',
      display_name: 'Acme',
      description: '',
      category: 'other',
      type: 'by-url',
      definition: { url: 'https://acme.example' },
      credential: { kind: 'none' },
    });
  });

  it('sends each kind of field in its own shape', () => {
    const type = commandType({
      definition: [
        definitionField({ field: 'args', label: 'Arguments', kind: 'lines' }),
        definitionField({ field: 'code', label: 'Code', kind: 'code' }),
        definitionField({ field: 'env', label: 'Environment', kind: 'pairs' }),
        definitionField({ field: 'uses', label: 'Connectors', kind: 'connectors' }),
      ],
    });
    const draft: FilledDraft = {
      ...made,
      definition: {
        args: text('-y\n\n--flag \n\n'),
        code: text('  run()\n'),
        env: {
          kind: 'pairs',
          rows: [
            { id: 0, key: ' A ', value: '8' },
            { id: 1, key: '', value: 'lost' },
          ],
        },
        uses: { kind: 'ids', ids: ['acme_files'] },
      },
    };
    expect(createBodyOf(type, draft, null).definition).toEqual({
      args: ['-y', '', '--flag '],
      code: '  run()\n',
      env: { A: '8' },
      uses: ['acme_files'],
    });
  });

  it('sends the profile, the key and the people where they are chosen', () => {
    const body = createBodyOf(TYPE, { ...made, sandboxProfile: 'small', runsAs: 'svc' }, ['u-bob']);
    expect(body).toMatchObject({ sandbox_profile: 'small', runs_as: 'svc', with: ['u-bob'] });
  });

  it('sends a session life as a number', () => {
    const body = createBodyOf(TYPE, { ...made, sessionLife: '3600' }, null);
    expect(body.session_ttl_seconds).toBe(3600);
  });

  it('sends a client only where one of its fields holds a value', () => {
    const signed: FilledDraft = { ...made, kind: 'oauth' };
    expect(createBodyOf(TYPE, signed, null).credential).toEqual({ kind: 'oauth' });
    const client = { ...EMPTY_CLIENT, clientId: ' abc ' };
    expect(createBodyOf(TYPE, { ...signed, client }, null).credential).toEqual({
      kind: 'oauth',
      client: { client_id: 'abc' },
    });
  });
});

describe('editBodyOf', () => {
  it('is empty where nothing changed', () => {
    expect(editBodyOf(TYPE, STORED, STORED)).toEqual({});
    expect(editBodyOf(TYPE, SIGNED, SIGNED)).toEqual({});
  });

  it('sends the changed members alone, the definition whole', () => {
    expect(
      editBodyOf(TYPE, STORED, { ...withUrl(STORED, 'https://b.example'), description: '' }),
    ).toEqual({
      description: '',
      definition: { url: 'https://b.example', headers: { 'X-Team': 'blue' } },
    });
  });

  it('takes a profile and a key off as null', () => {
    const before: FilledDraft = { ...STORED, sandboxProfile: 'small', runsAs: 'svc' };
    expect(editBodyOf(TYPE, before, { ...before, sandboxProfile: null, runsAs: '' })).toEqual({
      sandbox_profile: null,
      runs_as: null,
    });
  });

  it('sends a changed session life, null once emptied, and ends no connection', () => {
    const before: FilledDraft = { ...STORED, sessionLife: '3600' };
    const longer: FilledDraft = { ...before, sessionLife: '7200' };
    const emptied: FilledDraft = { ...before, sessionLife: '' };
    expect(editBodyOf(TYPE, before, before)).toEqual({});
    expect(editBodyOf(TYPE, before, longer)).toEqual({ session_ttl_seconds: 7200 });
    expect(editBodyOf(TYPE, before, emptied)).toEqual({ session_ttl_seconds: null });
    expect(editReachOf(TYPE, before, emptied).endsConnections).toBe(false);
  });

  it('replaces the stored client without ending a connection', () => {
    const next: FilledDraft = { ...SIGNED, client: { ...EMPTY_CLIENT, clientId: 'abc' } };
    expect(editBodyOf(TYPE, SIGNED, next)).toEqual({
      credential: { kind: 'oauth', client: { client_id: 'abc' } },
    });
    expect(editReachOf(TYPE, SIGNED, next).endsConnections).toBe(false);
  });
});

describe('editReachOf', () => {
  it('ends the connections where what they were made for changes', () => {
    const headers: FieldDraft = { kind: 'pairs', rows: [] };
    const reaches = (next: FilledDraft) => editReachOf(TYPE, STORED, next).endsConnections;
    expect(reaches(withUrl(STORED, 'https://b.example'))).toBe(true);
    expect(reaches({ ...STORED, kind: 'none' })).toBe(true);
    expect(reaches({ ...STORED, fields: [] })).toBe(true);
    expect(reaches({ ...STORED, definition: { ...STORED.definition, headers } })).toBe(false);
    expect(reaches({ ...STORED, displayName: 'Other', name: 'other' })).toBe(false);
  });

  it('starts the server only where the type lists it at the write', () => {
    const [url] = TYPE.definition;
    if (url === undefined) throw new Error('no field');
    const definition = [{ ...url, starts: true }];
    const next = withUrl(STORED, 'https://b.example');
    expect(editReachOf(urlType({ definition }), STORED, next).starts).toBe(false);
    expect(editReachOf(urlType({ definition, listing: 'write' }), STORED, next).starts).toBe(true);
  });
});

describe('missingOf', () => {
  it('names each blank the server needs', () => {
    const blank = filled(TYPE, newDraft(TYPE), null);
    expect([...missingOf(TYPE, blank)]).toEqual([
      ['definition.url', 'URL is required.'],
      ['display_name', 'Display name is required.'],
      ['name', 'Name is required.'],
      ['row.0.label', 'Label is required.'],
    ]);
  });

  it('asks for a field where there is none, and for a client its ID', () => {
    expect([...missingOf(TYPE, { ...STORED, fields: [] })]).toEqual([
      ['credential', 'Add a field, or choose another credential.'],
    ]);
    const client = { ...EMPTY_CLIENT, secret: 's' };
    expect([...missingOf(TYPE, { ...SIGNED, client }).keys()]).toEqual(['client_id']);
    expect(missingOf(TYPE, SIGNED).size).toBe(0);
  });
});
