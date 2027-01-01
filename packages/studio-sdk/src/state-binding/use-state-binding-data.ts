/**
 * The state-binding editor's data, read the same way at every door: its reads run through the
 * door's own query stack, which the SDK does not hold, and folded into the editor's props.
 */
import type { StateBinding } from '@tai42/api-client';

import type { RefreshableRead } from '../components/failed-refresh-notice';
import { useApi } from '../hooks/useApi';
import type { JsonSchema } from '../schema-form/types';
import { boundStateNames, inheritedBindingReads, stateBindingReads } from './binding-reads';
import {
  type StateBindingEditorData,
  stateBindingEditorData,
  stateBindingRefreshReads,
} from './editor-data';
import type { Read } from './types';

/** One read's result; a TanStack query result satisfies it. */
export interface DoorReadResult<T> extends RefreshableRead {
  readonly data: T | undefined;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly isLoadingError: boolean;
}

/** The door's query stack: TanStack's `useQuery` and `useQueries`, as far as these reads need them. */
export interface DoorQueries {
  readonly useQuery: <T>(read: Read<T>) => DoorReadResult<T>;
  readonly useQueries: <T>(options: {
    readonly queries: readonly Read<T>[];
  }) => readonly DoorReadResult<T>[];
}

export interface StateBindingTarget {
  /** The target tool; '' while none is chosen, or for a target that declares no schema. */
  readonly tool: string;
  /** The form's binding; its states' attachments are read. */
  readonly stateBinding: StateBinding | null;
}

export interface StateBindingDoorData {
  readonly editor: StateBindingEditorData;
  /** The reads behind it, for the door's line of a failed re-read. */
  readonly reads: RefreshableRead[];
}

function useEditorReads(
  { useQuery, useQueries }: DoorQueries,
  { tool, stateBinding }: StateBindingTarget,
) {
  const reads = stateBindingReads(useApi(), tool);
  const states = useQuery(reads.states);
  const stateTemplates = useQuery(reads.stateTemplates);
  const storage = useQuery(reads.storage);
  const templateNames = useQuery(reads.templateNames(storage.data));
  const toolSchema = useQuery(reads.toolSchema);
  const boundStates = boundStateNames(stateBinding);
  const stateAttachments = useQueries({
    queries: reads.stateAttachments(boundStates, states.data),
  });
  return {
    tool,
    states,
    stateTemplates,
    boundStates,
    stateAttachments,
    storage,
    templateNames,
    toolSchema,
  };
}

/** The data of a door whose target cannot be a preset. */
export function useStateBindingData(
  queries: DoorQueries,
  {
    outputSchema,
    ...target
  }: StateBindingTarget & {
    /** The target's own output schema, which narrows the output root. */
    readonly outputSchema: JsonSchema | null;
  },
): StateBindingDoorData {
  const results = { ...useEditorReads(queries, target), outputSchema };
  return { editor: stateBindingEditorData(results), reads: stateBindingRefreshReads(results) };
}

/** The data of a door whose target may be a preset, the preset's own binding among it. */
export function useInheritedStateBindingData(
  queries: DoorQueries,
  target: StateBindingTarget,
): StateBindingDoorData {
  const { useQuery } = queries;
  const inherited = inheritedBindingReads(useApi(), target.tool);
  const editorReads = useEditorReads(queries, target);
  const presets = useQuery(inherited.presets);
  const presetVersions = useQuery(inherited.presetVersions(presets.data));
  const results = { ...editorReads, inherited: { presets, presetVersions } };
  return { editor: stateBindingEditorData(results), reads: stateBindingRefreshReads(results) };
}
