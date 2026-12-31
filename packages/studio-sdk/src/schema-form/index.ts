/**
 * Schema-driven forms — the load-bearing auto-form renderer, reused by
 * the tools and interactions features. Public surface: the `SchemaForm`
 * component plus the value/validation helpers a caller needs to seed, validate,
 * and submit.
 *
 * THE FORM-ONLY ENTRY POINT. This module is published as
 * `@tai42/studio-sdk/schema-form` for a consumer that BUNDLES the SDK — a
 * standalone widget rather than a host serving the SDK as a shared module — and
 * wants the form without the barrel: no CSS side effects, and no module graph
 * beyond what the form itself renders.
 *
 * It is also jq-free, and so is the barrel: the visual editor lives in the
 * separately published `@tai42/jq-studio`, which nothing under the SDK imports at
 * runtime. Expression authoring reaches a form only by INJECTION (see
 * `SchemaForm`'s `expressionField` and `ExpressionFieldContext`), so a consumer
 * that never injects a door ships zero jq bytes through either entry point.
 *
 * The design system reaches this entry point through relative imports, so the
 * form renders complete; only the barrel's three CSS side-effect imports stay
 * behind. A consumer importing from here loads the stylesheets it wants
 * explicitly (`@tai42/studio-sdk/tokens.css` and `…/components.css`, plus
 * `…/fonts.css` if it wants the bundled faces).
 *
 * For a BUNDLING consumer only. The shell and every Studio plugin externalise
 * `@tai42/studio-sdk` and resolve it through the served import map, so they must
 * keep importing the barrel: an import map that serves the barrel alone would
 * leave this subpath to be bundled, and the second copy's contexts — the
 * completion provider, the injected expression door — would be different objects
 * from the ones the host provides.
 */
export type { KeyValueRowFault } from '../components/key-value-rows';
export type { TemplatedTextTemplateOption } from '../components/templated-text-field';
export type { TemplatedTextCatalog } from '../state-binding/types';
export { changedTopLevelKeys } from './changed-fields';
export type { RecordEntryContext, RecordEntryRenderer } from './context';
export type {
  ExpressionFieldComponent,
  ExpressionFieldProps,
  ExpressionInputKey,
  ExpressionInputShape,
  ExpressionInputVariable,
  UseTemplatedTextCatalog,
} from './context';
export { RecordEntryRendererContext } from './context';
export { ExpressionFieldContext, TemplatedTextCatalogContext } from './context';
export type { DateRangePair } from './date-range-field';
export { dateRangePairs } from './date-range-field';
export { defaultValueForSchema, NoFiniteValueError } from './default-value';
export type { FormPageFields } from './error-pages';
export { errorPathField, firstPageWithError } from './error-pages';
export type {
  FormErrorKind,
  FormErrorValues,
  FormErrorWords,
  MediaErrorSource,
} from './error-words';
export { FORM_ERROR_WORDS } from './error-words';
export type { FormAnswerCheck } from './form-answer-check';
export { checkFormAnswer } from './form-answer-check';
export type { FormReadiness, HoldFormReady } from './form-readiness';
export { FormReadyScope, useFormReadiness } from './form-readiness';
export type { FormChoice, FormChoiceLists, FormValueUpdate } from './offered-choices';
export { isArraySchema, schemaWithSendOptions, withFoldedUpdate } from './offered-choices';
export type { FormValueChange, OpenFormValue } from './open-form-value';
export { useOpenFormValue } from './open-form-value';
export type { FieldElement, PageElement, PageElementRun } from './page-elements';
export {
  displayBlocksOf,
  elementDrawingOrder,
  fieldDrawingOrder,
  fieldNamesOf,
  pageElementRuns,
} from './page-elements';
export { schemaWithRangeFloors } from './range-floor';
export { resolveRef } from './resolve';
export type { CompletionProvider, SchemaFormProps } from './SchemaForm';
export { SchemaForm } from './SchemaForm';
export type { SecretRef, SecretRefFieldProps } from './SecretRefField';
export { SecretRefField } from './SecretRefField';
export { settingsSchemaOf } from './settings-schema';
export type {
  Discriminator,
  FieldWords,
  FormControl,
  FormInputMode,
  JsonSchema,
  JsonSchemaType,
  SchemaFormErrors,
  VisibleWhen,
} from './types';
export type { ValidateOptions } from './validate';
export { validateAgainstSchema } from './validate';
export type { ReadbackWords } from './value-text';
export { formatReadbackValue, slotValueText } from './value-text';
export { isFieldVisible } from './visibility';
