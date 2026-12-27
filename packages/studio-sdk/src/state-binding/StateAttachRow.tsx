/**
 * One attached state of a binding: the state selector, the templates it attaches
 * (attach-on-use — a not-yet-attached pick shows the "attached on save" hint), the subject
 * and scope expressions, the input injections when the door offers them, and the updates.
 */
import type { StateInjection, TemplatedText } from '@tai42/api-client';
import { type ReactNode, type Ref, useMemo } from 'react';

import { Checkbox } from '../components/checkbox';
import { CodeBlock } from '../components/code-block';
import { Field } from '../components/field';
import { AlertTriangleIcon, CloseIcon } from '../components/icons';
import { Button } from '../components/primitives';
import { Select } from '../components/select';
import { templatedTextSummary } from '../components/templated-text-field';
import type { StateAttachBase } from './binding-value';
import type { TemplateJqSuggestion } from './BindingJqField';
import { resolveTemplateJq, type TemplateJqTarget } from './catalog';
import { InjectionList } from './InputInjectionRow';
import { SubjectScopeFields } from './SubjectScopeFields';
import type {
  BindingSourceSchemas,
  BindingStateAttachments,
  BindingStateOption,
  BindingTemplateOption,
  TemplatedTextCatalog,
} from './types';
import { UpdateList } from './UpdateRow';

const ATTACH_ON_USE_HINT = 'This template will be attached to the state when you save.';

/** The subject/scope of the target's own (inherited) binding for a state this one also names. */
export interface InheritedSubject {
  readonly subject_expr: TemplatedText | null;
  readonly scope_expr: TemplatedText | null;
}

/** An omitted subject is the record the run's context supplies for the state's subject kind. */
function subjectSummary(value: TemplatedText | null): string {
  return value === null ? 'from the run context' : templatedTextSummary(value);
}

/** The input injections of an attach on a door that offers them, and their setter. */
export interface AttachInjections {
  readonly value: readonly StateInjection[];
  readonly onChange: (injections: readonly StateInjection[]) => void;
}

/** The stored binding's raw jq, for the unresolved-catalog read-only fallback. */
function rawBindingLines(
  attach: StateAttachBase,
  injections: readonly StateInjection[] | undefined,
): string {
  const lines = [`subject: ${subjectSummary(attach.subject_expr)}`];
  if (attach.scope_expr !== null) lines.push(`scope: ${templatedTextSummary(attach.scope_expr)}`);
  for (const injection of injections ?? []) {
    const params =
      injection.params !== null ? ` params ${templatedTextSummary(injection.params)}` : '';
    lines.push(
      `input ${injection.into || '(unset)'} <- ${injection.template_jq ?? templatedTextSummary(injection.jq)}${params}`,
    );
  }
  for (const update of attach.updates) {
    const ref = update.template_jq ?? templatedTextSummary(update.jq);
    const adapter =
      update.adapter !== null ? ` adapter ${templatedTextSummary(update.adapter)}` : '';
    const applies = update.on === 'outcome' ? " applies on the reply's delivery outcome" : '';
    lines.push(`update ${ref}${adapter}${applies}`);
  }
  return lines.join('\n');
}

export interface StateAttachRowProps {
  readonly attach: StateAttachBase;
  readonly onChange: (attach: StateAttachBase) => void;
  readonly onRemove: () => void;
  /** The ref of the card's remove button. */
  readonly removeRef?: Ref<HTMLButtonElement>;
  /** The attach's input injections, on a door that offers them; absent, the card has no
   *  Inputs list. */
  readonly injections?: AttachInjections;
  readonly statesCatalog: readonly BindingStateOption[];
  readonly templatesCatalog: readonly BindingTemplateOption[];
  readonly sources?: BindingSourceSchemas;
  /** The target's own binding subject for this state, when it also binds it (precedence). */
  readonly inherited?: InheritedSubject;
  /** The stored templates a templated-text field's id picker offers. */
  readonly templates?: TemplatedTextCatalog;
  /**
   * A run of this door may start outside a conversation turn, so an update that applies on
   * the reply's outcome applies only when the run is part of a conversation turn or one
   * resumes it.
   */
  readonly outcomeOnlyOnTurn: boolean;
  /**
   * The call name the host gives each attached `input` jq's `tjq_…` insert; absent, no
   * field offers an insert.
   */
  readonly templateCallName?: (target: TemplateJqTarget) => string;
}

export function StateAttachRow({
  attach,
  onChange,
  onRemove,
  removeRef,
  injections,
  statesCatalog,
  templatesCatalog,
  sources,
  inherited,
  templates,
  outcomeOnlyOnTurn,
  templateCallName,
}: StateAttachRowProps): ReactNode {
  const stateOption = statesCatalog.find((option) => option.name === attach.state);
  // A bound state or template absent on the server cannot resolve its pickers: show
  // the raw jq read-only rather than a blank form.
  const stateMissing = attach.state !== '' && stateOption === undefined;
  const missingTemplates = attach.templates.filter(
    (name) => !templatesCatalog.some((template) => template.name === name),
  );
  const unresolved = stateMissing || missingTemplates.length > 0;

  const inputJq = useMemo(
    () => resolveTemplateJq(attach.templates, templatesCatalog, 'input'),
    [attach.templates, templatesCatalog],
  );
  const updateJq = useMemo(
    () => resolveTemplateJq(attach.templates, templatesCatalog, 'update'),
    [attach.templates, templatesCatalog],
  );
  // An `update` jq returns an op batch and is never callable from an expression (it is
  // picked only by an update's own select), so the `tjq_…` insert suggestions offered to
  // every jq field of an UPDATE are the attached templates' `input`-purpose jq only. Such a
  // call reads the states' records, which a subject, a scope and an input's jq do not hold.
  // Only the host knows the name a call runs under: with no naming there is no insert.
  const suggestions: TemplateJqSuggestion[] = useMemo(
    () =>
      templateCallName === undefined
        ? []
        : inputJq.map((entry) => ({
            ref: entry.ref,
            purpose: entry.purpose,
            description: entry.description,
            callName: templateCallName({
              state: attach.state,
              template: entry.template,
              name: entry.name,
            }),
          })),
    [inputJq, templateCallName, attach.state],
  );

  const toggleTemplate = (name: string, checked: boolean): void => {
    const next = checked
      ? [...attach.templates, name]
      : attach.templates.filter((template) => template !== name);
    onChange({ ...attach, templates: next });
  };

  return (
    <div
      data-testid={`state-attach-${attach.state}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--tai-space-3)',
        padding: 'var(--tai-space-3)',
        border: '1px solid var(--tai-color-border)',
        borderRadius: 'var(--tai-radius-md)',
      }}
    >
      <AttachStateHeader
        state={attach.state}
        statesCatalog={statesCatalog}
        onSelectState={(next) => {
          // A new state resets the template picks (its attachments differ).
          onChange({ ...attach, state: next, templates: [] });
        }}
        onRemove={onRemove}
        removeRef={removeRef}
      />

      {inherited !== undefined && attach.state !== '' ? (
        <InheritedSubjectNote inherited={inherited} overrides={attach.subject_expr !== null} />
      ) : null}

      {attach.state !== '' && unresolved ? (
        <UnresolvedBinding attach={attach} injections={injections?.value} />
      ) : null}

      {attach.state !== '' && !unresolved ? (
        <ResolvedAttachBody
          attach={attach}
          injections={injections}
          templatesCatalog={templatesCatalog}
          attachments={stateOption?.attachments}
          suggestions={suggestions}
          templates={templates}
          sources={sources}
          inputJq={inputJq}
          updateJq={updateJq}
          outcomeOnlyOnTurn={outcomeOnlyOnTurn}
          onChange={onChange}
          onToggleTemplate={toggleTemplate}
        />
      ) : null}
    </div>
  );
}

/** The state selector plus the remove control. */
function AttachStateHeader({
  state,
  statesCatalog,
  onSelectState,
  onRemove,
  removeRef,
}: {
  readonly state: string;
  readonly statesCatalog: readonly BindingStateOption[];
  readonly onSelectState: (next: string) => void;
  readonly onRemove: () => void;
  readonly removeRef: Ref<HTMLButtonElement> | undefined;
}): ReactNode {
  return (
    <div
      style={{
        display: 'flex',
        gap: 'var(--tai-space-2)',
        alignItems: 'flex-end',
        flexWrap: 'wrap',
      }}
    >
      <Field label="State">
        <Select
          aria-label="State"
          placeholder="Choose a state"
          value={state}
          onValueChange={onSelectState}
          options={statesCatalog.map((option) => ({ value: option.name, label: option.name }))}
        />
      </Field>
      <Button
        ref={removeRef}
        type="button"
        variant="ghost"
        aria-label={`Remove state ${state === '' ? '(unset)' : state}`}
        onClick={onRemove}
      >
        <CloseIcon aria-hidden="true" />
      </Button>
    </div>
  );
}

/**
 * The precedence note shown when the target's own binding also binds this state: a subject set
 * here overrides the preset's (a warning); an omitted one takes the preset's (information).
 */
function InheritedSubjectNote({
  inherited,
  overrides,
}: {
  readonly inherited: InheritedSubject;
  readonly overrides: boolean;
}): ReactNode {
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        gap: 'var(--tai-space-2)',
        alignItems: 'flex-start',
        padding: 'var(--tai-space-2)',
        borderRadius: 'var(--tai-radius-md)',
        background: overrides ? 'var(--tai-color-warn-tint)' : 'var(--tai-color-surface-raised)',
        color: overrides ? 'var(--tai-color-warn-text)' : 'var(--tai-color-text)',
      }}
    >
      {overrides ? <AlertTriangleIcon aria-hidden="true" /> : null}
      <div>
        <strong>
          {overrides ? 'Overrides the preset’s subject' : 'Uses the preset’s subject'}
        </strong>
        <div style={{ display: 'flex', gap: 'var(--tai-space-2)', flexWrap: 'wrap' }}>
          <span style={{ color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}>
            Preset default:
          </span>
          <span style={{ fontFamily: 'var(--tai-font-mono)', fontSize: 'var(--tai-text-sm)' }}>
            {`subject: ${subjectSummary(inherited.subject_expr)}`}
            {inherited.scope_expr !== null
              ? `, scope: ${templatedTextSummary(inherited.scope_expr)}`
              : ''}
          </span>
        </div>
      </div>
    </div>
  );
}

/** The read-only fallback for a state/template the server no longer resolves: the raw jq. */
function UnresolvedBinding({
  attach,
  injections,
}: {
  readonly attach: StateAttachBase;
  readonly injections: readonly StateInjection[] | undefined;
}): ReactNode {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
      <p role="alert" style={{ margin: 0, color: 'var(--tai-color-err-text)' }}>
        Template not attached.
      </p>
      <CodeBlock code={rawBindingLines(attach, injections)} language="text" />
    </div>
  );
}

/** The resolved binding editor: the template checklist, subject/scope, the inputs when the
 *  door offers them, and updates. */
function ResolvedAttachBody({
  attach,
  injections,
  templatesCatalog,
  attachments,
  suggestions,
  templates,
  sources,
  inputJq,
  updateJq,
  outcomeOnlyOnTurn,
  onChange,
  onToggleTemplate,
}: {
  readonly attach: StateAttachBase;
  readonly injections: AttachInjections | undefined;
  readonly templatesCatalog: readonly BindingTemplateOption[];
  /** Absent when the door read no attachments for this state: no hint is shown. */
  readonly attachments: BindingStateAttachments | undefined;
  readonly suggestions: readonly TemplateJqSuggestion[];
  readonly templates?: TemplatedTextCatalog;
  readonly sources?: BindingSourceSchemas;
  readonly inputJq: ReturnType<typeof resolveTemplateJq>;
  readonly updateJq: ReturnType<typeof resolveTemplateJq>;
  readonly outcomeOnlyOnTurn: boolean;
  readonly onChange: (attach: StateAttachBase) => void;
  readonly onToggleTemplate: (name: string, checked: boolean) => void;
}): ReactNode {
  const attached = attachments?.status === 'ready' ? attachments.templates : undefined;
  return (
    <>
      <Field
        label="Templates"
        group
        description="One or more templates this binding attaches to the state."
        error={
          attachments?.status === 'error'
            ? `Couldn't read the templates attached to this state: ${attachments.message}`
            : undefined
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}>
          {attachments?.status === 'loading' ? (
            <span
              role="status"
              style={{ color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}
            >
              Reading the templates attached to this state…
            </span>
          ) : null}
          {templatesCatalog.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--tai-color-text-muted)' }}>
              No templates available.
            </p>
          ) : (
            templatesCatalog.map((template) => {
              const checked = attach.templates.includes(template.name);
              const willAttach =
                checked && attached !== undefined && !attached.includes(template.name);
              return (
                <div
                  key={template.name}
                  style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}
                >
                  <Checkbox
                    checked={checked}
                    label={template.name}
                    onCheckedChange={(next) => {
                      onToggleTemplate(template.name, next);
                    }}
                  />
                  {willAttach ? (
                    <span
                      style={{
                        color: 'var(--tai-color-text-muted)',
                        fontSize: 'var(--tai-text-sm)',
                      }}
                    >
                      {ATTACH_ON_USE_HINT}
                    </span>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </Field>

      <SubjectScopeFields
        subjectExpr={attach.subject_expr}
        scopeExpr={attach.scope_expr}
        templates={templates}
        onSubjectChange={(next) => {
          onChange({ ...attach, subject_expr: next });
        }}
        onScopeChange={(next) => {
          onChange({ ...attach, scope_expr: next });
        }}
      />

      {injections !== undefined ? (
        <Field label="Inputs" group>
          <InjectionList
            injections={injections.value}
            inputJq={inputJq}
            templates={templates}
            onChange={injections.onChange}
          />
        </Field>
      ) : null}

      <Field label="Updates" group>
        <UpdateList
          updates={attach.updates}
          updateJq={updateJq}
          outcomeOnlyOnTurn={outcomeOnlyOnTurn}
          sources={sources}
          suggestions={suggestions}
          templates={templates}
          onChange={(next) => {
            onChange({ ...attach, updates: [...next] });
          }}
        />
      </Field>
    </>
  );
}
