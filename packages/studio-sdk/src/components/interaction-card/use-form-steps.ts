import type { FormOption, FormPage, FormReactions } from '@tai42/api-client';
import { useState } from 'react';

import { errorPathField } from '../../schema-form/error-pages';
import { schemaWithSendOptions, withFoldedUpdate } from '../../schema-form/offered-choices';
import { fieldNamesOf } from '../../schema-form/page-elements';
import type { JsonSchema, SchemaFormErrors } from '../../schema-form/types';
import { validateAgainstSchema } from '../../schema-form/validate';
import type { FormFieldWords } from './caller-words';
import type { LatestReaction } from './use-latest-reaction';

export interface FormSteps {
  readonly step: number;
  readonly turnTo: (step: number) => void;
  /** Leave `page` for the next one, once its checks and its own reaction let it. */
  readonly advance: (page: FormPage) => Promise<void>;
  /** The page's own reaction is in flight, started by `advance`. */
  readonly checking: boolean;
}

/** The page a stepped form stands on, and the way to the next one. */
export function useFormSteps({
  schema,
  effectiveSchema,
  options,
  value,
  reactions,
  fieldWording,
  fireReaction,
  showErrors,
}: {
  /** The published schema, and the one this send's `options` give. */
  readonly schema: JsonSchema;
  readonly effectiveSchema: JsonSchema;
  readonly options: Record<string, readonly FormOption[]>;
  readonly value: unknown;
  readonly reactions: FormReactions;
  readonly fieldWording: Readonly<Record<string, FormFieldWords>> | undefined;
  readonly fireReaction: LatestReaction['fire'];
  /** Show what a page's check found, in place of what the last one did. */
  readonly showErrors: (errors: SchemaFormErrors) => void;
}): FormSteps {
  const [step, setStep] = useState(0);
  const [checking, setChecking] = useState(false);

  /** Validate `page` of `answer`, show what it found, and report whether the page is clean.
   * The whole answer is judged against `answerSchema`, so a check that reads a field on
   * another page (a range END against its START) holds on this page too; only the errors on
   * this page's fields are kept. */
  const validatePage = (page: FormPage, answer: unknown, answerSchema: JsonSchema): boolean => {
    const pageFields = new Set(fieldNamesOf(page.elements));
    const found = Object.fromEntries(
      Object.entries(validateAgainstSchema(answerSchema, answer, { fieldWording })).filter(
        ([path]) => pageFields.has(errorPathField(path)),
      ),
    );
    showErrors(found);
    return Object.keys(found).length === 0;
  };

  /** Run `page`'s own reaction and report whether it lets the form on. */
  const passesReaction = async (page: FormPage): Promise<boolean> => {
    const update = await fireReaction({ kind: 'page_advanced', page: page.title }, value);
    if (update === null || Object.keys(update.errors).length > 0) return false;
    // The page is checked again with the reaction's update folded in: a replaced choice
    // list can drop entries this page needs, which holds the form here.
    const folded = withFoldedUpdate(schema, value, update);
    const foldedSchema = schemaWithSendOptions(schema, { ...options, ...update.options });
    return validatePage(page, folded, foldedSchema);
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

  return { step, turnTo: setStep, advance, checking };
}
