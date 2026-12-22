/**
 * The optional state-binding editor — one editor on every door (a preset, a channel
 * route, a schedule, a hook, or a plugin's own door). It attaches one or
 * more states, each with the templates it attaches on save, a subject/scope, input
 * injections evaluated before the run when the door offers them, and updates applied
 * after it.
 *
 * It lives in the Studio SDK so every plugin door reuses it; it holds NO edge to jq
 * (the jq fields render through the host's ambient expression door, else a plain
 * textarea) and paints from SDK tokens only.
 */
import type { StateAttach, StateBinding } from '@tai42/api-client';
import { type ReactNode, useMemo } from 'react';

import { Button, EmptyState, ErrorState, Skeleton } from '../components/primitives';
import { errorMessage } from '../errors';
import { blankAttachBase, type StateAttachBase, type StateBindingBase } from './binding-value';
import type { TemplateCallNaming, TemplateJqTarget } from './catalog';
import { type BindingOpeningRead, retryOf } from './opening-read';
import { type AttachInjections, StateAttachRow } from './StateAttachRow';
import type {
  BindingSourceSchemas,
  BindingStateOption,
  BindingTemplateOption,
  TemplatedTextCatalog,
} from './types';
import { useListChanges } from './use-list-changes';

/** What the editor shows on every kind of door: the catalogs and the door's run context. */
export interface StateBindingEditorBaseProps {
  /** The states this door may bind, each with its attached templates and fields. */
  readonly statesCatalog: readonly BindingStateOption[];
  /** The templates the editor may attach (attach-on-use), each with its template jq. */
  readonly templatesCatalog: readonly BindingTemplateOption[];
  /** The run's output/input field paths a picker offers when a schema is known. */
  readonly sources?: BindingSourceSchemas;
  /**
   * The TARGET's own binding (e.g. the preset a route dispatches), passed by the door
   * screen — never fetched here. A state this binding names that the inherited one
   * also names shows a precedence warning on its card.
   */
  readonly inherited?: StateBindingBase | null;
  /**
   * The reads the door makes for `inherited`; while one's opening read has failed the
   * target's own binding is unknown, and the editor says so with Retry.
   */
  readonly inheritedReads?: readonly BindingOpeningRead[];
  /** The catalog fetch is in flight. */
  readonly loading?: boolean;
  /** The reads the states and templates catalogs come from; a failed opening read is said with Retry. */
  readonly catalogReads?: readonly BindingOpeningRead[];
  /** The stored templates a templated-text field's id picker offers, resolved by the door. */
  readonly templatedTextTemplates?: TemplatedTextCatalog;
  /**
   * A run of this door may start outside a conversation turn (a preset, a hook, a schedule),
   * so an update set to apply on the reply's delivery outcome applies only when the run is
   * part of a conversation turn or one resumes it.
   */
  readonly outcomeOnlyOnTurn: boolean;
  /**
   * How the host names the `tjq_…` call of an attached template jq, given the whole binding;
   * absent, a call is named as the platform's tool door names it (`tjq_<name>`, or
   * `tjq_<enc(template)>__<name>` when two templates of the attach declare the name, where
   * `enc` spells each `-` of the template name as `_`).
   */
  readonly templateCallName?: TemplateCallNaming;
}

/** The editor on a door that offers input injections: each attach carries its list. */
export interface StateBindingEditorWithInjectionsProps extends StateBindingEditorBaseProps {
  readonly inputInjections: true;
  /** The binding, or `null` when the door binds no state. */
  readonly value: StateBinding | null;
  readonly onChange: (value: StateBinding | null) => void;
}

/** The editor on a door that offers no input injections: its attaches carry none. */
export interface StateBindingEditorWithoutInjectionsProps extends StateBindingEditorBaseProps {
  readonly inputInjections: false;
  /** The binding, or `null` when the door binds no state. */
  readonly value: StateBindingBase | null;
  readonly onChange: (value: StateBindingBase | null) => void;
}

/** The editor's props; `inputInjections` says which kind of door hosts it. */
export type StateBindingEditorProps =
  StateBindingEditorWithInjectionsProps | StateBindingEditorWithoutInjectionsProps;

function blankAttachWithInjections(): StateAttach {
  return { ...blankAttachBase(), input_injections: [] };
}

function attachInjections(
  attach: StateAttach,
  onChange: (attach: StateAttach) => void,
): AttachInjections {
  return {
    value: attach.input_injections,
    onChange: (next) => {
      onChange({ ...attach, input_injections: [...next] });
    },
  };
}

export function StateBindingEditor(props: StateBindingEditorProps): ReactNode {
  if (props.loading === true) {
    return (
      <div
        role="status"
        aria-label="Loading the state binding"
        aria-busy="true"
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}
      >
        <Skeleton height={32} />
        <Skeleton height={32} />
      </div>
    );
  }
  const catalogFailed = (props.catalogReads ?? []).find((read) => read.isLoadingError);
  if (catalogFailed !== undefined) {
    return (
      <ErrorState
        message={`Could not load the states and templates: ${errorMessage(catalogFailed.error)}`}
        onRetry={retryOf(catalogFailed)}
      />
    );
  }
  if (props.inputInjections) {
    return (
      <AttachList
        editor={props}
        states={props.value?.states ?? []}
        onChange={props.onChange}
        blank={blankAttachWithInjections}
        injectionsOf={attachInjections}
        emptyDescription="Attach a state to inject a value into the run and update the record after it."
      />
    );
  }
  return (
    <AttachList
      editor={props}
      states={props.value?.states ?? []}
      onChange={props.onChange}
      blank={blankAttachBase}
      emptyDescription="Attach a state to call its templates from the run's jq and update the record after it."
    />
  );
}

/** The attach cards of one binding, for the attach shape `A` of the hosting door. */
function AttachList<A extends StateAttachBase>({
  editor,
  states,
  onChange,
  blank,
  injectionsOf,
  emptyDescription,
}: {
  readonly editor: StateBindingEditorBaseProps;
  readonly states: readonly A[];
  readonly onChange: (value: { states: A[] } | null) => void;
  readonly blank: () => A;
  /** The door's input injections of one attach; absent on a door that offers none. */
  readonly injectionsOf?: (attach: A, onChange: (attach: A) => void) => AttachInjections;
  readonly emptyDescription: string;
}): ReactNode {
  const changeStates = useListChanges(states, (next) => {
    onChange(next.length === 0 ? null : { states: [...next] });
  });
  const { statesCatalog, templatesCatalog, sources, inherited, outcomeOnlyOnTurn } = editor;
  const inheritedFailed = (editor.inheritedReads ?? []).find((read) => read.isLoadingError);
  const naming = editor.templateCallName;
  // The host names a call over the whole binding, so every card's names follow it.
  const templateCallName = useMemo(() => {
    if (naming === undefined) return undefined;
    const binding: StateBindingBase = { states: [...states] };
    return (target: TemplateJqTarget): string => naming(target, binding);
  }, [naming, states]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-3)' }}>
      {inheritedFailed === undefined ? null : (
        <ErrorState
          message={`Could not read the target's own state binding: ${errorMessage(inheritedFailed.error)}`}
          onRetry={retryOf(inheritedFailed)}
        />
      )}
      {states.length === 0 ? (
        <EmptyState
          title="No state bound"
          description={emptyDescription}
          action={
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                changeStates(() => [blank()]);
              }}
            >
              Attach a state
            </Button>
          }
        />
      ) : (
        <>
          {states.map((attach, index) => {
            const setAttach = (next: A): void => {
              changeStates((all) =>
                all.map((current, position) => (position === index ? next : current)),
              );
            };
            const inheritedAttach =
              attach.state === ''
                ? undefined
                : inherited?.states.find((entry) => entry.state === attach.state);
            return (
              <StateAttachRow
                // Positional identity within a save; a state name may be blank while picking.
                key={index}
                attach={attach}
                statesCatalog={statesCatalog}
                templatesCatalog={templatesCatalog}
                sources={sources}
                templates={editor.templatedTextTemplates}
                outcomeOnlyOnTurn={outcomeOnlyOnTurn}
                templateCallName={templateCallName}
                inherited={
                  inheritedAttach === undefined
                    ? undefined
                    : {
                        subject_expr: inheritedAttach.subject_expr,
                        scope_expr: inheritedAttach.scope_expr,
                      }
                }
                onChange={(next) => {
                  setAttach({ ...attach, ...next });
                }}
                injections={injectionsOf?.(attach, setAttach)}
                onRemove={() => {
                  changeStates((all) => all.filter((_, position) => position !== index));
                }}
              />
            );
          })}
          <div>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                changeStates((all) => [...all, blank()]);
              }}
            >
              Attach a state
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
