/**
 * The create-preset submit orchestration: the create write and the dry-run validate,
 * the shared body build (with the loud kwargs parse), and the versioning-off derivation.
 * Both writes hit the same versioning store, so once either reveals it off the other is
 * certain to refuse too.
 */
import type { CreatePresetBody } from '@tai42/api-client';
import { isFeatureDisabled, useApi, type WriteLineEnds } from '@tai42/studio-sdk';

import { parseJsonObject } from './parse';
import { buildCreatePresetBody } from './preset-body';
import { useCreatePreset } from './useCreatePreset';
import { useDryRun, type VersionFields } from './useDryRun';

/** The editable create-form values the submit/validate bodies are built from. */
export interface CreateDraft extends VersionFields {
  readonly name: string;
  readonly base: string | null;
  readonly extensionsValid: boolean;
  /** Whether the fixed-kwargs editor's rows are all valid; a half-edited row blocks submit. */
  readonly kwargsRowsValid: boolean;
}

/** The create/validate mutations plus the submit handlers and versioning-off state. */
export type PresetMutations = ReturnType<typeof usePresetMutations>;

/**
 * Build the create body, or `null` when `fixed_kwargs` does not parse (the parser
 * message is surfaced on the field via `setKwargsError`). Shared by submit + validate.
 */
function buildDraftBody(
  draft: CreateDraft,
  parsed: ReturnType<typeof parseJsonObject>,
  setKwargsError: (message: string | undefined) => void,
): CreatePresetBody | null {
  if ('error' in parsed) {
    setKwargsError(parsed.error);
    return null;
  }
  setKwargsError(undefined);
  return buildCreatePresetBody({
    name: draft.name,
    base: draft.base,
    description: draft.description,
    fixedKwargs: parsed.value,
    combos: draft.combos,
    inputSchema: draft.inputSchema.schema,
    inputMap: draft.inputMap,
    outputSchema: draft.outputSchema.schema,
    outputMap: draft.outputMap,
    stateBinding: draft.stateBinding,
  });
}

/** Both schema editors hold a parseable schema (or none). */
export function draftSchemasValid(draft: CreateDraft): boolean {
  return draft.inputSchema.valid && draft.outputSchema.valid;
}

/** The submit/validate gates: which required fields are missing, and whether a validate can run. */
function draftGates(draft: CreateDraft, parsed: ReturnType<typeof parseJsonObject>) {
  const nameMissing = draft.name.trim() === '';
  const baseMissing = draft.base === null || draft.base === '';
  const descriptionMissing = draft.description.trim() === '';
  // A parseable, structurally-valid draft (submit adds no dirtiness gate for a create).
  const canValidate =
    !nameMissing &&
    !baseMissing &&
    draftSchemasValid(draft) &&
    draft.extensionsValid &&
    draft.kwargsRowsValid &&
    !('error' in parsed);
  return { nameMissing, baseMissing, descriptionMissing, canValidate };
}

export function usePresetMutations({
  draft,
  tags,
  onClose,
  onCreated,
  onFailed,
  setKwargsError,
}: {
  readonly draft: CreateDraft;
  readonly tags: string[];
  readonly onClose: () => void;
  readonly onCreated: (name: string) => void;
  readonly onFailed: WriteLineEnds['failed'];
  readonly setKwargsError: (message: string | undefined) => void;
}) {
  const api = useApi();

  const create = useCreatePreset({ tags, onClose, onCreated, onFailed });

  // Tags are no part of the dry run: they do not ride the create/validate body (they land in
  // the overlay post-create), so editing them must not clear a verdict.
  const validate = useDryRun((body: CreatePresetBody) => api.validatePreset(body), draft, {
    name: draft.name,
    base: draft.base,
  });

  const parsed = parseJsonObject(draft.kwargsText);
  const { nameMissing, baseMissing, descriptionMissing, canValidate } = draftGates(draft, parsed);

  const submit = (): void => {
    // A submit starts with no verdict of an earlier save.
    create.reset();
    // Name, base, AND description each gate the create (an empty description 422s).
    if (nameMissing || baseMissing || descriptionMissing) return;
    if (!draftSchemasValid(draft) || !draft.extensionsValid) return;
    // A half-edited kwarg row holds the text at its last VALID serialisation, which would
    // parse and bake the stale value; refuse so it can never be saved silently.
    if (!draft.kwargsRowsValid) return;
    const body = buildDraftBody(draft, parsed, setKwargsError);
    if (body !== null) create.mutate(body);
  };

  const runValidate = (): void => {
    if (!draft.kwargsRowsValid) return;
    const body = buildDraftBody(draft, parsed, setKwargsError);
    if (body !== null) validate.mutate(body);
  };

  // Create and validate both write to the versioning store: once either reveals it off
  // (501 `versioning-not-configured`) the other is certain to refuse too.
  const versioningRefusal = [create.error, validate.error].find(isFeatureDisabled);
  const versioningDisabled = versioningRefusal !== undefined;

  return {
    create,
    validate,
    canValidate,
    submit,
    runValidate,
    versioningDisabled,
    versioningRefusal,
  };
}
