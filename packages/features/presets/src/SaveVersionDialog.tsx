/**
 * The SAVE-NEW-VERSION dialog. Pre-fills every field from the preset's ACTIVE body
 * and sends ONLY the fields the user changed (an untouched field is omitted so the
 * route carries the active value forward; a cleared extensions list is an explicit
 * `[]`, a cleared schema or map / removed binding an explicit `null`). Submit is
 * disabled until at least one field is dirty. The seed/dirty/mutation logic lives in
 * {@link useSaveVersionDraft}; this composes the fields.
 *
 * The active binding is not on the RECORD; it rides the current version body, so the
 * dialog reads the version list and prefills from the `is_current` row. A failed
 * version read withholds the binding editor behind a loud error rather than showing it
 * empty (which would read as "no binding").
 */
import type { PresetDetail } from '@tai42/api-client';
import {
  Button,
  Dialog,
  errorMessage,
  ErrorState,
  Field,
  type OwedEnd,
  Spinner,
  StateBindingSection,
  TextInput,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import type { ReactNode, SyntheticEvent } from 'react';

import { ExtensionsField } from './ExtensionsField';
import { PresetIoFields } from './PresetIoFields';
import { PresetKwargsEditor } from './PresetKwargsEditor';
import { usePresetEnvKeys } from './usePresetEnvKeys';
import { useSaveVersionDraft } from './useSaveVersionDraft';
import { useStateBindingSources } from './useStateBindingSources';
import { ValidateVerdict } from './verdict';

export function SaveVersionDialog({
  detail,
  onClose,
  onFailed,
  onNoted,
  onOwed,
}: {
  readonly detail: PresetDetail;
  readonly onClose: () => void;
  /** Told each refusal, for the page's seat once the dialog is gone. */
  readonly onFailed: WriteLineEnds['failed'];
  /** Told the notes a save's answer carries. */
  readonly onNoted: WriteLineEnds['noted'];
  /** Told the server's text of a save that landed with its cascades owed, the dialog closed. */
  readonly onOwed: OwedEnd;
}): ReactNode {
  const draft = useSaveVersionDraft(detail, { onClose, onFailed, onNoted, onOwed });
  const { reads: bindingReads, ...binding } = useStateBindingSources(
    detail.base_tool,
    draft.outputSchema.schema,
    draft.stateBinding,
  );
  // The dialog only opens for an existing preset (a base is always in play), so the
  // env-key read runs immediately; it fails closed to a bare variable input.
  const envKeys = usePresetEnvKeys(true);
  const { save, validate, versionsQuery, bindingSeeded, dirty, descriptionInvalid, canValidate } =
    draft;

  const onSubmit = (event: SyntheticEvent): void => {
    event.preventDefault();
    draft.submit();
  };

  return (
    <Dialog
      title={`Save version — ${detail.name}`}
      refreshReads={[versionsQuery, envKeys.read, ...bindingReads]}
      description="Author a new version. Only the fields you change are sent; the rest carry forward."
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <form
        onSubmit={onSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}
      >
        <PresetKwargsEditor
          hints={[]}
          value={draft.kwargsText}
          onChange={draft.setKwargsText}
          onValidityChange={draft.setKwargsRowsValid}
          error={draft.kwargsError}
          availableKeys={envKeys.availableKeys}
          keyPickingAvailable={envKeys.keyPickingAvailable}
          idPrefix="save-version-kwargs"
        />

        <Field
          label="Description"
          description="The tool's LLM-facing description. Leave it unchanged to carry the active one forward."
          error={descriptionInvalid ? 'A description is required.' : undefined}
        >
          <TextInput
            value={draft.description}
            onChange={(event) => {
              draft.setDescription(event.target.value);
            }}
            aria-required
          />
        </Field>

        <ExtensionsField
          value={draft.combos}
          onChange={draft.setCombos}
          onValidityChange={draft.setExtensionsValid}
        />

        <PresetIoFields
          inputSchema={draft.inputSchema}
          onInputSchemaChange={draft.setInputSchema}
          inputMap={draft.inputMap}
          onInputMapChange={draft.setInputMap}
          outputSchema={draft.outputSchema}
          onOutputSchemaChange={draft.setOutputSchema}
          outputMap={draft.outputMap}
          onOutputMapChange={draft.setOutputMap}
          inputSchemaDescription="An optional JSON Schema for what callers send. An input map needs one. Clear it to drop the schema; leave it to carry the current one forward."
          outputSchemaDescription="The JSON Schema enforced on this tool's structured output. Clear it to drop the schema; leave it to carry the current one forward."
          templates={binding.templatedTextTemplates}
          idPrefix="save-version"
        />

        {/* The active binding rides the current version body; a failed version read
            leaves it unseedable, so the editor is withheld behind a loud error with
            retry rather than shown empty. The section mounts only once seeded, so its
            disclosure opens correctly when the active binding is non-empty. */}
        {versionsQuery.isLoadingError ? (
          <ErrorState
            message={errorMessage(versionsQuery.error)}
            onRetry={() => void versionsQuery.refetch()}
          />
        ) : bindingSeeded ? (
          <StateBindingSection
            inputInjections
            outcomeOnlyOnTurn
            value={draft.stateBinding}
            onChange={draft.setStateBinding}
            {...binding}
          />
        ) : (
          <Spinner label="Loading state binding" />
        )}

        {save.isError ? <ErrorState message={errorMessage(save.error)} /> : null}

        {/* Dry-run verdict: a request failure is loud; otherwise the server's
            valid/invalid verdict renders — the invalid message verbatim. */}
        {validate.isError ? (
          <ErrorState message={errorMessage(validate.error)} />
        ) : validate.data !== undefined ? (
          <ValidateVerdict valid={validate.data.valid} error={validate.data.error} />
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={draft.runValidate}
            disabled={!canValidate}
            pending={validate.isPending}
            pendingLabel="Validating draft"
          >
            Validate
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={
              !dirty ||
              !draft.schemasValid ||
              !draft.extensionsValid ||
              !draft.kwargsRowsValid ||
              descriptionInvalid
            }
            pending={save.isPending}
            pendingLabel="Saving version"
          >
            Save as new version
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
