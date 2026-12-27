import type { FormPage, FormReactions } from '@tai42/api-client';
import { useState } from 'react';

import { errorPathField, firstPageWithError } from '../../schema-form/error-pages';
import { fieldNamesOf } from '../../schema-form/page-elements';
import type { JsonSchema, SchemaFormErrors } from '../../schema-form/types';
import { validateAgainstSchema } from '../../schema-form/validate';
import type { FormFieldWords } from './caller-words';
import type { VetAnswer } from './vet-answer';

export interface FormSteps {
  readonly step: number;
  readonly turnTo: (step: number) => void;
  /** Turn to the first page with one of the errored fields; stay where no page has one. */
  readonly turnToError: (errors: SchemaFormErrors) => void;
  /** Leave `page` for the next one, once its checks and its own reaction let it. */
  readonly advance: (page: FormPage) => Promise<void>;
  /** The page's own reaction is in flight, started by `advance`. */
  readonly checking: boolean;
}

/** The page a stepped form stands on, and the way to the next one. */
export function useFormSteps({
  pages,
  effectiveSchema,
  value,
  reactions,
  fieldWording,
  vetAnswer,
  showErrors,
}: {
  /** The form's pages; none for a form on one surface. */
  readonly pages: readonly FormPage[];
  /** The published schema with this send's choice lists. */
  readonly effectiveSchema: JsonSchema;
  readonly value: unknown;
  readonly reactions: FormReactions;
  readonly fieldWording: Readonly<Record<string, FormFieldWords>> | undefined;
  readonly vetAnswer: VetAnswer;
  /** Show what a page's check found, in place of what the last one did. */
  readonly showErrors: (errors: SchemaFormErrors) => void;
}): FormSteps {
  const [step, setStep] = useState(0);
  const [checking, setChecking] = useState(false);

  const pageFields = pages.map((page) => ({ fields: fieldNamesOf(page.elements) }));

  const turnToError = (errors: SchemaFormErrors): void => {
    const target = firstPageWithError(pageFields, errors);
    if (target !== -1) setStep(target);
  };

  /** Validate `page` of `answer`, show what it found, and report whether the page is clean.
   * The whole answer is judged against `answerSchema`, so a check that reads a field on
   * another page (a range END against its START) holds on this page too; only the errors on
   * this page's fields are kept. */
  const validatePage = (page: FormPage, answer: unknown, answerSchema: JsonSchema): boolean => {
    const formFields = pageFields.flatMap(({ fields }) => fields);
    const onPage = new Set<string | undefined>(fieldNamesOf(page.elements));
    const found = Object.fromEntries(
      Object.entries(validateAgainstSchema(answerSchema, answer, { fieldWording })).filter(
        ([path]) => onPage.has(errorPathField(path, formFields)),
      ),
    );
    showErrors(found);
    return Object.keys(found).length === 0;
  };

  /** Run `page`'s own reaction and report whether it lets the form on. */
  const passesReaction = async (page: FormPage): Promise<boolean> => {
    const vetted = await vetAnswer({ kind: 'page_advanced', page: page.title });
    if (vetted.outcome === 'refused') turnToError(vetted.errors);
    return vetted.outcome === 'passed' && validatePage(page, vetted.answer, vetted.answerSchema);
  };

  const advance = async (page: FormPage): Promise<void> => {
    if (!validatePage(page, value, effectiveSchema)) return;
    if (!reactions.page_advanced.includes(page.title)) {
      setStep(step + 1);
      return;
    }
    setChecking(true);
    try {
      if (await passesReaction(page)) setStep(step + 1);
    } finally {
      setChecking(false);
    }
  };

  return { step, turnTo: setStep, turnToError, advance, checking };
}
