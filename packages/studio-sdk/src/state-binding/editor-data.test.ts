import type { StateBinding, StateListItem, StateTemplateListItem } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { statesCatalogFromList, templatesCatalogFromList } from './build-catalog';
import { stateBindingEditorData, stateBindingRefreshReads } from './editor-data';
import { templatedTextCatalog } from './templated-text-catalog';

const states = [
  { name: 'counters', owner: 'ann' },
  { name: 'notes', owner: 'bo' },
] as unknown as StateListItem[];
const stateTemplates = [
  { name: 'tally', description: '', template_jq: null },
] as unknown as StateTemplateListItem[];

const tallyAttached = { status: 'ready', templates: [{ name: 'tally', templateJq: [] }] };

const settled = { isPending: false, isError: false, isLoadingError: false, error: null };
const pending = {
  data: undefined,
  isPending: true,
  isError: false,
  isLoadingError: false,
  error: null,
};
const failed = (error: Error) => ({
  data: undefined,
  isPending: false,
  isError: true,
  isLoadingError: true,
  error,
});
const presets = { isLoadingError: false, error: null };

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
    toolSchema: { data: schema, isPending: false, isLoadingError: false, error: null },
    ...over,
  };
}

const binding = { attaches: [] } as unknown as StateBinding;

describe('stateBindingEditorData', () => {
  it('builds the catalogs from the read data', () => {
    const a = args();
    const data = stateBindingEditorData(a);

    expect(data.statesCatalog).toEqual(statesCatalogFromList(states, new Map()));
    expect(data.templatesCatalog).toEqual(templatesCatalogFromList(stateTemplates));
    expect(data.loading).toBe(false);
    expect(data.catalogReads).toEqual([a.states, a.stateTemplates]);
  });

  it('carries the templates attached to each state the binding names', () => {
    const data = stateBindingEditorData(
      args({
        boundStates: ['counters'],
        stateAttachments: [{ data: [{ template: 'tally', attached: null }], ...settled }],
      }),
    );

    expect(data.statesCatalog).toEqual([
      { name: 'counters', owner: 'ann', attachments: tallyAttached },
      { name: 'notes', owner: 'bo' },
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
      { name: 'counters', owner: 'ann', attachments: { status: 'loading' } },
      { name: 'notes', owner: 'bo', attachments: { status: 'error', message: 'attachments down' } },
    ]);
  });

  it("keeps a bound state's attachments over a failed re-read", () => {
    const data = stateBindingEditorData(
      args({
        boundStates: ['counters'],
        stateAttachments: [
          { data: [{ template: 'tally', attached: null }], ...settled, error: new Error('down') },
        ],
      }),
    );

    expect(data.statesCatalog[0]).toEqual({
      name: 'counters',
      owner: 'ann',
      attachments: tallyAttached,
    });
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

  it('hands the editor a failed catalog read, which it says with Retry', () => {
    const statesFailed = failed(new Error('states down'));
    expect(stateBindingEditorData(args({ states: statesFailed })).catalogReads).toContain(
      statesFailed,
    );
  });

  it("offers the schema's input and output fields", () => {
    const a = args();
    const { sources } = stateBindingEditorData(a);

    expect(sources).toEqual({
      input: [{ path: ['city'], label: 'city' }],
      output: [{ path: ['total'], label: 'total' }],
      loading: false,
      reads: [a.toolSchema],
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
      reads: [pending],
    });
  });

  it("inherits the current version's binding", () => {
    const presetVersions = {
      ...settled,
      data: [
        { is_current: false, body: { state_binding: null } },
        { is_current: true, body: { state_binding: binding } },
      ],
    };
    const data = stateBindingEditorData(args({ inherited: { presets, presetVersions } }));
    expect(data.inherited).toBe(binding);
    expect(data.inheritedReads).toEqual([presets, presetVersions]);
  });

  it('inherits nothing with no current version or no version read', () => {
    const presetVersions = {
      ...settled,
      data: [{ is_current: false, body: { state_binding: binding } }],
    };
    expect(
      stateBindingEditorData(args({ inherited: { presets, presetVersions } })).inherited,
    ).toBeNull();
    expect(
      stateBindingEditorData(args({ inherited: { presets, presetVersions: pending } })).inherited,
    ).toBeNull();
    const none = stateBindingEditorData(args());
    expect(none.inherited).toBeNull();
    expect(none.inheritedReads).toEqual([]);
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

describe('stateBindingRefreshReads', () => {
  const read = () => ({ isRefetchError: false, error: null, refetch: () => Promise.resolve() });
  const reads = {
    states: read(),
    stateTemplates: read(),
    stateAttachments: [read(), read()],
    storage: read(),
    templateNames: read(),
    toolSchema: read(),
  };

  it('lists every read behind the editor, each attachments read among them', () => {
    expect(stateBindingRefreshReads(reads)).toEqual([
      reads.states,
      reads.stateTemplates,
      reads.storage,
      reads.templateNames,
      reads.toolSchema,
      ...reads.stateAttachments,
    ]);
  });

  it("adds a preset target's inherited-binding reads where the door makes them", () => {
    const inherited = { presets: read(), presetVersions: read() };
    expect(stateBindingRefreshReads({ ...reads, inherited }).slice(-2)).toEqual([
      inherited.presets,
      inherited.presetVersions,
    ]);
  });
});
