/**
 * The reads a door screen runs to feed the state-binding editor: the states and
 * templates catalogs, the templates already attached to each state the binding names,
 * the stored-template list, the target tool's schema, and — for a
 * target that may be a preset — that preset's own binding. Each is a plain
 * {@link Read} descriptor the door's query stack runs, so every door keys, gates and
 * fetches them the same way while the SDK names no query library.
 */
import type { ApiClient, ToolSchema } from '@tai42/api-client';

import {
  presetsListKey,
  presetVersionsKey,
  stateAttachmentsKey,
  statesListKey,
  stateTemplatesKey,
  toolSchemaKey,
} from '../query-keys';
import { type TemplatedTextReads, templatedTextReads } from './templated-text-catalog';
import type { Read } from './types';

/** The editor's catalog, stored-template and schema reads. */
export interface StateBindingReads extends TemplatedTextReads {
  readonly states: Read<Awaited<ReturnType<ApiClient['listStates']>>>;
  readonly stateTemplates: Read<Awaited<ReturnType<ApiClient['listStateTemplates']>>>;
  /** Runs only once a tool is chosen. */
  readonly toolSchema: Read<ToolSchema>;
  /** One read per name in `states` (see {@link boundStateNames}), in order, each running
   *  only once the states read's data lists that state. */
  readonly stateAttachments: (
    states: readonly string[],
    catalog: readonly { readonly name: string }[] | undefined,
  ) => readonly Read<Awaited<ReturnType<ApiClient['listStateAttachments']>>>[];
}

/** The distinct states `binding` names, in order, skipping an attach whose state is unpicked. */
export function boundStateNames(
  binding: { readonly states: readonly { readonly state: string }[] } | null,
): string[] {
  const names = (binding?.states ?? []).map((attach) => attach.state).filter((s) => s !== '');
  return [...new Set(names)];
}

/** The editor's reads for a door whose target is `tool` ('' while none is chosen, or
 *  for a target that declares no schema). */
export function stateBindingReads(api: ApiClient, tool: string): StateBindingReads {
  return {
    ...templatedTextReads(api),
    states: {
      queryKey: statesListKey,
      queryFn: ({ signal }) => api.listStates(signal),
      enabled: true,
    },
    stateTemplates: {
      queryKey: stateTemplatesKey,
      queryFn: ({ signal }) => api.listStateTemplates(signal),
      enabled: true,
    },
    toolSchema: {
      queryKey: toolSchemaKey(tool),
      queryFn: ({ signal }) => api.getToolSchema(tool, signal),
      enabled: tool !== '',
    },
    stateAttachments: (states, catalog) =>
      states.map((name) => ({
        queryKey: stateAttachmentsKey(name),
        queryFn: ({ signal }) => api.listStateAttachments(name, signal),
        enabled: catalog?.some((state) => state.name === name) === true,
      })),
  };
}

/** The reads that find the binding a preset target carries. */
export interface InheritedBindingReads {
  /** Runs only once a tool is chosen. */
  readonly presets: Read<Awaited<ReturnType<ApiClient['listPresets']>>>;
  /** Runs only when the preset list names the tool: a plain tool has no versions. Takes
   *  the presets read's data. */
  readonly presetVersions: (
    presets: readonly { readonly name: string }[] | undefined,
  ) => Read<Awaited<ReturnType<ApiClient['listPresetVersions']>>>;
}

/** The target's own binding, inherited when the target is a preset. */
export function inheritedBindingReads(api: ApiClient, tool: string): InheritedBindingReads {
  return {
    presets: {
      queryKey: presetsListKey,
      queryFn: ({ signal }) => api.listPresets(signal),
      enabled: tool !== '',
    },
    presetVersions: (presets) => ({
      queryKey: presetVersionsKey(tool),
      queryFn: ({ signal }) => api.listPresetVersions(tool, signal),
      enabled: presets?.some((p) => p.name === tool) === true,
    }),
  };
}
