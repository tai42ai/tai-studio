/**
 * The state-binding data source for the conversation-config dialog: the SDK's binding
 * reads for a tool target, and a preset target's own binding, folded into the props
 * `StateBindingSection` spreads (`value`/`onChange` stay in the dialog).
 *
 * An agent target declares no input/output schema, so its binding offers no field
 * pickers and inherits nothing: its jq fields are authored as free text.
 */
import type { ConversationTargetKind, StateBinding } from '@tai42/api-client';
import {
  boundStateNames,
  inheritedBindingReads,
  stateBindingEditorData,
  stateBindingReads,
  useApi,
} from '@tai42/studio-sdk';
import { useQueries, useQuery } from '@tanstack/react-query';

/** The catalog/schema queries for a config target's binding (`stateBinding`, the dialog's
 *  value), reduced to the props `StateBindingSection` needs, with the reads behind them. */
export function useConfigBinding(
  targetKind: ConversationTargetKind | undefined,
  targetName: string | undefined,
  stateBinding: StateBinding | null,
) {
  const api = useApi();
  const tool = targetKind === 'tool' ? (targetName ?? '').trim() : '';
  const reads = stateBindingReads(api, tool);
  const inherited = inheritedBindingReads(api, tool);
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
  return {
    ...stateBindingEditorData({
      tool,
      states,
      stateTemplates,
      boundStates,
      stateAttachments,
      storage,
      templateNames,
      toolSchema,
      inherited: { presets, presetVersions },
    }),
    /** The reads behind the sources, for the dialog's line of a failed re-read. */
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
