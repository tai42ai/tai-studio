/**
 * Folds the results of a door's binding reads ({@link stateBindingReads},
 * {@link inheritedBindingReads}) into the props the door hands `StateBindingSection`.
 * It takes the query RESULTS structurally (the fields it reads), so a TanStack query
 * result satisfies each argument and the SDK adds no data-layer dependency.
 */
import type { StateBinding, StateListItem, StateTemplateListItem } from '@tai42/api-client';

import { errorMessage } from '../errors';
import type { JsonSchema } from '../schema-form/types';
import {
  fieldPathsFromSchema,
  statesCatalogFromList,
  templatesCatalogFromList,
} from './build-catalog';
import type { StateBindingEditorBaseProps } from './StateBindingEditor';
import {
  type StoragePresenceQueryLike,
  templatedTextCatalog,
  type TemplateNamesQueryLike,
} from './templated-text-catalog';
import type { BindingSourceSchemas, BindingStateAttachments, TemplatedTextCatalog } from './types';

/**
 * The props a door hands `StateBindingSection`, less the `value`/`onChange` it owns and the
 * `inputInjections`/`outcomeOnlyOnTurn` it decides. The stored-template catalog is always
 * resolved, so a door's other templated-text fields reuse it.
 */
export interface StateBindingEditorData extends Omit<
  StateBindingEditorBaseProps,
  'outcomeOnlyOnTurn'
> {
  readonly templatedTextTemplates: TemplatedTextCatalog;
}

/** A catalog list query result, as the fold reads it. */
export interface ListQueryLike<T> {
  readonly data: readonly T[] | undefined;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly error: unknown;
}

/** The target tool's schema query result, as the fold reads it. */
export interface ToolSchemaQueryLike {
  readonly data: { readonly input?: unknown; readonly output?: unknown } | undefined;
  readonly isPending: boolean;
  readonly isError: boolean;
}

/** A preset target's version-history query result, as the fold reads it. */
export interface PresetVersionsQueryLike {
  readonly data:
    | readonly {
        readonly is_current: boolean;
        readonly body: { readonly state_binding?: StateBinding | null };
      }[]
    | undefined;
}

/** One state's attachments query result, as the fold reads it. */
export type StateAttachmentsQueryLike = ListQueryLike<{ readonly template: string }>;

/** Each bound state's attachments read, keyed by state: the attached template names once
 *  read, else the read's loading or error. */
function attachmentsByState(
  boundStates: readonly string[],
  reads: readonly StateAttachmentsQueryLike[],
): Map<string, BindingStateAttachments> {
  if (reads.length !== boundStates.length) {
    throw new Error(
      `stateBindingEditorData: ${String(reads.length)} attachments reads for ${String(boundStates.length)} bound states`,
    );
  }
  const out = new Map<string, BindingStateAttachments>();
  reads.forEach((read, index) => {
    const state = boundStates[index] ?? '';
    if (read.isError) {
      out.set(state, { status: 'error', message: errorMessage(read.error) });
    } else if (read.data === undefined) {
      out.set(state, { status: 'loading' });
    } else {
      out.set(state, { status: 'ready', templates: read.data.map((row) => row.template) });
    }
  });
  return out;
}

/** The run's input/output fields the target tool's schema offers the pickers. */
function toolFieldSources(
  tool: string,
  toolSchema: ToolSchemaQueryLike,
  outputSchema: JsonSchema | null | undefined,
): BindingSourceSchemas {
  return {
    input: fieldPathsFromSchema(toolSchema.data?.input),
    output: fieldPathsFromSchema(outputSchema ?? toolSchema.data?.output),
    // A read that is not enabled reports pending with no data; only a chosen tool loads.
    loading: tool !== '' && toolSchema.isPending,
    error: toolSchema.isError ? "Couldn't load the tool's fields." : undefined,
  };
}

/** The first failed catalog read's message, or `undefined` when both catalogs are fine. */
function catalogError(
  states: ListQueryLike<unknown>,
  stateTemplates: ListQueryLike<unknown>,
): string | undefined {
  if (!states.isError && !stateTemplates.isError) return undefined;
  return errorMessage(states.error ?? stateTemplates.error);
}

export function stateBindingEditorData(args: {
  /** The target tool ('' while none is chosen, or for a target that declares no schema). */
  readonly tool: string;
  /** A door whose target declares its own output schema narrows the output root with it. */
  readonly outputSchema?: JsonSchema | null;
  readonly states: ListQueryLike<StateListItem>;
  readonly stateTemplates: ListQueryLike<StateTemplateListItem>;
  /** The states the binding names ({@link boundStateNames}) and, aligned with them, the
   *  results of their `stateAttachments` reads. */
  readonly boundStates: readonly string[];
  readonly stateAttachments: readonly StateAttachmentsQueryLike[];
  readonly storage: StoragePresenceQueryLike;
  readonly templateNames: TemplateNamesQueryLike;
  readonly toolSchema: ToolSchemaQueryLike;
  /** Absent for a door whose target cannot be a preset. */
  readonly presetVersions?: PresetVersionsQueryLike;
}): StateBindingEditorData {
  const { states, stateTemplates } = args;
  return {
    statesCatalog: statesCatalogFromList(
      states.data ?? [],
      attachmentsByState(args.boundStates, args.stateAttachments),
    ),
    templatesCatalog: templatesCatalogFromList(stateTemplates.data ?? []),
    templatedTextTemplates: templatedTextCatalog(args.storage, args.templateNames),
    inherited: args.presetVersions?.data?.find((v) => v.is_current)?.body.state_binding ?? null,
    sources: toolFieldSources(args.tool, args.toolSchema, args.outputSchema),
    loading: states.isPending || stateTemplates.isPending,
    error: catalogError(states, stateTemplates),
  };
}
