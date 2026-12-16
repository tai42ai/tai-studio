/**
 * The state-binding editor's data sources for a preset: the SDK's binding reads for the
 * base tool, folded into the props `StateBindingSection` spreads. Backs the section on
 * both the create form and the save-version dialog. The preset's own output_schema,
 * when set, narrows the output root. A preset's base is never a preset, so nothing is
 * inherited.
 */
import type { StateBinding } from '@tai42/api-client';
import {
  boundStateNames,
  type JsonSchema,
  stateBindingEditorData,
  stateBindingReads,
  useApi,
} from '@tai42/studio-sdk';
import { useQueries, useQuery } from '@tanstack/react-query';

/** The prop bundle a `StateBindingSection` consumes (minus `value`/`onChange`). */
export type StateBindingSources = ReturnType<typeof useStateBindingSources>;

/** The binding reads for `base` and the states `stateBinding` (the form's value) names. */
export function useStateBindingSources(
  base: string | null,
  outputSchema: JsonSchema | null,
  stateBinding: StateBinding | null,
) {
  const api = useApi();
  const tool = base ?? '';
  const reads = stateBindingReads(api, tool);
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
    ...stateBindingEditorData({
      tool,
      outputSchema,
      states,
      stateTemplates,
      boundStates,
      stateAttachments,
      storage,
      templateNames,
      toolSchema,
    }),
    /** The reads behind the sources, for the hosting dialog's line of a failed re-read. */
    reads: [states, stateTemplates, storage, templateNames, toolSchema, ...stateAttachments],
  };
}
