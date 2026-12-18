/**
 * A form question's answer: the value being filled, its checks, and the reactions that update it
 * while it is open.
 */
import type { FormOption, FormPage, FormReactions, FormUpdate } from '@tai42/api-client';
import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';

import { isRecord } from '../../guards';
import { changedTopLevelKeys } from '../../schema-form/changed-fields';
import { errorPathField, firstPageWithError } from '../../schema-form/error-pages';
import { schemaWithSendOptions, withFoldedUpdate } from '../../schema-form/offered-choices';
import { fieldNamesOf } from '../../schema-form/page-elements';
import type { JsonSchema, SchemaFormErrors } from '../../schema-form/types';
import { validateAgainstSchema } from '../../schema-form/validate';
import type { AnswerRendererProps, FormFieldWords } from './answer-schema';
import { formFieldWording, initialFormValue, nonBlankString, wordingOf } from './answer-schema';
import { parseFormPayload } from './form-payload';
import { SinglePageForm, SteppedForm } from './form-surfaces';
import { MalformedPayload } from './malformed-payload';
import { useLatestReaction } from './use-latest-reaction';

export interface FormAnswerProps extends AnswerRendererProps {
  /** A submit began, before the form's own checks. */
  readonly onSubmitStart: () => void;
}

export function FormAnswer({
  interaction,
  onSubmit,
  onSubmitStart,
  disabled,
}: FormAnswerProps): ReactNode {
  const parsed = parseFormPayload(interaction);
  if ('malformed' in parsed) return <MalformedPayload message={parsed.malformed} />;
  // The form's caller words off the one `wording` catalogue: `back` labels the stepped
  // form's Back button, `submit` the single-page form's terminal button, `update_failed`
  // the could-not-update line, `step_progress` the stepped form's progress line, and
  // `fields` the per-field words the SchemaForm, the validator and the readback draw.
  const form = wordingOf(interaction)?.form;
  return (
    <SchemaFormAnswer
      interactionId={interaction.interaction_id}
      schema={parsed.schema}
      values={parsed.values}
      options={parsed.options}
      pages={parsed.pages}
      reactions={parsed.reactions}
      backLabel={nonBlankString(form?.back)}
      submitLabel={nonBlankString(form?.submit)}
      updateFailedLabel={nonBlankString(form?.update_failed)}
      stepProgressLabel={nonBlankString(form?.step_progress)}
      fieldWording={formFieldWording(form?.fields)}
      onSubmit={onSubmit}
      onSubmitStart={onSubmitStart}
      disabled={disabled}
    />
  );
}

interface SchemaFormAnswerProps {
  readonly interactionId: string;
  readonly schema: JsonSchema;
  readonly values: Record<string, unknown>;
  readonly options: Record<string, readonly FormOption[]>;
  readonly pages: readonly FormPage[];
  readonly reactions: FormReactions;
  /** The caller's Back-button label (`wording.form.back`); absent shows "Back". */
  readonly backLabel: string | undefined;
  /** The caller's single-page submit label (`wording.form.submit`); absent shows "Submit". */
  readonly submitLabel: string | undefined;
  /**
   * The caller's could-not-update line (`wording.form.update_failed`), its `{reason}` filled
   * with the server door's reason; absent shows "The form could not update: <message>".
   */
  readonly updateFailedLabel: string | undefined;
  /**
   * The caller's progress line (`wording.form.step_progress`), its `{step}` / `{steps}`
   * filled; absent shows "Step <step> of <steps>".
   */
  readonly stepProgressLabel: string | undefined;
  /** Per-field words (`wording.form.fields`): the form's field words and the readback's. */
  readonly fieldWording: Readonly<Record<string, FormFieldWords>> | undefined;
  readonly onSubmit: (answer: unknown) => void;
  readonly onSubmitStart: () => void;
  readonly disabled: boolean;
}

function SchemaFormAnswer({
  interactionId,
  schema,
  values,
  options: initialOptions,
  pages,
  reactions,
  backLabel,
  submitLabel,
  updateFailedLabel,
  stepProgressLabel,
  fieldWording,
  onSubmit,
  onSubmitStart,
  disabled,
}: SchemaFormAnswerProps): ReactNode {
  // Per-send options may be REPLACED by a reaction while the form is open, so
  // they are state, not a prop: the control re-renders against the current option set.
  const [options, setOptions] = useState(initialOptions);
  // The schema the controls and the validator both use: the published schema with each
  // re-optioned property's enum set to this send's values. Prefilled `values` seed the
  // initial value on top.
  const effectiveSchema = useMemo(() => schemaWithSendOptions(schema, options), [schema, options]);
  const [value, setValue] = useState<unknown>(() => initialFormValue(effectiveSchema, values));
  const [validationErrors, setValidationErrors] = useState<SchemaFormErrors>({});
  // Per-field messages a reaction returned (kept apart from the client validation bag so a
  // reaction that returns no errors clears its own prior ones without wiping a live
  // client-validation error).
  const [reactionErrors, setReactionErrors] = useState<SchemaFormErrors>({});
  // The reactions' `display` updates merged so far, keyed by slot — this is how a computed
  // total (a display slot, not a special case) or a changed picture is shown.
  const [reactionDisplay, setReactionDisplay] = useState<FormUpdate['display']>({});
  const [step, setStep] = useState(0);

  const applyUpdate = (update: FormUpdate): void => {
    if (Object.keys(update.values).length > 0 || Object.keys(update.options).length > 0) {
      setValue((current: unknown) => withFoldedUpdate(schema, current, update));
    }
    if (Object.keys(update.options).length > 0) {
      setOptions((current) => ({ ...current, ...update.options }));
    }
    setReactionErrors(update.errors);
    if (Object.keys(update.display).length > 0) {
      setReactionDisplay((current) => ({ ...current, ...update.display }));
    }
  };

  const {
    fire: fireReaction,
    reacting,
    failure: reactionError,
    clearFailure,
  } = useLatestReaction(interactionId, applyUpdate);

  const objectValue = isRecord(value) ? value : {};
  const errors: SchemaFormErrors = { ...validationErrors, ...reactionErrors };
  const busy = disabled || reacting;

  const handleChange = (next: unknown): void => {
    const changed = changedTopLevelKeys(value, next);
    setValue(next);
    const triggered = changed.find((key) => reactions.field_changed.includes(key));
    if (triggered !== undefined) {
      void fireReaction({ kind: 'field_changed', field: triggered }, next);
    }
  };

  /** Validate the whole answer against `answerSchema`; on errors show them (turning a
   * stepped form to the first page carrying one) and report `false`. */
  const validateWhole = (answer: unknown, answerSchema: JsonSchema): boolean => {
    const found = validateAgainstSchema(answerSchema, answer, { fieldWording });
    setValidationErrors(found);
    if (Object.keys(found).length === 0) return true;
    const target = firstPageWithError(
      pages.map((page) => ({ fields: fieldNamesOf(page.elements) })),
      found,
    );
    if (target !== -1) setStep(target);
    return false;
  };

  const submit = async (): Promise<void> => {
    onSubmitStart();
    if (!validateWhole(value, effectiveSchema)) return;
    if (!reactions.submitted) {
      onSubmit(value);
      return;
    }
    const update = await fireReaction({ kind: 'submitted' }, value);
    // The reaction failed loudly, or the consumer refused with per-field errors: keep
    // the form open rather than accepting an unvetted answer.
    if (update === null || Object.keys(update.errors).length > 0) return;
    // The answer is the vetted one with the reaction's update folded in (choices its returned
    // lists no longer offer dropped, its values laid over), checked again against the schema
    // those lists give: a cleared required field holds the form.
    const answer = withFoldedUpdate(schema, value, update);
    const answerSchema = schemaWithSendOptions(schema, { ...options, ...update.options });
    if (validateWhole(answer, answerSchema)) onSubmit(answer);
  };

  // No declared pages: the whole form on one surface.
  if (pages.length === 0) {
    return (
      <SinglePageForm
        schema={effectiveSchema}
        value={value}
        errors={errors}
        options={options}
        fieldWording={fieldWording}
        submitLabel={submitLabel}
        updateFailedLabel={updateFailedLabel}
        reactionError={reactionError}
        busy={busy}
        onChange={handleChange}
        onSubmit={() => void submit()}
      />
    );
  }

  const currentPage = pages[step];
  if (currentPage === undefined) {
    return <MalformedPayload message="This form question is malformed: it has no pages to show." />;
  }

  /** Validate the current page of `answer`, show what it found, and report whether the page
   * is clean. The whole answer is judged against `answerSchema`, so a check that reads a
   * field on another page (a range END against its START) holds on this page too; only the
   * errors on this page's fields are kept. */
  const validatePage = (answer: unknown, answerSchema: JsonSchema): boolean => {
    const pageFields = new Set(fieldNamesOf(currentPage.elements));
    const found = Object.fromEntries(
      Object.entries(validateAgainstSchema(answerSchema, answer, { fieldWording })).filter(
        ([path]) => pageFields.has(errorPathField(path)),
      ),
    );
    setValidationErrors(found);
    return Object.keys(found).length === 0;
  };

  const advance = async (): Promise<void> => {
    if (!validatePage(value, effectiveSchema)) return;
    if (reactions.page_advanced.includes(currentPage.title)) {
      const update = await fireReaction({ kind: 'page_advanced', page: currentPage.title }, value);
      if (update === null || Object.keys(update.errors).length > 0) return;
      // The page is checked again with the reaction's update folded in: a replaced choice
      // list can drop entries this page needs, which holds the form here.
      const folded = withFoldedUpdate(schema, value, update);
      const foldedSchema = schemaWithSendOptions(schema, { ...options, ...update.options });
      if (!validatePage(folded, foldedSchema)) return;
    }
    setStep(step + 1);
  };

  const back = (): void => {
    setValidationErrors({});
    setReactionErrors({});
    clearFailure();
    setStep(step - 1);
  };

  return (
    <SteppedForm
      pages={pages}
      step={step}
      currentPage={currentPage}
      isLast={step === pages.length - 1}
      schema={effectiveSchema}
      objectValue={objectValue}
      value={value}
      errors={errors}
      options={options}
      reactionDisplay={reactionDisplay}
      backLabel={backLabel}
      stepProgressLabel={stepProgressLabel}
      updateFailedLabel={updateFailedLabel}
      fieldWording={fieldWording}
      reactionError={reactionError}
      busy={busy}
      onChange={handleChange}
      onBack={back}
      onNext={() => void advance()}
      onSubmit={() => void submit()}
    />
  );
}
