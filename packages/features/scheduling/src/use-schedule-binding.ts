/**
 * The state-binding data source for the add-schedule dialog: the SDK's binding reads
 * for the scheduled tool and, when it is a preset, that preset's own binding, folded
 * into a ready-to-spread `bindingProps` for `StateBindingSection` (value/onChange stay
 * local).
 */
import type { StateBinding } from '@tai42/api-client';
import {
  boundStateNames,
  inheritedBindingReads,
  stateBindingEditorData,
  stateBindingReads,
  useApi,
} from '@tai42/studio-sdk';
import { useQueries, useQuery } from '@tanstack/react-query';

/** The catalog/schema queries for a scheduled tool's binding (`stateBinding`, the dialog's
 *  value), reduced to the props `StateBindingSection` needs. `value`/`onChange` are owned
 *  by the dialog. */
export function useScheduleBinding(tool: string | null, stateBinding: StateBinding | null) {
  const api = useApi();
  const target = tool ?? '';
  const reads = stateBindingReads(api, target);
  const inherited = inheritedBindingReads(api, target);
  const states = useQuery(reads.states);
  const stateTemplates = useQuery(reads.stateTemplates);
  const storage = useQuery(reads.storage);
  const templateNames = useQuery(reads.templateNames(storage.data));
  const toolSchema = useQuery(reads.toolSchema);
  const boundStates = boundStateNames(stateBinding);
  const stateAttachments = useQueries({
    queries: reads.stateAttachments(boundStates, states.data),
  });
  const presets = useQuery(inherited.presets);
  const presetVersions = useQuery(inherited.presetVersions(presets.data));
  const bindingProps = stateBindingEditorData({
    tool: target,
    states,
    stateTemplates,
    boundStates,
    stateAttachments,
    storage,
    templateNames,
    toolSchema,
    inherited: { presets, presetVersions },
  });

  // The door-contract jq fields author templated text too, so they reuse the same
  // stored-template catalog the binding editor already resolved.
  return {
    bindingProps,
    templatedTextTemplates: bindingProps.templatedTextTemplates,
    /** The binding's reads, for the dialog's line of a failed re-read. */
    reads: [
      states,
      stateTemplates,
      storage,
      templateNames,
      toolSchema,
      ...stateAttachments,
      presets,
      presetVersions,
    ],
  };
}
