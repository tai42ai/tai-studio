/**
 * Folds the results of a door's binding reads ({@link stateBindingReads},
 * {@link inheritedBindingReads}) into the props the door hands `StateBindingSection`.
 * It takes the query RESULTS structurally (the fields it reads), so a TanStack query
 * result satisfies each argument and the SDK adds no data-layer dependency.
 */
import type {
  StateAttachmentRow,
  StateBinding,
  StateListItem,
  StateTemplateListItem,
} from '@tai42/api-client';

import type { RefreshableRead } from '../components/failed-refresh-notice';
import { errorMessage } from '../errors';
import type { JsonSchema } from '../schema-form/types';
import {
  attachedTemplatesFromList,
  fieldPathsFromSchema,
  statesCatalogFromList,
  templatesCatalogFromList,
} from './build-catalog';
import type { BindingOpeningRead } from './opening-read';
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
export interface ListQueryLike<T> extends BindingOpeningRead {
  readonly data: readonly T[] | undefined;
  readonly isPending: boolean;
}

/** The target tool's schema query result, as the fold reads it. */
export interface ToolSchemaQueryLike extends BindingOpeningRead {
  readonly data: { readonly input?: unknown; readonly output?: unknown } | undefined;
  readonly isPending: boolean;
}

/** A preset target's version-history query result, as the fold reads it. */
export interface PresetVersionsQueryLike extends BindingOpeningRead {
  readonly data:
    | readonly {
        readonly is_current: boolean;
        readonly body: { readonly state_binding?: StateBinding | null };
      }[]
    | undefined;
}

/** One state's attachments query result, as the fold reads it. */
export type StateAttachmentsQueryLike = ListQueryLike<
  Pick<StateAttachmentRow, 'template' | 'attached'>
>;

/** Each bound state's attachments read, keyed by state: the attached templates once
 *  read (kept over a failed re-read, which the door's line says), else the read's loading or
 *  its failed opening. */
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
    if (read.data !== undefined) {
      out.set(state, { status: 'ready', templates: attachedTemplatesFromList(read.data) });
    } else if (read.isLoadingError) {
      out.set(state, { status: 'error', message: errorMessage(read.error) });
    } else {
      out.set(state, { status: 'loading' });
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
    reads: [toolSchema],
  };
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
  /** The reads that find a preset target's own binding ({@link inheritedBindingReads});
   *  absent for a door whose target cannot be a preset. */
  readonly inherited?: {
    readonly presets: BindingOpeningRead;
    readonly presetVersions: PresetVersionsQueryLike;
  };
}): StateBindingEditorData {
  const { states, stateTemplates, inherited } = args;
  return {
    statesCatalog: statesCatalogFromList(
      states.data ?? [],
      attachmentsByState(args.boundStates, args.stateAttachments),
    ),
    templatesCatalog: templatesCatalogFromList(stateTemplates.data ?? []),
    templatedTextTemplates: templatedTextCatalog(args.storage, args.templateNames),
    inherited:
      inherited?.presetVersions.data?.find((v) => v.is_current)?.body.state_binding ?? null,
    inheritedReads: inherited === undefined ? [] : [inherited.presets, inherited.presetVersions],
    sources: toolFieldSources(args.tool, args.toolSchema, args.outputSchema),
    loading: states.isPending || stateTemplates.isPending,
    catalogReads: [states, stateTemplates],
  };
}

/** The results of a door's binding reads, as its line of a failed re-read takes them. */
export interface StateBindingRefreshReads {
  readonly states: RefreshableRead;
  readonly stateTemplates: RefreshableRead;
  readonly stateAttachments: readonly RefreshableRead[];
  readonly storage: RefreshableRead;
  readonly templateNames: RefreshableRead;
  readonly toolSchema: RefreshableRead;
  readonly inherited?: {
    readonly presets: RefreshableRead;
    readonly presetVersions: RefreshableRead;
  };
}

/** Every read behind the binding editor, for the door's line of a failed re-read. */
export function stateBindingRefreshReads(reads: StateBindingRefreshReads): RefreshableRead[] {
  const { inherited } = reads;
  return [
    reads.states,
    reads.stateTemplates,
    reads.storage,
    reads.templateNames,
    reads.toolSchema,
    ...reads.stateAttachments,
    ...(inherited === undefined ? [] : [inherited.presets, inherited.presetVersions]),
  ];
}
