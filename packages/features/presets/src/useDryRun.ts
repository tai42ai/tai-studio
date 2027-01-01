/**
 * The dry run of a preset draft: the server's own pre-store verdict, without a write. Its
 * verdict is cleared by any edit of a field its body carries, since a stale verdict lies.
 */
import type {
  PresetExtensionElement,
  PresetValidation,
  StateBinding,
  TemplatedText,
} from '@tai42/api-client';
import type { SchemaEditorDraft } from '@tai42/studio-sdk';
import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';

/** The fields of a draft a version's body is built from. */
export interface VersionFields {
  readonly description: string;
  readonly combos: PresetExtensionElement[][];
  readonly kwargsText: string;
  readonly inputSchema: SchemaEditorDraft;
  readonly inputMap: TemplatedText | null;
  readonly outputSchema: SchemaEditorDraft;
  readonly outputMap: TemplatedText | null;
  readonly stateBinding: StateBinding | null;
}

/** `identity` holds the draft's fields the body carries beside a version's. */
export function useDryRun<Body>(
  run: (body: Body) => Promise<PresetValidation>,
  draft: VersionFields,
  identity: { readonly name?: string; readonly base?: string | null } = {},
) {
  const validate = useMutation({ mutationFn: run });
  const resetValidate = validate.reset;

  const signature = JSON.stringify({
    ...identity,
    description: draft.description,
    combos: draft.combos,
    kwargsText: draft.kwargsText,
    inputSchema: draft.inputSchema.schema,
    inputMap: draft.inputMap,
    outputSchema: draft.outputSchema.schema,
    outputMap: draft.outputMap,
    stateBinding: draft.stateBinding,
  });
  useEffect(() => {
    resetValidate();
  }, [signature, resetValidate]);

  return validate;
}
