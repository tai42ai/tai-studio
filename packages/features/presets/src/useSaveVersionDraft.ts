/**
 * The save-new-version draft: it seeds every field from the preset's ACTIVE body,
 * tracks which fields the user changed, and sends ONLY those (an untouched field is
 * omitted so the route carries it forward; a cleared extensions list, schema, map or
 * state binding is sent as an explicit `[]` / `null`). The active binding is not on
 * the record — it rides the current version body, so it seeds asynchronously from the
 * version list and its dirtiness is gated on the seed so a pre-seed `null` never reads
 * as a user clear.
 */
import type {
  PresetDetail,
  PresetExtensionElement,
  SavePresetVersionBody,
  StateBinding,
  TemplatedText,
  ValidatePresetBody,
} from '@tai42/api-client';
import {
  invalidateBoundStateAttachments,
  type SchemaEditorDraft,
  toolsListKey,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import { presetDetailKey, presetsListKey, presetVersionsKey } from './keys';
import { jsonEqual, parseJsonObject } from './parse';

/** A stored map in the editor's shape: a plain string is the inline jq program. */
function mapSeed(stored: TemplatedText | string | null): TemplatedText | null {
  return typeof stored === 'string' ? { content: stored } : stored;
}

/** The input/output contract fields seeded from the active body, each with its dirtiness. */
function useIoDraftState(detail: PresetDetail) {
  const seedInputMap = useMemo(() => mapSeed(detail.input_map), [detail]);
  const seedOutputMap = useMemo(() => mapSeed(detail.output_map), [detail]);
  const [inputSchema, setInputSchema] = useState<SchemaEditorDraft>({
    schema: detail.input_schema,
    valid: true,
  });
  const [inputMap, setInputMap] = useState<TemplatedText | null>(seedInputMap);
  const [outputSchema, setOutputSchema] = useState<SchemaEditorDraft>({
    schema: detail.output_schema,
    valid: true,
  });
  const [outputMap, setOutputMap] = useState<TemplatedText | null>(seedOutputMap);
  const inputSchemaChanged = !jsonEqual(inputSchema.schema, detail.input_schema);
  const inputMapChanged = !jsonEqual(inputMap, seedInputMap);
  const outputSchemaChanged = !jsonEqual(outputSchema.schema, detail.output_schema);
  const outputMapChanged = !jsonEqual(outputMap, seedOutputMap);
  return {
    inputSchema,
    setInputSchema,
    inputMap,
    setInputMap,
    outputSchema,
    setOutputSchema,
    outputMap,
    setOutputMap,
    schemasValid: inputSchema.valid && outputSchema.valid,
    inputSchemaChanged,
    inputMapChanged,
    outputSchemaChanged,
    outputMapChanged,
    ioChanged: inputSchemaChanged || inputMapChanged || outputSchemaChanged || outputMapChanged,
  };
}

/** The seeded field state plus the per-field dirtiness the save/validate bodies read. */
function useVersionDraftState(detail: PresetDetail) {
  const api = useApi();
  const name = detail.name;

  // The active binding rides the current version body, so read the version list
  // (already cached by the version-history panel) and seed from the `is_current` row.
  const versionsQuery = useQuery({
    queryKey: presetVersionsKey(name),
    queryFn: ({ signal }) => api.listPresetVersions(name, signal),
  });
  const seedBinding = useMemo<StateBinding | null>(
    () => (versionsQuery.data ?? []).find((row) => row.is_current)?.body.state_binding ?? null,
    [versionsQuery.data],
  );
  const seedKwargsText = useMemo(() => JSON.stringify(detail.fixed_kwargs, null, 2), [detail]);
  const seedCombos = useMemo(() => detail.extensions.map((combo) => [...combo]), [detail]);
  const io = useIoDraftState(detail);

  const [kwargsText, setKwargsText] = useState(seedKwargsText);
  const [description, setDescription] = useState(detail.description);
  const [combos, setCombos] = useState<PresetExtensionElement[][]>(seedCombos);
  const [stateBinding, setStateBinding] = useState<StateBinding | null>(null);
  const [bindingSeeded, setBindingSeeded] = useState(false);
  const [kwargsError, setKwargsError] = useState<string | undefined>(undefined);
  const [extensionsValid, setExtensionsValid] = useState(true);
  const [kwargsRowsValid, setKwargsRowsValid] = useState(true);
  useEffect(() => {
    if (versionsQuery.isSuccess && !bindingSeeded) {
      setStateBinding(seedBinding);
      setBindingSeeded(true);
    }
  }, [versionsQuery.isSuccess, bindingSeeded, seedBinding]);

  const parsed = parseJsonObject(kwargsText);
  const kwargsChanged = 'error' in parsed ? true : !jsonEqual(parsed.value, detail.fixed_kwargs);
  const descriptionChanged = description !== detail.description;
  // An EDITED description emptied to blank is rejected by the route (422); block it
  // client-side. An UNTOUCHED description is never validated — it carries forward.
  const descriptionInvalid = descriptionChanged && description.trim() === '';
  const extensionsChanged = !jsonEqual(combos, detail.extensions);
  // Compared only once the binding has seeded — a pre-seed `null` is not a clear.
  const stateBindingChanged = bindingSeeded && !jsonEqual(stateBinding, seedBinding);
  const dirty =
    kwargsChanged || descriptionChanged || extensionsChanged || io.ioChanged || stateBindingChanged;
  const canValidate =
    !('error' in parsed) && io.schemasValid && extensionsValid && !descriptionInvalid;

  return {
    name,
    versionsQuery,
    kwargsText,
    setKwargsText,
    description,
    setDescription,
    combos,
    setCombos,
    ...io,
    stateBinding,
    setStateBinding,
    bindingSeeded,
    kwargsError,
    setKwargsError,
    extensionsValid,
    setExtensionsValid,
    kwargsRowsValid,
    setKwargsRowsValid,
    parsed,
    kwargsChanged,
    descriptionChanged,
    descriptionInvalid,
    extensionsChanged,
    stateBindingChanged,
    dirty,
    canValidate,
  };
}

/** The dry-run validation of a draft; an edit clears its verdict. */
function useVersionValidation(draft: ReturnType<typeof useVersionDraftState>) {
  const api = useApi();
  const { name, parsed } = draft;
  // The dry-run validate door in VERSION mode: the server carries base_tool +
  // description forward, so the draft sends only the MERGED editable fields plus name.
  const validate = useMutation({
    mutationFn: (body: ValidatePresetBody) => api.validatePreset(body),
  });
  const resetValidate = validate.reset;

  const draftSignature = JSON.stringify({
    kwargsText: draft.kwargsText,
    description: draft.description,
    combos: draft.combos,
    inputSchema: draft.inputSchema.schema,
    inputMap: draft.inputMap,
    outputSchema: draft.outputSchema.schema,
    outputMap: draft.outputMap,
    stateBinding: draft.stateBinding,
  });
  useEffect(() => {
    resetValidate();
  }, [draftSignature, resetValidate]);

  const runValidate = (): void => {
    if (!draft.kwargsRowsValid) return;
    if ('error' in parsed) {
      draft.setKwargsError(parsed.error);
      return;
    }
    draft.setKwargsError(undefined);
    validate.mutate({
      name,
      fixed_kwargs: parsed.value,
      // Mirror the write: a changed description is sent, an untouched one omitted.
      ...(draft.descriptionChanged ? { description: draft.description.trim() } : {}),
      // An empty list means "no combos", read under save-version (edit) semantics.
      extensions: draft.combos,
      input_schema: draft.inputSchema.schema,
      input_map: draft.inputMap,
      output_schema: draft.outputSchema.schema,
      output_map: draft.outputMap,
      // Send the edited binding (null when cleared) only when it changed.
      ...(draft.stateBindingChanged ? { state_binding: draft.stateBinding } : {}),
    });
  };

  return { validate, runValidate };
}

/** The seeded draft state plus the save/validate mutations and their submit handlers. */
export type SaveVersionDraft = ReturnType<typeof useSaveVersionDraft>;

export function useSaveVersionDraft(
  detail: PresetDetail,
  {
    onClose,
    onFailed,
  }: { readonly onClose: () => void; readonly onFailed: WriteLineEnds['failed'] },
) {
  const api = useApi();
  const queryClient = useQueryClient();
  const draft = useVersionDraftState(detail);
  const { name, parsed } = draft;

  const save = useMutation({
    mutationFn: (body: SavePresetVersionBody) => api.savePresetVersion(name, body),
    onSuccess: (_version, body) => {
      void queryClient.invalidateQueries({ queryKey: presetsListKey });
      void invalidateBoundStateAttachments(queryClient, body.state_binding ?? null);
      void queryClient.invalidateQueries({ queryKey: presetDetailKey(name) });
      void queryClient.invalidateQueries({ queryKey: presetVersionsKey(name) });
      void queryClient.invalidateQueries({ queryKey: toolsListKey });
      onClose();
    },
    onError: (error) => {
      onFailed({ error, scope: 'save version', about: `save a new version of preset ${name}` });
    },
  });
  const { validate, runValidate } = useVersionValidation(draft);

  const submit = (): void => {
    if (!draft.dirty) return;
    if (!draft.schemasValid || !draft.extensionsValid || draft.descriptionInvalid) return;
    // A half-edited kwarg row holds the text at its last VALID serialisation, which would
    // parse and carry the stale value forward; refuse so it can never be saved silently.
    if (!draft.kwargsRowsValid) return;
    if ('error' in parsed) {
      draft.setKwargsError(parsed.error);
      return;
    }
    draft.setKwargsError(undefined);
    save.mutate(changedFields(draft));
  };

  // A half-edited kwarg row blocks the dry-run Validate too, beside the schema/parse gates.
  return {
    ...draft,
    canValidate: draft.canValidate && draft.kwargsRowsValid,
    save,
    validate,
    submit,
    runValidate,
  };
}

/** The save body carrying ONLY the fields the user changed (kwargs already parsed OK). */
function changedFields(draft: ReturnType<typeof useVersionDraftState>): SavePresetVersionBody {
  const kwargs = 'error' in draft.parsed ? {} : draft.parsed.value;
  return {
    ...(draft.kwargsChanged ? { fixed_kwargs: kwargs } : {}),
    // A changed description sends its trimmed value; an untouched one is omitted.
    ...(draft.descriptionChanged ? { description: draft.description.trim() } : {}),
    // A cleared builder sends an explicit `[]`; the route clears the combos.
    ...(draft.extensionsChanged ? { extensions: draft.combos } : {}),
    // An untouched schema or map carries forward (omitted); an explicit clear sends `null`.
    ...(draft.inputSchemaChanged ? { input_schema: draft.inputSchema.schema } : {}),
    ...(draft.inputMapChanged ? { input_map: draft.inputMap } : {}),
    ...(draft.outputSchemaChanged ? { output_schema: draft.outputSchema.schema } : {}),
    ...(draft.outputMapChanged ? { output_map: draft.outputMap } : {}),
    // An untouched binding carries forward (omitted); a removed one sends `null`.
    ...(draft.stateBindingChanged ? { state_binding: draft.stateBinding } : {}),
  };
}
