/**
 * The catalog types the state-binding editor is fed.
 *
 * The VALUE it edits is the `StateBinding` document of `@tai42/api-client` on a door
 * that offers input injections, and `StateBindingBase` (`binding-value.ts`) on one that
 * does not. The
 * CATALOGS are what the consumer resolves from the api-client and hands the editor:
 * the states it may bind, the templates each may attach, and — when a schema is
 * known — the fields a picker offers.
 */
import type { TemplatedTextTemplateOption } from '../components/templated-text-field';
import type { BindingOpeningRead } from './opening-read';

/**
 * The stored templates a `TemplatedText` field's id picker offers, with the
 * fetch's loading/error state — resolved by the door screen and passed to the
 * editor, which holds no data edge of its own. Absent leaves every templated-text
 * field with the inline source only.
 */
export interface TemplatedTextCatalog {
  readonly templates?: readonly TemplatedTextTemplateOption[];
  readonly loading?: boolean;
  readonly error?: string;
  readonly onRetry?: () => void;
  /**
   * Storage is registered absent (`GET /api/storage` → `present: false`), so the
   * catalog was not fetched and the stored source is not offered on the fields this
   * catalog feeds; an already-stored id is shown read-only.
   */
  readonly storageAbsent?: boolean;
  /** Storage presence is not yet known — the fields render a placeholder, not a toggle. */
  readonly storagePresenceLoading?: boolean;
}

/** One selectable field of a schema: the record path + a human label. */
export interface SchemaFieldPath {
  readonly path: readonly string[];
  readonly label: string;
}

/** One template jq of an attached template, as the pickers present it. */
export interface BindingTemplateJqOption {
  readonly name: string;
  readonly purpose: 'input' | 'update';
  readonly description?: string;
  /** An `input` jq's declared params / an `update` jq's declared input keys. */
  readonly params?: readonly string[];
  /** An `update` jq's declared write paths, each a list of key segments. */
  readonly writes?: readonly (readonly string[])[];
}

/** One template, attached to a state or one the editor may attach (attach-on-use), with its
 *  template jq. */
export interface BindingTemplateOption {
  readonly name: string;
  readonly description?: string;
  readonly templateJq: readonly BindingTemplateJqOption[];
}

/**
 * The read of the templates already attached to a state the binding names, each with the
 * programs the attachment itself serves: none where no template stands under its name.
 */
export type BindingStateAttachments =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string }
  | { readonly status: 'ready'; readonly templates: readonly BindingTemplateOption[] };

/** One state the editor may bind, with the templates already attached to it and its fields. */
export interface BindingStateOption {
  readonly name: string;
  /** The principal the state belongs to: a template is attached by a save on the reader's
   *  own states alone. */
  readonly owner: string;
  /** The templates already attached to the state. Read for the states the binding names;
   *  absent for the others. */
  readonly attachments?: BindingStateAttachments;
  /** The state's own record fields, for the `state` source of a field picker. */
  readonly fields?: readonly SchemaFieldPath[];
}

/**
 * The schemas a field picker draws from when authoring an injection or an adapter:
 * the run's `output` and `input` fields (the state's fields ride each
 * {@link BindingStateOption}). Absent roots offer no picked field — the author uses
 * a literal or a jq expression instead.
 */
export interface BindingSourceSchemas {
  readonly output?: readonly SchemaFieldPath[];
  readonly input?: readonly SchemaFieldPath[];
  /** The tool-schema fetch that feeds the pickers is in flight. */
  readonly loading?: boolean;
  /** The reads the field paths come from; a failed opening read is said with Retry, and a path stays typeable. */
  readonly reads?: readonly BindingOpeningRead[];
}

/**
 * One read, as a consumer's own query stack runs it: the key it is cached under, the
 * fetch with its abort signal, and whether it runs now. Typed structurally so the SDK
 * names no query library; a TanStack `useQuery` accepts it as it is.
 */
export interface Read<T> {
  readonly queryKey: readonly unknown[];
  readonly queryFn: (context: { readonly signal: AbortSignal }) => Promise<T>;
  readonly enabled: boolean;
}
