import type { StateBinding, StateListItem, StateTemplateListItem } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { statesCatalogFromList, templatesCatalogFromList } from './build-catalog';
import { stateBindingEditorData } from './editor-data';
import { templatedTextCatalog } from './templated-text-catalog';

const states = [{ name: 'counters' }, { name: 'notes' }] as unknown as StateListItem[];
const stateTemplates = [
  { name: 'tally', description: '', template_jq: null },
] as unknown as StateTemplateListItem[];

const settled = { isPending: false, isError: false, error: null };
const pending = { data: undefined, isPending: true, isError: false, error: null };
const failed = (error: Error) => ({ data: undefined, isPending: false, isError: true, error });

const schema = {
  input: { type: 'object', properties: { city: { type: 'string' } } },
  output: { type: 'object', properties: { total: { type: 'number' } } },
};

function args(over: Partial<Parameters<typeof stateBindingEditorData>[0]> = {}) {
  return {
    tool: 'x',
    states: { data: states, ...settled },
    stateTemplates: { data: stateTemplates, ...settled },
    boundStates: [],
    stateAttachments: [],
    storage: { data: { present: true }, ...settled, refetch: () => undefined },
    templateNames: { data: ['t1'], ...settled, refetch: () => undefined },
    toolSchema: { data: schema, isPending: false, isError: false },
    ...over,
  };
}

const binding = { attaches: [] } as unknown as StateBinding;

describe('stateBindingEditorData', () => {
  it('builds the catalogs from the read data', () => {
    const data = stateBindingEditorData(args());

    expect(data.statesCatalog).toEqual(statesCatalogFromList(states, new Map()));
    expect(data.templatesCatalog).toEqual(templatesCatalogFromList(stateTemplates));
    expect(data.loading).toBe(false);
    expect(data.error).toBeUndefined();
  });

  it('carries the templates attached to each state the binding names', () => {
    const data = stateBindingEditorData(
      args({
        boundStates: ['counters'],
        stateAttachments: [{ data: [{ template: 'tally' }], ...settled }],
      }),
    );

    expect(data.statesCatalog).toEqual([
      { name: 'counters', attachments: { status: 'ready', templates: ['tally'] } },
      { name: 'notes' },
    ]);
  });

  it("carries a bound state's attachments read while it loads or after it fails", () => {
    const data = stateBindingEditorData(
      args({
        boundStates: ['counters', 'notes'],
        stateAttachments: [pending, failed(new Error('attachments down'))],
      }),
    );

    expect(data.statesCatalog).toEqual([
      { name: 'counters', attachments: { status: 'loading' } },
      { name: 'notes', attachments: { status: 'error', message: 'attachments down' } },
    ]);
  });

  it('raises when the attachments reads do not match the bound states', () => {
    expect(() => stateBindingEditorData(args({ boundStates: ['counters'] }))).toThrow(
      '0 attachments reads for 1 bound states',
    );
  });

  it('offers empty catalogs and loads while either catalog pends', () => {
    expect(stateBindingEditorData(args({ states: pending }))).toMatchObject({
      statesCatalog: [],
      loading: true,
    });
    expect(stateBindingEditorData(args({ stateTemplates: pending }))).toMatchObject({
      templatesCatalog: [],
      loading: true,
    });
  });

  it("reports the first failed catalog's message", () => {
    expect(stateBindingEditorData(args({ states: failed(new Error('states down')) })).error).toBe(
      'states down',
    );
    expect(
      stateBindingEditorData(args({ stateTemplates: failed(new Error('templates down')) })).error,
    ).toBe('templates down');
  });

  it("offers the schema's input and output fields", () => {
    const { sources } = stateBindingEditorData(args());

    expect(sources).toEqual({
      input: [{ path: ['city'], label: 'city' }],
      output: [{ path: ['total'], label: 'total' }],
      loading: false,
      error: undefined,
    });
  });

  it("narrows the output root with the target's own output schema", () => {
    const outputSchema = {
      type: 'object' as const,
      properties: { n: { type: 'number' as const } },
    };
    const { sources } = stateBindingEditorData(args({ outputSchema }));

    expect(sources?.output).toEqual([{ path: ['n'], label: 'n' }]);
    expect(sources?.input).toEqual([{ path: ['city'], label: 'city' }]);
  });

  it('loads the fields only while a chosen tool pends', () => {
    expect(stateBindingEditorData(args({ toolSchema: pending })).sources?.loading).toBe(true);
    expect(stateBindingEditorData(args({ tool: '', toolSchema: pending })).sources).toEqual({
      input: [],
      output: [],
      loading: false,
      error: undefined,
    });
  });

  it('notes a failed schema read', () => {
    const toolSchema = { data: undefined, isPending: false, isError: true };
    expect(stateBindingEditorData(args({ toolSchema })).sources?.error).toBe(
      "Couldn't load the tool's fields.",
    );
  });

  it("inherits the current version's binding", () => {
    const presetVersions = {
      data: [
        { is_current: false, body: { state_binding: null } },
        { is_current: true, body: { state_binding: binding } },
      ],
    };
    expect(stateBindingEditorData(args({ presetVersions })).inherited).toBe(binding);
  });

  it('inherits nothing with no current version or no version read', () => {
    const presetVersions = { data: [{ is_current: false, body: { state_binding: binding } }] };
    expect(stateBindingEditorData(args({ presetVersions })).inherited).toBeNull();
    expect(
      stateBindingEditorData(args({ presetVersions: { data: undefined } })).inherited,
    ).toBeNull();
    expect(stateBindingEditorData(args()).inherited).toBeNull();
  });

  it('builds the templated-text catalog from the storage and template-name reads', () => {
    const a = args();
    const { onRetry, ...expected } = templatedTextCatalog(a.storage, a.templateNames);
    const catalog = stateBindingEditorData(a).templatedTextTemplates;

    expect(catalog).toMatchObject(expected);
    expect(typeof onRetry).toBe('function');
    expect(typeof catalog.onRetry).toBe('function');
  });
});
