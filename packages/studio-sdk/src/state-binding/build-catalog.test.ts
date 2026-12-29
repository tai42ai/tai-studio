import type { StateAttachmentRow, StateListItem, StateTemplateListItem } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import {
  attachedTemplatesFromList,
  fieldPathsFromSchema,
  statesCatalogFromList,
  templatesCatalogFromList,
} from './build-catalog';

describe('templatesCatalogFromList', () => {
  it('maps each template and its template jq, tolerating a null template_jq', () => {
    const items = [
      {
        name: 'tally',
        description: 'a tally',
        template_jq: {
          current: {
            purpose: 'input',
            description: 'head',
            params: ['as_of'],
            reads: [],
            writes: [],
            jq: { content: '.b' },
          },
          bump: {
            purpose: 'update',
            description: '',
            params: ['total'],
            reads: [],
            writes: [['tally']],
            jq: { content: '[]' },
          },
        },
      },
      { name: 'empty', description: '', template_jq: null },
    ] as unknown as StateTemplateListItem[];

    const catalog = templatesCatalogFromList(items);
    expect(catalog).toHaveLength(2);
    expect(catalog[0]?.templateJq.map((jq) => jq.name).sort()).toEqual(['bump', 'current']);
    expect(catalog[0]?.templateJq.find((jq) => jq.name === 'bump')?.writes).toEqual([['tally']]);
    expect(catalog[1]?.templateJq).toEqual([]);
  });
});

describe('attachedTemplatesFromList', () => {
  it('maps each attachment to its template and programs, none where the template is gone', () => {
    const program = {
      name: 'bump',
      purpose: 'update' as const,
      description: 'add',
      params: ['total'],
      writes: [['tally']],
    };
    const attached: StateAttachmentRow['attached'] = {
      owner: 'bo',
      enabled: true,
      description: 'a tally',
      reads: 'free',
      programs: [program],
      declarations_schema: null,
      close_input_schema: null,
    };
    expect(
      attachedTemplatesFromList([
        { template: 'tally', attached },
        { template: 'gone', attached: null },
      ]),
    ).toEqual([
      { name: 'tally', description: 'a tally', templateJq: [program] },
      { name: 'gone', templateJq: [] },
    ]);
  });
});

describe('statesCatalogFromList', () => {
  it('maps each state with its owner, carrying the attachments read of the states that have one', () => {
    const states = [
      { name: 'counters', owner: 'ann' },
      { name: 'notes', owner: 'bo' },
    ] as unknown as StateListItem[];
    const read = { status: 'ready', templates: [{ name: 'tally', templateJq: [] }] } as const;
    expect(statesCatalogFromList(states, new Map([['counters', read]]))).toEqual([
      { name: 'counters', owner: 'ann', attachments: read },
      { name: 'notes', owner: 'bo' },
    ]);
  });
});

const labelsOf = (schema: unknown): string[] =>
  fieldPathsFromSchema(schema).map((field) => field.label);

describe('fieldPathsFromSchema', () => {
  it('flattens top-level and nested object properties into labelled paths', () => {
    const schema = {
      type: 'object',
      properties: {
        total: { type: 'number' },
        account: { type: 'object', properties: { id: { type: 'string' } } },
      },
    };
    expect(fieldPathsFromSchema(schema)).toEqual([
      { path: ['total'], label: 'total' },
      { path: ['account'], label: 'account' },
      { path: ['account', 'id'], label: 'account.id' },
    ]);
  });

  it.each(['$defs', 'definitions'])("follows a reference into the schema's %s", (key) => {
    const schema = {
      type: 'object',
      properties: { account: { $ref: `#/${key}/Account` } },
      [key]: { Account: { type: 'object', properties: { id: { type: 'string' } } } },
    };
    expect(labelsOf(schema)).toEqual(['account', 'account.id']);
  });

  it('follows a reference the whole schema stands behind', () => {
    const schema = {
      $ref: '#/$defs/Event',
      $defs: { Event: { type: 'object', properties: { id: { type: 'string' } } } },
    };
    expect(labelsOf(schema)).toEqual(['id']);
  });

  it('lists the fields of an optional object', () => {
    const schema = {
      type: 'object',
      properties: { account: { anyOf: [{ $ref: '#/$defs/Account' }, { type: 'null' }] } },
      $defs: { Account: { type: 'object', properties: { id: { type: 'string' } } } },
    };
    expect(labelsOf(schema)).toEqual(['account', 'account.id']);
  });

  it.each(['anyOf', 'oneOf', 'allOf'])(
    'lists the fields of every %s branch, one two branches share once',
    (key) => {
      const schema = {
        type: 'object',
        properties: {
          event: {
            [key]: [
              { properties: { source: { properties: { id: {} } }, at: {} } },
              { properties: { source: { properties: { name: {} } }, level: {} } },
            ],
          },
        },
      };
      expect(labelsOf(schema)).toEqual([
        'event',
        'event.source',
        'event.source.id',
        'event.source.name',
        'event.at',
        'event.level',
      ]);
    },
  );

  it('lists one level of a schema that refers back to itself', () => {
    const Node = {
      type: 'object',
      properties: {
        value: { type: 'string' },
        next: { anyOf: [{ $ref: '#/$defs/Node' }, { type: 'null' }] },
      },
    };
    const oneLevel = ['tree', 'tree.value', 'tree.next'];
    expect(labelsOf({ properties: { tree: { $ref: '#/$defs/Node' } }, $defs: { Node } })).toEqual(
      oneLevel,
    );
    expect(labelsOf({ $ref: '#/$defs/Node', $defs: { Node } })).toEqual(['value', 'next']);
    expect(labelsOf({ properties: { value: {}, next: { $ref: '#' } } })).toEqual(['value', 'next']);
  });

  it('lists the fields of each of two siblings that share a definition', () => {
    const schema = {
      properties: { from: { $ref: '#/$defs/Account' }, to: { $ref: '#/$defs/Account' } },
      $defs: { Account: { properties: { id: {} } } },
    };
    expect(labelsOf(schema)).toEqual(['from', 'from.id', 'to', 'to.id']);
  });

  it('lists a field whose reference the schema does not hold, with nothing under it', () => {
    const schema = {
      properties: {
        far: { $ref: 'https://example.com/account.json' },
        gone: { $ref: '#/$defs/Gone' },
      },
    };
    expect(labelsOf(schema)).toEqual(['far', 'gone']);
  });

  it('yields nothing for a null / property-less / non-object schema', () => {
    expect(fieldPathsFromSchema(null)).toEqual([]);
    expect(fieldPathsFromSchema({ type: 'string' })).toEqual([]);
    expect(fieldPathsFromSchema(42)).toEqual([]);
  });
});
