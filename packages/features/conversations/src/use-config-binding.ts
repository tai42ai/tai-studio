/**
 * The state-binding data source for the conversation-config dialog: the SDK's binding
 * reads for a tool target, and a preset target's own binding, folded into the props
 * `StateBindingSection` spreads (`value`/`onChange` stay in the dialog).
 *
 * An agent target declares no input/output schema, so its binding offers no field
 * pickers and inherits nothing: its jq fields are authored as free text.
 */
import type { ConversationTargetKind, StateBinding } from '@tai42/api-client';
import { useInheritedStateBindingData } from '@tai42/studio-sdk';
import { useQueries, useQuery } from '@tanstack/react-query';

/** The catalog/schema queries for a config target's binding (`stateBinding`, the dialog's
 *  value), reduced to the props `StateBindingSection` needs, with the reads behind them. */
export function useConfigBinding(
  targetKind: ConversationTargetKind | undefined,
  targetName: string | undefined,
  stateBinding: StateBinding | null,
) {
  const { editor, reads } = useInheritedStateBindingData(
    { useQuery, useQueries },
    {
      tool: targetKind === 'tool' ? (targetName ?? '').trim() : '',
      stateBinding,
    },
  );
  return { ...editor, reads };
}
