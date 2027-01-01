/**
 * The state-binding editor's data sources for a preset: the SDK's binding reads for the
 * base tool, folded into the props `StateBindingSection` spreads. Backs the section on
 * both the create form and the save-version dialog. The preset's own output_schema,
 * when set, narrows the output root. A preset's base is never a preset, so nothing is
 * inherited.
 */
import type { StateBinding } from '@tai42/api-client';
import { type JsonSchema, useStateBindingData } from '@tai42/studio-sdk';
import { useQueries, useQuery } from '@tanstack/react-query';

/** The binding reads for `base` and the states `stateBinding` (the form's value) names. */
export function useStateBindingSources(
  base: string | null,
  outputSchema: JsonSchema | null,
  stateBinding: StateBinding | null,
) {
  const { editor, reads } = useStateBindingData(
    { useQuery, useQueries },
    { tool: base ?? '', outputSchema, stateBinding },
  );
  return { ...editor, reads };
}
