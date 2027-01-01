/**
 * The state-binding data source for the add-schedule dialog: the SDK's binding reads
 * for the scheduled tool and, when it is a preset, that preset's own binding, folded
 * into a ready-to-spread `bindingProps` for `StateBindingSection` (value/onChange stay
 * local).
 */
import type { StateBinding } from '@tai42/api-client';
import { useInheritedStateBindingData } from '@tai42/studio-sdk';
import { useQueries, useQuery } from '@tanstack/react-query';

/** The catalog/schema queries for a scheduled tool's binding (`stateBinding`, the dialog's
 *  value), reduced to the props `StateBindingSection` needs. `value`/`onChange` are owned
 *  by the dialog. */
export function useScheduleBinding(tool: string | null, stateBinding: StateBinding | null) {
  const { editor: bindingProps, reads } = useInheritedStateBindingData(
    { useQuery, useQueries },
    { tool: tool ?? '', stateBinding },
  );

  // The door-contract jq fields author templated text too, so they reuse the same
  // stored-template catalog the binding editor already resolved.
  return {
    bindingProps,
    templatedTextTemplates: bindingProps.templatedTextTemplates,
    /** The binding's reads, for the dialog's line of a failed re-read. */
    reads,
  };
}
