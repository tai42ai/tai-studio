/**
 * `SchemaForm` — the controlled, JSON-Schema-driven auto-form. Given a schema
 * (as Pydantic v2 emits) plus a value and `onChange`, it renders the form and
 * emits a plain JS value; the CALLER owns the submit button. It is the
 * load-bearing renderer reused by the tools run panel and the interactions form
 * answer format, which is why it lives in the SDK (features cannot import each
 * other).
 *
 * ONE FORM EDITS ONE RECORD. Its fields hold work the value does not carry yet (a
 * half-typed key, an upload, a typed secret), and an equal value is taken as the same
 * record. A host that shows another record in the same place gives the form a `key`
 * naming that record.
 *
 * SAFETY: every schema-derived string (title, description, enum label, notice)
 * is rendered as TEXT through the DS components — React escapes it. No markdown,
 * no HTML, no `dangerouslySetInnerHTML` sink ever touches a schema-supplied
 * string. Pinned by a test.
 *
 * MEDIA UPLOADS: a string field renders as a file-upload / drag-drop control
 * (instead of a text box) when its schema carries media annotations, so an
 * image/file input stays a JSON-serializable string that round-trips through the
 * normal submit path. The annotation contract:
 *   - `contentEncoding: "base64"` + `contentMediaType` (e.g. `"image/*"`,
 *     `"application/pdf"`) → the emitted value is the raw base64 body (no
 *     `data:` prefix); `contentMediaType` also constrains the accepted MIME.
 *   - `format: "data-url"` (optionally with `contentMediaType`) → the emitted
 *     value is a full `data:<mime>;base64,<body>` URL.
 *   - `contentMaxBytes` pins a per-field size cap (bytes); otherwise the
 *     {@link SchemaFormProps.maxUploadBytes} prop, else {@link DEFAULT_MAX_UPLOAD_BYTES}.
 * An over-cap value or a MIME that does not match `contentMediaType` is REJECTED
 * with a visible error — never silently truncated or accepted. The cap holds on
 * EVERY input path (file picker, the paste fallback, and `validateAgainstSchema`),
 * measured against the value's DECODED byte size. A text fallback (paste a
 * URL/base64) stays available. The uploaded filename renders ESCAPED.
 *
 * `contentMaxBytes` is a NONSTANDARD JSON-Schema extension keyword (a standard
 * validator ignores it); these client-side caps are UX guards, and the SERVER
 * MUST independently validate the decoded size. The base64 decoding and cap
 * checks live in the sibling `media` module.
 *
 * EXPRESSION FIELDS ARE OPT-IN. A string field carrying `x-tai42-expression`
 * renders an expression-authoring door — `JqField` from `@tai42/jq-studio` — only
 * when the host
 * INJECTS one, through {@link SchemaFormProps.expressionField} or the ambient
 * {@link ExpressionFieldContext}; with no door it renders the plain string input.
 * The form owns no edge to the door: importing it here, even dynamically behind
 * `lazy`, would EMIT the visual editor, its worker file, and a multi-megabyte wasm
 * engine into every consumer that bundles the SDK to render forms, whether or not
 * a form ever authors an expression. Injection puts that weight on the hosts that
 * want it and only there.
 */
import type { ReactNode } from 'react';
import { useContext } from 'react';

import type { ExpressionFieldComponent } from './context';
import {
  CompletionProviderContext,
  EmptyListWordContext,
  ExpressionFieldContext,
  FormErrorWordsContext,
  MaxUploadBytesContext,
} from './context';
import { FORM_ERROR_WORDS, type FormErrorWords } from './error-words';
import { FieldNode } from './field-node';
import { DEFAULT_MAX_UPLOAD_BYTES } from './media';
import { stackClass } from './styles';
import type { FieldWords, JsonSchema, SchemaFormErrors } from './types';

// -- Public API --------------------------------------------------------------

/**
 * Fetch argument-value suggestions for a string field. `argName` is the field's
 * path within the form (a property key at the root, a dotted path when nested);
 * `partial` is the value typed so far. The caller owns the source (e.g. an MCP
 * `completion/complete` call) — SchemaForm only routes string fields through the
 * completion-backed input when a provider is supplied.
 */
export type CompletionProvider = (argName: string, partial: string) => Promise<string[]>;

export interface SchemaFormProps {
  readonly schema: JsonSchema;
  readonly value: unknown;
  readonly onChange: (value: unknown) => void;
  readonly errors?: SchemaFormErrors;
  readonly idPrefix?: string;
  /**
   * Optional. When supplied, every string field renders through the
   * completion-backed input (argument autocomplete); when omitted, string fields
   * render as a plain text input — the default, unchanged behaviour.
   */
  readonly completionProvider?: CompletionProvider;
  /**
   * Optional. Default byte cap for media-upload fields (see the module
   * doc-comment). A field's own `contentMaxBytes` annotation overrides it;
   * absent both, {@link DEFAULT_MAX_UPLOAD_BYTES} applies.
   */
  readonly maxUploadBytes?: number;
  /**
   * Optional. The expression-authoring door for `x-tai42-expression` fields —
   * `JqField` from `@tai42/jq-studio`, which the host imports directly and passes
   * here (see the module doc-comment). Omitted, the enclosing
   * {@link ExpressionFieldContext} supplies it; absent both, an annotated field
   * renders the plain string input.
   */
  readonly expressionField?: ExpressionFieldComponent;
  /**
   * Optional. Per-field words, keyed by the root object's property name. A top-level
   * choice field that draws as a select shows its entry's `choiceLabel` as the select
   * placeholder (in place of the default `Select…`); a top-level list field draws its
   * entry's `addItem`, `removeItem`, `itemLabel` (`{n}` the item's number) and `noItems`
   * (in place of `Add item`, `Remove`, `Item {n}` and `No items`); a top-level map field
   * draws its entry's `keyLabel` and `addEntry` (in place of `Key {n}` and `Add entry`).
   * Nested fields and other controls are unaffected, and a field with no entry draws the defaults. The
   * entry's `invalid` sentence is told of a date, a time or a number typed in part; every other
   * error's sentence, `invalid` or `required`, is not read here: pass the same record to
   * `validateAgainstSchema` as `fieldWording`, and the errors it returns carry them.
   */
  readonly fieldWording?: Readonly<Record<string, FieldWords>>;
  /**
   * Optional. What a list the value holds with no item says, at any depth, where that is not
   * the same as a list not set; omitted, both say `No items`. A list that may be left unset
   * says nothing while it is not set: its "Not set" is marked.
   */
  readonly emptyListWord?: string;
  /**
   * Optional. The sentences of the errors the form's own controls find, for every kind of
   * them; omitted, the package's own. A field's `invalid` sentence, where a control reads it,
   * comes first. The sentences of `errors` are the ones they were made with: pass the same
   * table to `checkFormAnswer` or `validateAgainstSchema`.
   */
  readonly errorWords?: FormErrorWords;
}

/**
 * Render a controlled form for `schema`. The root is usually an object (a tool's
 * input schema); a scalar/array/union root renders as a single field group.
 */
export function SchemaForm({
  schema,
  value,
  onChange,
  errors,
  idPrefix = 'schema-form',
  completionProvider,
  maxUploadBytes = DEFAULT_MAX_UPLOAD_BYTES,
  expressionField,
  fieldWording,
  emptyListWord,
  errorWords = FORM_ERROR_WORDS,
}: SchemaFormProps): ReactNode {
  // The prop overrides the ambient door for this form only; omitted, the
  // enclosing one flows through unchanged (providing `undefined` would BLIND the
  // form to a door the host wired above it).
  const ambientExpressionField = useContext(ExpressionFieldContext);
  return (
    <CompletionProviderContext.Provider value={completionProvider}>
      <MaxUploadBytesContext.Provider value={maxUploadBytes}>
        <ExpressionFieldContext.Provider value={expressionField ?? ambientExpressionField}>
          <EmptyListWordContext.Provider value={emptyListWord}>
            <FormErrorWordsContext.Provider value={errorWords}>
              <div dir="auto" className={stackClass} data-testid={idPrefix}>
                <FieldNode
                  schema={schema}
                  root={schema}
                  value={value}
                  onChange={onChange}
                  path=""
                  label={undefined}
                  required
                  errors={errors}
                  idPrefix={idPrefix}
                  fieldWording={fieldWording}
                />
              </div>
            </FormErrorWordsContext.Provider>
          </EmptyListWordContext.Provider>
        </ExpressionFieldContext.Provider>
      </MaxUploadBytesContext.Provider>
    </CompletionProviderContext.Provider>
  );
}
