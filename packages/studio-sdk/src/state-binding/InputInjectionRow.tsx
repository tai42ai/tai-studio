/**
 * The input-injection list of one attached state. Each row injects a value into the
 * run input BEFORE the run: either a template `input` jq (picked by name; a program
 * that declares params takes a required `params` jq over the run input building its
 * `$params` object, a program that declares none takes no `params`) or a custom jq
 * over the record, placed under the `into` run-input field.
 */
import type { StateInjection, TemplatedText } from '@tai42/api-client';
import type { ReactNode, Ref } from 'react';

import { Field } from '../components/field';
import { CloseIcon } from '../components/icons';
import { TextInput } from '../components/inputs';
import { Button } from '../components/primitives';
import { Select } from '../components/select';
import { useListRows } from '../schema-form/list-rows';
import type { TemplateJqSuggestion } from './BindingJqField';
import { BindingTemplatedJqField } from './BindingTemplatedJqField';
import { findByRef, type ResolvedTemplateJq } from './catalog';
import type { TemplatedTextCatalog } from './types';

function optionLabel(entry: ResolvedTemplateJq): string {
  return entry.description !== undefined && entry.description !== ''
    ? `${entry.ref} — ${entry.description}`
    : entry.ref;
}

const CUSTOM = '__custom__';

/** The params field's label stem; row `n` reads `${INJECTION_PARAMS_LABEL} n`. */
export const INJECTION_PARAMS_LABEL = 'Injection params';

/** The empty source a required params field starts from; the save refuses it until filled. */
const EMPTY_PARAMS: TemplatedText = { content: '' };

/**
 * The `params` an injection carries once `entry` is its program: a required one when
 * the program declares params, none when it declares none, and the stored value while
 * the entry's declared params are unresolved.
 */
function paramsFor(
  entry: ResolvedTemplateJq | undefined,
  stored: TemplatedText | null,
): TemplatedText | null {
  const declared = entry?.params;
  if (declared === undefined) return stored;
  return declared.length > 0 ? (stored ?? EMPTY_PARAMS) : null;
}

function paramsDescription(entry: ResolvedTemplateJq | undefined): ReactNode {
  const declared = entry?.params;
  const keys =
    declared !== undefined && declared.length > 0 ? ` with keys: ${declared.join(', ')}` : '';
  return (
    <>
      A jq over the run input (<code className="tai-mono">.</code>) returning the program&apos;s{' '}
      <code className="tai-mono">$params</code> object{keys}.
    </>
  );
}

function InjectionRow({
  injection,
  index,
  inputJq,
  suggestions,
  templates,
  onChange,
  onRemove,
  removeRef,
}: {
  readonly injection: StateInjection;
  readonly index: number;
  readonly inputJq: readonly ResolvedTemplateJq[];
  readonly suggestions?: readonly TemplateJqSuggestion[];
  readonly templates?: TemplatedTextCatalog;
  readonly onChange: (injection: StateInjection) => void;
  readonly onRemove: () => void;
  readonly removeRef: Ref<HTMLButtonElement>;
}): ReactNode {
  const isCustom = injection.jq !== null;
  const selectValue = isCustom ? CUSTOM : (injection.template_jq ?? '');
  const program =
    injection.template_jq !== null ? findByRef(injection.template_jq, inputJq) : undefined;
  const takesParams = !isCustom && paramsFor(program, injection.params) !== null;
  // A stored params its program no longer declares stays visible with the error the
  // save would meet, so the user sees what is sent and can clear it.
  const staleParams = !isCustom && !takesParams && injection.params !== null;

  return (
    <div
      data-testid={`injection-row-${String(index)}`}
      style={{
        display: 'flex',
        gap: 'var(--tai-space-2)',
        alignItems: 'flex-start',
        flexWrap: 'wrap',
      }}
    >
      <Field label={`Injection source ${String(index + 1)}`} hideLabel>
        <Select
          placeholder="Choose a template jq"
          value={selectValue}
          onValueChange={(next) => {
            if (next === CUSTOM)
              onChange({
                template_jq: null,
                jq: { content: '' },
                params: null,
                into: injection.into,
              });
            else
              onChange({
                ...injection,
                template_jq: next,
                jq: null,
                params: paramsFor(findByRef(next, inputJq), injection.params),
              });
          }}
          groups={[
            {
              label: 'Template jq',
              options: inputJq.map((entry) => ({ value: entry.ref, label: optionLabel(entry) })),
            },
            { label: 'Custom', options: [{ value: CUSTOM, label: 'Custom jq' }] },
          ]}
        />
      </Field>
      {isCustom ? (
        <BindingTemplatedJqField
          label={`Custom injection jq ${String(index + 1)}`}
          required
          value={injection.jq}
          onChange={(next) => {
            onChange({ ...injection, jq: next ?? { content: '' } });
          }}
          suggestions={suggestions}
          templates={templates}
        />
      ) : takesParams ? (
        <BindingTemplatedJqField
          label={`${INJECTION_PARAMS_LABEL} ${String(index + 1)}`}
          required
          description={paramsDescription(program)}
          value={injection.params}
          onChange={(next) => {
            onChange({ ...injection, params: next ?? EMPTY_PARAMS });
          }}
          suggestions={suggestions}
          templates={templates}
        />
      ) : staleParams ? (
        <BindingTemplatedJqField
          label={`${INJECTION_PARAMS_LABEL} ${String(index + 1)}`}
          error="This template jq declares no params. Clear this params jq to save."
          value={injection.params}
          onChange={(next) => {
            onChange({ ...injection, params: next });
          }}
          suggestions={suggestions}
          templates={templates}
        />
      ) : null}
      <Field label={`Into field ${String(index + 1)}`} hideLabel>
        <TextInput
          placeholder="Input field"
          value={injection.into}
          onChange={(event) => {
            onChange({ ...injection, into: event.target.value });
          }}
        />
      </Field>
      <Button
        ref={removeRef}
        type="button"
        variant="ghost"
        aria-label={`Remove input ${String(index + 1)}`}
        onClick={onRemove}
      >
        <CloseIcon aria-hidden="true" />
      </Button>
    </div>
  );
}

export interface InjectionListProps {
  readonly injections: readonly StateInjection[];
  readonly onChange: (injections: readonly StateInjection[]) => void;
  readonly inputJq: readonly ResolvedTemplateJq[];
  readonly suggestions?: readonly TemplateJqSuggestion[];
  readonly templates?: TemplatedTextCatalog;
}

export function InjectionList({
  injections,
  onChange,
  inputJq,
  suggestions,
  templates,
}: InjectionListProps): ReactNode {
  const list = useListRows(injections, onChange);
  const add = (): void => {
    const first = inputJq[0];
    const next: StateInjection =
      first !== undefined
        ? { template_jq: first.ref, jq: null, params: paramsFor(first, null), into: '' }
        : { template_jq: null, jq: { content: '' }, params: null, into: '' };
    list.add(next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
      {list.rows.map(({ id, item: injection }, index) => (
        <InjectionRow
          key={id}
          removeRef={list.removeRef(id)}
          injection={injection}
          index={index}
          inputJq={inputJq}
          suggestions={suggestions}
          templates={templates}
          onChange={(next) => {
            list.set(id, next);
          }}
          onRemove={() => {
            list.remove(id);
          }}
        />
      ))}
      <div>
        <Button ref={list.addRef} type="button" variant="ghost" onClick={add}>
          Add input
        </Button>
      </div>
    </div>
  );
}
