/**
 * Ambient React contexts for the schema-form tree: the optional argument
 * completion provider, the default media-upload byte cap, the record-entry value
 * renderer, the expression-field door, the sentences of its errors, and the object
 * shapes being drawn above a field. A field deep in the tree reads these
 * here rather than every intermediate node drilling the prop.
 */
import type { ComponentType, ReactNode } from 'react';
import { createContext } from 'react';

import type { TemplatedTextCatalog } from '../state-binding/types';
import { FORM_ERROR_WORDS, type FormErrorWords } from './error-words';
import { DEFAULT_MAX_UPLOAD_BYTES } from './media';
import type { CompletionProvider } from './SchemaForm';
import type { JsonSchema } from './types';

// Ambient completion provider for the whole form. A string field deep in the
// tree reads it here rather than every intermediate node drilling the prop.
export const CompletionProviderContext = createContext<CompletionProvider | undefined>(undefined);

/**
 * The object shapes (an object model's `shape`) being drawn by the fields above
 * this one. An object field whose shape is already here is a definition nested
 * inside itself; it draws its fields only when its value holds that level, so a
 * self-referencing schema draws to the depth of its data rather than forever.
 */
export const ExpandedShapesContext = createContext<ReadonlySet<object>>(new Set());

// Ambient default upload cap for the whole form; a media field reads it here so
// intermediate object/array nodes never drill the prop.
export const MaxUploadBytesContext = createContext<number>(DEFAULT_MAX_UPLOAD_BYTES);

/** The sentences the form's controls draw for what they refuse; outside a form, the package's own. */
export const FormErrorWordsContext = createContext<FormErrorWords>(FORM_ERROR_WORDS);

/** What a list its value holds with no item says, in place of the words of one not set. */
export const EmptyListWordContext = createContext<string | undefined>(undefined);

/** One record entry, handed to a host-supplied value renderer. */
export interface RecordEntryContext {
  /** The entry's current key (may be blank/duplicate while the user edits). */
  readonly keyName: string;
  /** Whether an earlier entry holds this key, so this one is withheld from the map. */
  readonly duplicateKey: boolean;
  /** The entry value's form path (dotted from the form root). */
  readonly path: string;
  /**
   * The form path of the map itself. A key may hold a dot, so the map and the key are
   * read from here and `keyName`, never by cutting `path`.
   */
  readonly mapPath: string;
  /** The entry value schema, as written (the renderer resolves any `$ref`). */
  readonly valueSchema: JsonSchema;
  readonly value: unknown;
  readonly onChange: (value: unknown) => void;
  /** The default value editor the record field would render for this entry. */
  readonly defaultField: ReactNode;
}

/**
 * A host-supplied per-entry value renderer for `record` fields — the injection
 * point a masked/secret editor (or any other value affordance) mounts through.
 * It returns the node to render in the entry's value slot; returning
 * `entry.defaultField` falls back to the built-in editor. Absent (the default),
 * every entry renders its `defaultField`.
 */
export type RecordEntryRenderer = (entry: RecordEntryContext) => ReactNode;

// Ambient record-entry value renderer for the whole form; the record field reads
// it here so intermediate object/array/record nodes never drill the prop.
export const RecordEntryRendererContext = createContext<RecordEntryRenderer | undefined>(undefined);

/** One top-level key of the expression's input document, with a one-line gloss. */
export interface ExpressionInputKey {
  readonly name: string;
  readonly gloss: string;
}

/**
 * One named jq variable the form hands the door beside `.`, mirroring jq-studio's
 * variable descriptor without importing it. The door lists it in the legend, offers
 * `$name` as a path root, and seeds the Test panel with its `sample`.
 */
export interface ExpressionInputVariable {
  /** The variable name WITHOUT the leading `$` (referenced as `$name`). */
  readonly name: string;
  /** One sentence: what this variable holds. */
  readonly blurb: string;
  /** The top-level keys of the variable's value; empty when it is a scalar or
   *  the annotation glosses none. */
  readonly keys: readonly ExpressionInputKey[];
  /** A static skeleton of the variable's value for the door's Test panel. */
  readonly sample?: unknown;
}

/**
 * What `.` IS for an expression-annotated field, as the form hands it to the
 * injected door. Built by the renderer from the schema's `x-tai42-expression`
 * annotation.
 *
 * Like the annotation type it is built from, this MIRRORS jq-studio's input-shape
 * descriptor without importing it: the schema-form tree names no jq type, in code
 * OR in its declarations, which is what keeps a consumer that never injects a door
 * free of the jq subgraph. `JqField` satisfies it structurally; a test pins that.
 */
export interface ExpressionInputShape {
  /** Stable, host-namespaced id, opaque to the door (memoisation/telemetry). */
  readonly id: string;
  /** Short chip label — what `.` is here, e.g. "node envelope". */
  readonly label: string;
  /** One sentence: what `.` is in this field. */
  readonly blurb: string;
  /** The top-level keys of `.`, each with a one-liner. */
  readonly keys: readonly ExpressionInputKey[];
  /** What the expression must RETURN, e.g. "true or false". */
  readonly returns: string;
  /** Per-field caveats. */
  readonly caveats?: readonly string[];
  /** A static skeleton of `.` for the door's test surface. */
  readonly sample?: unknown;
  /** The named variables the expression reads as `$name` beside `.`; omitted when
   *  the field declares none. */
  readonly variables?: readonly ExpressionInputVariable[];
}

/**
 * Exactly the props the SDK hands an injected expression field — no more, so any
 * expression editor can satisfy the contract, and no less, so the SDK is free to
 * pass all of them. The label/description/error slots are the door's own chrome:
 * an expression field brings its a11y-linked label and helper slots, so the form
 * does NOT wrap it in the usual `Field`.
 */
export interface ExpressionFieldProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly description?: ReactNode;
  readonly error?: ReactNode;
  readonly shape?: ExpressionInputShape;
  /** Render a multiline resting control; the form always asks for one. */
  readonly multiline?: boolean;
  /** Show the expression without letting it be edited: the field is switched off. */
  readonly readOnly?: boolean;
}

/**
 * The expression-authoring door a host INJECTS into the form — `JqField`, which the
 * host imports straight from `@tai42/jq-studio`.
 *
 * It is a COMPONENT, rendered as an element, never called as a function: the door
 * owns hooks and state (editor open, worker handle), which only survive as its own
 * element identity. A host may inject a `lazy` door to keep the jq subgraph in a
 * split chunk — the form mounts it inside a Suspense boundary that paints the
 * resting shell while that chunk resolves.
 */
// The injected reference must be STABLE across renders (a module-level
// component or memoized value): an inline arrow remounts the door — and drops
// its open-editor state — on every parent render.
export type ExpressionFieldComponent = ComponentType<ExpressionFieldProps>;

/**
 * The ambient door for the whole form. Absent (the default), an
 * expression-annotated field renders the PLAIN string input, byte-identically to
 * an unannotated one — the jq authoring door is opt-in, because the dynamic import
 * that would fetch it on demand still EMITS its chunks, worker, and wasm into
 * every consumer that bundles the SDK.
 *
 * A host wires it ONCE above its tree (`SchemaEditor`'s preview and
 * `ElicitationForm` render forms a caller does not own the props of, and a plugin
 * page renders its own); the form's own `expressionField` prop overrides it for a
 * single form.
 */
export const ExpressionFieldContext = createContext<ExpressionFieldComponent | undefined>(
  undefined,
);

/**
 * The hook a host supplies so a form's templated-text fields can offer stored
 * templates: it returns the catalog (the template ids plus the storage-presence and
 * fetch state) the field's stored-template picker reads. The form holds no data edge,
 * so the host owns the fetch; a field calls the hook only when it renders, so a form
 * without a templated-text field never fetches the catalog.
 *
 * It is a HOOK, called on every render of a templated-text field, so the injected
 * reference must be stable (a module-level function).
 */
export type UseTemplatedTextCatalog = () => TemplatedTextCatalog | undefined;

const useNoTemplatedTextCatalog: UseTemplatedTextCatalog = () => undefined;

/**
 * The ambient stored-template source for the whole form. Absent (the default), a
 * templated-text field gets no catalog, as every `TemplatedTextField` given none:
 * the stored source offers no templates and inline content is authored as usual.
 */
export const TemplatedTextCatalogContext =
  createContext<UseTemplatedTextCatalog>(useNoTemplatedTextCatalog);
