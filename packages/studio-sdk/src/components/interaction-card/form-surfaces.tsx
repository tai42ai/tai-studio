/**
 * How an open form draws: the whole form on one surface, or one page of a stepped form, each
 * with the choices of this send and the buttons that move the form on.
 */
import type { DisplayBlock, FormOption, FormPage, FormUpdate } from '@tai42/api-client';
import type { ReactNode } from 'react';

import { pageElementRuns } from '../../schema-form/page-elements';
import { schemaWithRangeFloors } from '../../schema-form/range-floor';
import { SchemaForm } from '../../schema-form/SchemaForm';
import type { JsonSchema, SchemaFormErrors } from '../../schema-form/types';
import { Button } from '../primitives';
import { AnswerButton } from './answer-button';
import type { FormFieldWords } from './caller-words';
import { DisplayBlocks, ReviewReadback } from './form-display';
import { FormStepStatus, ReactionErrorNotice, type ReactionFailure } from './form-lines';
import {
  answerStackStyle,
  contextHeadingStyle,
  contextListStyle,
  formContextStyle,
  heldFieldsStyle,
  optionFieldStyle,
  optionRowStyle,
  optionValuesStyle,
  stepNavStyle,
} from './renderer-styles';

/** The single-form surface: the whole schema, the options legend, and Submit. */
export function SinglePageForm({
  schema,
  value,
  errors,
  options,
  fieldWording,
  submitLabel,
  updateFailedLabel,
  reactionError,
  busy,
  submitting,
  onChange,
  onSubmit,
}: {
  readonly schema: JsonSchema;
  readonly value: unknown;
  readonly errors: SchemaFormErrors;
  readonly options: Record<string, readonly FormOption[]>;
  readonly fieldWording: Readonly<Record<string, FormFieldWords>> | undefined;
  readonly submitLabel: string | undefined;
  readonly updateFailedLabel: string | undefined;
  readonly reactionError: ReactionFailure | null;
  /** A round trip of the form is in flight, or a field holds work its value does not carry
   *  yet, so nothing moves it on. */
  readonly busy: boolean;
  /** That round trip is the answer's. */
  readonly submitting: boolean;
  readonly onChange: (value: unknown) => void;
  readonly onSubmit: () => void;
}): ReactNode {
  return (
    <div style={answerStackStyle}>
      <ReactionErrorNotice failure={reactionError} label={updateFailedLabel} />
      <fieldset style={heldFieldsStyle} disabled={submitting}>
        <SchemaForm
          schema={schema}
          value={value}
          onChange={onChange}
          errors={errors}
          fieldWording={fieldWording}
        />
      </fieldset>
      <FormSendOptions options={options} />
      <div>
        {/* The terminal button carries the caller's `wording.form.submit`, else "Submit". */}
        <AnswerButton disabled={busy} pending={submitting} onPress={onSubmit}>
          {submitLabel ?? 'Submit'}
        </AnswerButton>
      </div>
    </div>
  );
}

/** The surface's own word for a page's primary button. */
function primaryWord(page: FormPage, isLast: boolean): string {
  if (!isLast) return 'Next';
  return page.kind === 'review' ? 'Confirm' : 'Submit';
}

/** The stepped surface: a step status, the page's elements in drawing order (each stretch
 *  of display blocks in its place among the input fields), a review page's readback, the
 *  options legend, and the Back / Next / Submit navigation. */
export function SteppedForm({
  pages,
  step,
  currentPage,
  isLast,
  schema,
  objectValue,
  value,
  errors,
  options,
  reactionDisplay,
  backLabel,
  stepProgressLabel,
  updateFailedLabel,
  fieldWording,
  reactionError,
  busy,
  submitting,
  checking,
  onChange,
  onBack,
  onNext,
  onSubmit,
}: {
  readonly pages: readonly FormPage[];
  readonly step: number;
  readonly currentPage: FormPage;
  readonly isLast: boolean;
  readonly schema: JsonSchema;
  readonly objectValue: Record<string, unknown>;
  readonly value: unknown;
  readonly errors: SchemaFormErrors;
  readonly options: Record<string, readonly FormOption[]>;
  readonly reactionDisplay: FormUpdate['display'];
  readonly backLabel: string | undefined;
  readonly stepProgressLabel: string | undefined;
  readonly updateFailedLabel: string | undefined;
  readonly fieldWording: Readonly<Record<string, FormFieldWords>> | undefined;
  readonly reactionError: ReactionFailure | null;
  /** A round trip of the form is in flight, or a field holds work its value does not carry
   *  yet, so nothing moves it on. */
  readonly busy: boolean;
  /** That round trip is the answer's. */
  readonly submitting: boolean;
  /** That round trip is this page's own reaction, started by its Next. */
  readonly checking: boolean;
  /** One of the page's forms changed: the value as that form holds it, and the fields it draws. */
  readonly onChange: (value: unknown, names: readonly string[]) => void;
  readonly onBack: () => void;
  readonly onNext: () => void;
  readonly onSubmit: () => void;
}): ReactNode {
  // Bounded before narrowing, so a range END keeps the bound of a START on another page.
  const drawnSchema = schemaWithRangeFloors(schema, objectValue);
  return (
    <div style={answerStackStyle}>
      <FormStepStatus pages={pages} step={step} label={stepProgressLabel} />
      <ReactionErrorNotice failure={reactionError} label={updateFailedLabel} />
      <fieldset style={heldFieldsStyle} disabled={submitting || checking}>
        {pageStretches(currentPage, schema).map((stretch, index) =>
          stretch.kind === 'fields' ? (
            <SchemaForm
              key={`fields-${String(index)}`}
              schema={fieldsInputSchema(drawnSchema, stretch.names)}
              value={value}
              onChange={(next) => {
                onChange(next, stretch.names);
              }}
              errors={errors}
              fieldWording={fieldWording}
            />
          ) : (
            <DisplayBlocks
              key={`display-${String(index)}`}
              blocks={stretch.blocks}
              reactionDisplay={reactionDisplay}
            />
          ),
        )}
        {currentPage.kind === 'review' ? (
          <ReviewReadback schema={schema} value={objectValue} fieldWording={fieldWording} />
        ) : null}
      </fieldset>
      <FormSendOptions options={options} />
      <div style={stepNavStyle}>
        <div>
          {step > 0 ? (
            <Button type="button" variant="secondary" disabled={busy} onClick={onBack}>
              {backLabel ?? 'Back'}
            </Button>
          ) : null}
        </div>
        <div>
          {/* The page's primary button carries the caller's `button_label`, else the
              surface's own word. One element through every step, so it keeps focus. */}
          <AnswerButton
            disabled={busy}
            pending={submitting || checking}
            pendingLabel={checking ? 'Checking' : 'Submitting'}
            onPress={isLast ? onSubmit : onNext}
          >
            {currentPage.button_label ?? primaryWord(currentPage, isLast)}
          </AnswerButton>
        </div>
      </div>
    </div>
  );
}

/** One stretch of a drawn page: a run of input fields, or a run of display blocks. */
type PageStretch =
  | { readonly kind: 'fields'; readonly names: readonly string[] }
  | { readonly kind: 'display'; readonly blocks: readonly DisplayBlock[] };

/**
 * `page`'s elements in drawing order, as stretches: each run of consecutive fields, and
 * each run of consecutive display blocks gathered into one stack.
 */
function pageStretches(page: FormPage, schema: JsonSchema): PageStretch[] {
  const stretches: PageStretch[] = [];
  let blocks: DisplayBlock[] | undefined;
  for (const run of pageElementRuns(page.elements, schema.properties ?? {})) {
    if (run.kind === 'fields') {
      blocks = undefined;
      stretches.push({ kind: 'fields', names: run.names });
    } else if (blocks === undefined) {
      blocks = [run.element];
      stretches.push({ kind: 'display', blocks });
    } else {
      blocks.push(run.element);
    }
  }
  return stretches;
}

/**
 * The schema a set of a page's fields is drawn from: the form schema narrowed to those
 * fields (and the required set narrowed to them). The whole value object flows through
 * unchanged, so a conditional predicate that references a field elsewhere still resolves
 * and no entered value is dropped between steps.
 */
function fieldsInputSchema(schema: JsonSchema, names: readonly string[]): JsonSchema {
  const declared = schema.properties ?? {};
  // Built from entries so every field name, `__proto__` included, lands as an own key.
  const properties = Object.fromEntries(
    names.flatMap((name) => {
      const prop = Object.hasOwn(declared, name) ? declared[name] : undefined;
      return prop === undefined ? [] : [[name, prop] as const];
    }),
  );
  const required = (schema.required ?? []).filter((name) => names.includes(name));
  return { ...schema, properties, required };
}

/**
 * One option as text. The re-optioned control shows the VALUE, so a labelled option
 * reads `label (value)` to make the value→label mapping legible; an unlabelled one (or
 * a label equal to the value) is just the value, never an empty choice. An option's
 * second line (`description`) is appended as ` — <description>`; a null or blank
 * description is absent and adds nothing.
 */
function optionText(option: FormOption): string {
  const label = typeof option.label === 'string' ? option.label.trim() : '';
  const head = label !== '' && label !== option.value ? `${label} (${option.value})` : option.value;
  const description = typeof option.description === 'string' ? option.description.trim() : '';
  return description !== '' ? `${head} — ${description}` : head;
}

/**
 * The read-only "Options for this send" list: per field, the value→label mapping this
 * send offered — the control renders the values, so this block names what each means.
 * A field whose per-send list is empty is omitted; with no field carrying one the whole
 * block is absent. It reflects the CURRENT option set, so a reaction that replaces a
 * field's choices updates the legend too.
 */
function FormSendOptions({
  options,
}: {
  readonly options: Record<string, readonly FormOption[]>;
}): ReactNode {
  const fields = Object.entries(options).filter(([, list]) => list.length > 0);
  if (fields.length === 0) return null;
  return (
    <section
      style={formContextStyle}
      data-testid="form-send-options"
      aria-label="Options for this send"
    >
      <p style={contextHeadingStyle}>Options for this send</p>
      <dl style={contextListStyle}>
        {fields.map(([field, list]) => (
          <div key={field} style={optionRowStyle}>
            <dt style={optionFieldStyle}>{field}</dt>
            <dd style={optionValuesStyle}>{list.map(optionText).join(', ')}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
