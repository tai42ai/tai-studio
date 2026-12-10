import type { ApiClient } from '@tai42/api-client';
import { describe, expect, it, vi } from 'vitest';

import {
  presetsListKey,
  presetVersionsKey,
  stateAttachmentsKey,
  statesListKey,
  stateTemplatesKey,
  storageInfoKey,
  toolSchemaKey,
} from '../query-keys';
import { boundStateNames, inheritedBindingReads, stateBindingReads } from './binding-reads';

function stubApi() {
  const fns = {
    listStates: vi.fn().mockResolvedValue([]),
    listStateTemplates: vi.fn().mockResolvedValue([]),
    listStateAttachments: vi.fn().mockResolvedValue([]),
    getToolSchema: vi.fn().mockResolvedValue({ input: {}, output: {} }),
    getStorageInfo: vi.fn().mockResolvedValue({ present: false }),
    listTemplates: vi.fn().mockResolvedValue([]),
    listPresets: vi.fn().mockResolvedValue([]),
    listPresetVersions: vi.fn().mockResolvedValue([]),
  };
  return { api: fns as unknown as ApiClient, fns };
}

const signal = new AbortController().signal;

describe('stateBindingReads', () => {
  it('reads the states catalog under the shared key, passing the signal', async () => {
    const { api, fns } = stubApi();
    const { states } = stateBindingReads(api, 'x');

    expect(states.queryKey).toEqual(statesListKey);
    expect(states.enabled).toBe(true);
    await states.queryFn({ signal });
    expect(fns.listStates).toHaveBeenCalledWith(signal);
  });

  it('reads the state-template catalog under the shared key, passing the signal', async () => {
    const { api, fns } = stubApi();
    const { stateTemplates } = stateBindingReads(api, 'x');

    expect(stateTemplates.queryKey).toEqual(stateTemplatesKey);
    expect(stateTemplates.enabled).toBe(true);
    await stateTemplates.queryFn({ signal });
    expect(fns.listStateTemplates).toHaveBeenCalledWith(signal);
  });

  it("reads the tool's schema under the tool's key, only once a tool is chosen", async () => {
    const { api, fns } = stubApi();
    const { toolSchema } = stateBindingReads(api, 'x');

    expect(toolSchema.queryKey).toEqual(toolSchemaKey('x'));
    expect(toolSchema.enabled).toBe(true);
    expect(stateBindingReads(api, '').toolSchema.enabled).toBe(false);
    await toolSchema.queryFn({ signal });
    expect(fns.getToolSchema).toHaveBeenCalledWith('x', signal);
  });

  it("reads each bound state's attachments under the shared key, once the catalog lists it", async () => {
    const { api, fns } = stubApi();
    const reads = stateBindingReads(api, 'x').stateAttachments(
      ['counters', 'gone'],
      [{ name: 'counters' }],
    );

    expect(reads.map((read) => read.queryKey)).toEqual([
      stateAttachmentsKey('counters'),
      stateAttachmentsKey('gone'),
    ]);
    expect(reads.map((read) => read.enabled)).toEqual([true, false]);
    await reads[0]?.queryFn({ signal });
    expect(fns.listStateAttachments).toHaveBeenCalledWith('counters', signal);
  });

  it('carries the templated-text reads', () => {
    const { api } = stubApi();
    const reads = stateBindingReads(api, 'x');

    expect(reads.storage.queryKey).toEqual(storageInfoKey);
    expect(reads.templateNames({ present: true }).enabled).toBe(true);
  });
});

describe('inheritedBindingReads', () => {
  it('reads the preset list under the shared key, only once a tool is chosen', async () => {
    const { api, fns } = stubApi();
    const { presets } = inheritedBindingReads(api, 'x');

    expect(presets.queryKey).toEqual(presetsListKey);
    expect(presets.enabled).toBe(true);
    expect(inheritedBindingReads(api, '').presets.enabled).toBe(false);
    await presets.queryFn({ signal });
    expect(fns.listPresets).toHaveBeenCalledWith(signal);
  });

  it('reads the versions only when the preset list names the tool', async () => {
    const { api, fns } = stubApi();
    const { presetVersions } = inheritedBindingReads(api, 'x');

    expect(presetVersions(undefined).enabled).toBe(false);
    expect(presetVersions([{ name: 'y' }]).enabled).toBe(false);
    const read = presetVersions([{ name: 'y' }, { name: 'x' }]);
    expect(read.enabled).toBe(true);
    expect(read.queryKey).toEqual(presetVersionsKey('x'));
    await read.queryFn({ signal });
    expect(fns.listPresetVersions).toHaveBeenCalledWith('x', signal);
  });
});

describe('boundStateNames', () => {
  it('names each picked state once, in order', () => {
    const attach = (state: string) => ({
      state,
      templates: [],
      subject_expr: null,
      scope_expr: null,
      input_injections: [],
      updates: [],
    });
    expect(
      boundStateNames({ states: [attach('b'), attach(''), attach('a'), attach('b')] }),
    ).toEqual(['b', 'a']);
    expect(boundStateNames(null)).toEqual([]);
  });
});
