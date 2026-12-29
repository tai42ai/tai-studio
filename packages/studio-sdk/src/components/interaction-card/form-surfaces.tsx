/**
 * How an open form draws: the whole form on one surface, or one page of a stepped form, each
 * with the buttons that move the form on.
 */
import type { DisplayBlock, FormPage, FormUpdate } from '@tai42/api-client';
import type { ReactNode } from 'react';

import { ownValue } from '../../guards';
import { pageElementRuns } from '../../schema-form/page-elements';
import { schemaWithRangeFloors } from '../../schema-form/range-floor';
import { SchemaForm } from '../../schema-form/SchemaForm';
import type { FieldWords, JsonSchema, SchemaFormErrors } from '../../schema-form/types';
import { isFieldVisible } from '../../schema-form/visibility';
import { Button } from '../primitives';
import { AnswerButton } from './answer-button';
import { DisplayBlocks, ReviewReadback } from './form-display';
import { FormStepStatus, ReactionErrorNotice, type ReactionFailure } from './form-lines';
import { answerStackStyle, heldFieldsStyle, stepNavStyle } from './renderer-styles';

/** The single-form surface: the whole schema and Submit. */
export function SinglePageForm({
  schema,
  value,
  errors,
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
  readonly fieldWording: Readonly<Record<string, FieldWords>> | undefined;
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
      <div>
        {/* The terminal button carries the caller's `wording.form.submit`, else "Submit". */}
        <AnswerButton held={busy} pending={submitting} onPress={onSubmit}>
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
 *  of display blocks in its place among the input fields), a review page's readback, and the
 *  Back / Next / Submit navigation. */
export function SteppedForm({
  pages,
  step,
  currentPage,
  isLast,
  schema,
  objectValue,
  value,
  errors,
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
  readonly reactionDisplay: FormUpdate['display'];
  readonly backLabel: string | undefined;
  readonly stepProgressLabel: string | undefined;
  readonly updateFailedLabel: string | undefined;
  readonly fieldWording: Readonly<Record<string, FieldWords>> | undefined;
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
        {pageStretches(currentPage, schema).map((stretch, index) => {
          if (stretch.kind === 'display') {
            return (
              <DisplayBlocks
                key={`display-${String(index)}`}
                blocks={stretch.blocks}
                reactionDisplay={reactionDisplay}
              />
            );
          }
          const names = stretch.names.filter(
            (name) => !isHiddenByController(name, schema, objectValue),
          );
          if (names.length === 0) return null;
          return (
            <SchemaForm
              key={`fields-${String(index)}`}
              schema={fieldsInputSchema(drawnSchema, names)}
              value={value}
              onChange={(next) => {
                onChange(next, stretch.names);
              }}
              errors={errors}
              fieldWording={fieldWording}
            />
          );
        })}
        {currentPage.kind === 'review' ? (
          <ReviewReadback schema={schema} value={objectValue} fieldWording={fieldWording} />
        ) : null}
      </fieldset>
      <div style={stepNavStyle}>
        <div>
          {step > 0 ? (
            <Button type="button" variant="secondary" aria-disabled={busy} onClick={onBack}>
              {backLabel ?? 'Back'}
            </Button>
          ) : null}
        </div>
        <div>
          {/* The page's primary button carries the caller's `button_label`, else the
              surface's own word. One element through every step, so it keeps focus. */}
          <AnswerButton
            held={busy}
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
 * Whether the field `name` of the form is hidden with the field its condition names. A
 * schema narrowed to a few fields cannot tell, so it is asked of the whole one; a field
 * whose own condition fails stays with the narrowed form, which hides it itself and still
 * keeps a date it reads apart from its range.
 */
function isHiddenByController(
  name: string,
  schema: JsonSchema,
  value: Record<string, unknown>,
): boolean {
  const properties = schema.properties ?? {};
  const controller = ownValue(properties, name)?.visibleWhen?.field;
  return (
    controller !== undefined &&
    !isFieldVisible(name, properties, value) &&
    !isFieldVisible(controller, properties, value)
  );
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
