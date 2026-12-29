/**
 * The update list of one attached state. Each update applies AFTER the run: either
 * a template `update` jq (picked by name, whose declared input is authored through
 * the adapter mapping) or a custom jq over the tool output (its `.`, with the run input
 * bound as `$input` and the record as `$record`) that authors the whole op batch itself.
 * It applies on the run's result, or — for a template jq whose declared input is empty or
 * names `status` — on the reply's delivery outcome, where the platform sets `status` and the
 * adapter builds every other key. A binding with an outcome update applies only on a
 * conversation turn: a run outside one, and not resumed by one, fails with none of the binding's
 * updates applied. An optional op-id expression carries idempotency.
 */
import type { StateUpdate } from '@tai42/api-client';
import { type ReactNode, type Ref, useId, useState } from 'react';

import { Badge } from '../components/badge';
import { Field } from '../components/field';
import { CloseIcon } from '../components/icons';
import { Button } from '../components/primitives';
import { Select } from '../components/select';
import { TemplatedTextField } from '../components/templated-text-field';
import { useListRows } from '../schema-form/list-rows';
import {
  HeldAdapterMapping,
  platformInputAdapterHelp,
  type PlatformSetInput,
} from './AdapterMapping';
import type { TemplateJqSuggestion } from './BindingJqField';
import { BindingTemplatedJqField } from './BindingTemplatedJqField';
import { findByRef, type ResolvedTemplateJq } from './catalog';
import { programOptions } from './select-options';
import type { BindingSourceSchemas, TemplatedTextCatalog } from './types';
import type { HeldRows } from './use-mapping-rows';

const CUSTOM = '__custom__';

/** The input key the platform sets to the reply's delivery status on an outcome update. */
const OUTCOME_STATUS: PlatformSetInput = {
  key: 'status',
  setTo: "the reply's delivery status",
};

/**
 * Why an update cannot apply on the reply's delivery outcome, or `null` when it can. The
 * platform waits on an outcome only for a template jq, and a program that declares input
 * must declare the `status` it sets. An unresolved program is not refused here.
 */
type OutcomeRefusal = 'custom-jq' | 'no-status-param';

function outcomeRefusal(
  isCustom: boolean,
  resolved: ResolvedTemplateJq | undefined,
): OutcomeRefusal | null {
  if (isCustom) return 'custom-jq';
  const params = resolved?.params ?? [];
  if (params.length > 0 && !params.includes(OUTCOME_STATUS.key)) return 'no-status-param';
  return null;
}

function OutcomeRefusalText({ refusal }: { readonly refusal: OutcomeRefusal }): ReactNode {
  if (refusal === 'custom-jq')
    return <>Waiting for the reply&apos;s delivery outcome needs a template jq.</>;
  return (
    <>
      Waiting for the reply&apos;s delivery outcome needs a program that declares{' '}
      <code>{OUTCOME_STATUS.key}</code>.
    </>
  );
}

function writesLabel(entry: ResolvedTemplateJq | undefined): string | null {
  if (entry?.writes === undefined || entry.writes.length === 0) return null;
  return entry.writes.map((path) => path.join('.')).join(', ');
}

/**
 * When an update applies: on the run's result, or on the reply's delivery outcome. An update
 * that cannot wait on the outcome offers the result alone and says why; an outcome update on a
 * door whose runs may start outside a conversation turn says it applies only on one.
 */
function UpdateAppliesField({
  on,
  outcomeRefused,
  outcomeOnlyOnTurn,
  onChange,
}: {
  readonly on: StateUpdate['on'];
  readonly outcomeRefused: OutcomeRefusal | null;
  readonly outcomeOnlyOnTurn: boolean;
  readonly onChange: (on: StateUpdate['on']) => void;
}): ReactNode {
  const hintId = useId();
  const outcomeAllowed = outcomeRefused === null;
  const turnHint = outcomeAllowed && on === 'outcome' && outcomeOnlyOnTurn;
  const hinted = !outcomeAllowed || turnHint;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}>
      <Field label="Applies">
        <Select
          value={on}
          onValueChange={(next) => {
            onChange(next === 'outcome' ? 'outcome' : 'result');
          }}
          aria-describedby={hinted ? hintId : undefined}
          options={[
            { value: 'result', label: "On the run's result" },
            {
              value: 'outcome',
              label: "On the reply's delivery outcome",
              disabled: !outcomeAllowed,
            },
          ]}
        />
      </Field>
      {outcomeRefused === null ? null : (
        <p id={hintId} className="tai-field-hint" style={{ margin: 0 }}>
          <OutcomeRefusalText refusal={outcomeRefused} />
        </p>
      )}
      {turnHint ? (
        <p id={hintId} className="tai-field-hint" style={{ margin: 0 }}>
          Applies only when this run is part of a conversation turn, or a conversation turn resumes
          it. Otherwise the run fails and none of this binding&apos;s updates apply.
        </p>
      ) : null}
    </div>
  );
}

/**
 * The update's source: a template jq picked by name, or a custom jq. A switch rebuilds the
 * update for the new source (no adapter, no jq carried over, the op id kept) and keeps when it
 * applies only where the new source can still wait on the reply's delivery outcome.
 */
function UpdateSourceSelect({
  update,
  resolved: current,
  index,
  updateJq,
  onChange,
}: {
  readonly update: StateUpdate;
  /** The program the update's stored name resolves to, if any. */
  readonly resolved: ResolvedTemplateJq | undefined;
  readonly index: number;
  readonly updateJq: readonly ResolvedTemplateJq[];
  readonly onChange: (update: StateUpdate) => void;
}): ReactNode {
  const switchTo = (next: string): StateUpdate => {
    const isCustom = next === CUSTOM;
    const resolved = isCustom ? undefined : findByRef(next, updateJq);
    return {
      template_jq: isCustom ? null : next,
      jq: isCustom ? { content: '' } : null,
      adapter: null,
      op_id: update.op_id,
      on: outcomeRefusal(isCustom, resolved) === null ? update.on : 'result',
    };
  };
  const chosen = current?.ref ?? update.template_jq;
  return (
    <Field label={`Update source ${String(index + 1)}`} hideLabel>
      <Select
        placeholder="Choose a template jq"
        value={update.jq !== null ? CUSTOM : (chosen ?? '')}
        onValueChange={(next) => {
          onChange(switchTo(next));
        }}
        groups={[
          {
            label: 'Template jq',
            options: programOptions(updateJq, chosen),
          },
          { label: 'Custom', options: [{ value: CUSTOM, label: 'Custom jq' }] },
        ]}
      />
    </Field>
  );
}

function UpdateRowEditor({
  update,
  index,
  updateJq,
  outcomeOnlyOnTurn,
  sources,
  suggestions,
  templates,
  onChange,
  onRemove,
  removeRef,
}: {
  readonly update: StateUpdate;
  readonly index: number;
  readonly updateJq: readonly ResolvedTemplateJq[];
  readonly outcomeOnlyOnTurn: boolean;
  readonly sources?: BindingSourceSchemas;
  readonly suggestions?: readonly TemplateJqSuggestion[];
  readonly templates?: TemplatedTextCatalog;
  readonly onChange: (update: StateUpdate) => void;
  readonly onRemove: () => void;
  readonly removeRef: Ref<HTMLButtonElement>;
}): ReactNode {
  const isCustom = update.jq !== null;
  const resolved =
    update.template_jq !== null ? findByRef(update.template_jq, updateJq) : undefined;
  const writes = writesLabel(resolved);
  const onOutcome = update.on === 'outcome';
  // Held here, since the mapping form leaves the page while the adapter is a stored template.
  const [mappingRows, setMappingRows] = useState<HeldRows>(null);

  return (
    <div
      data-testid={`update-row-${String(index)}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--tai-space-2)',
        padding: 'var(--tai-space-2)',
        border: '1px solid var(--tai-color-border)',
        borderRadius: 'var(--tai-radius-md)',
      }}
    >
      <div
        style={{
          display: 'flex',
          gap: 'var(--tai-space-2)',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <UpdateSourceSelect
          update={update}
          resolved={resolved}
          index={index}
          updateJq={updateJq}
          onChange={(next) => {
            setMappingRows(null);
            onChange(next);
          }}
        />
        {writes !== null ? <Badge variant="neutral">{`writes: ${writes}`}</Badge> : null}
        <Button
          ref={removeRef}
          type="button"
          variant="ghost"
          aria-label={`Remove update ${String(index + 1)}`}
          onClick={onRemove}
        >
          <CloseIcon aria-hidden="true" />
        </Button>
      </div>

      {isCustom ? (
        <BindingTemplatedJqField
          label={`Custom update jq ${String(index + 1)}`}
          required
          description={
            <>
              A jq over the tool output (<code className="tai-mono">.</code>), with{' '}
              <code className="tai-mono">$input</code> and <code className="tai-mono">$record</code>{' '}
              bound, returning an op batch whose paths start at the record root.
            </>
          }
          value={update.jq}
          onChange={(next) => {
            onChange({ ...update, jq: next ?? { content: '' } });
          }}
          suggestions={suggestions}
          templates={templates}
        />
      ) : (
        <TemplatedTextField
          // The field seeds its text once, so another program's adapter needs a field anew.
          key={resolved === undefined ? '__none__' : `${resolved.template}.${resolved.name}`}
          label="Adapter"
          value={update.adapter}
          templates={templates?.templates}
          templatesLoading={templates?.loading}
          templatesError={templates?.error}
          onTemplatesRetry={templates?.onRetry}
          storedDescription={onOutcome ? platformInputAdapterHelp(OUTCOME_STATUS) : undefined}
          storageAbsent={templates?.storageAbsent}
          storagePresenceLoading={templates?.storagePresenceLoading}
          onChange={(next) => {
            onChange({ ...update, adapter: next });
          }}
          renderInline={({ value: inlineValue, onChange: onInline }) => (
            <HeldAdapterMapping
              holder={{ held: mappingRows, onHold: setMappingRows }}
              declaredInput={resolved?.params ?? []}
              platformInput={onOutcome ? [OUTCOME_STATUS] : undefined}
              value={inlineValue}
              sources={sources}
              suggestions={suggestions}
              onChange={(adapterJq) => {
                onInline(adapterJq ?? '');
              }}
            />
          )}
        />
      )}

      <UpdateAppliesField
        on={update.on}
        outcomeRefused={outcomeRefusal(isCustom, resolved)}
        outcomeOnlyOnTurn={outcomeOnlyOnTurn}
        onChange={(on) => {
          onChange({ ...update, on });
        }}
      />

      <BindingTemplatedJqField
        label="Op id"
        description="Optional — an idempotency-key expression."
        value={update.op_id}
        onChange={(next) => {
          onChange({ ...update, op_id: next });
        }}
        suggestions={suggestions}
        templates={templates}
      />
    </div>
  );
}

export interface UpdateListProps {
  readonly updates: readonly StateUpdate[];
  readonly onChange: (updates: readonly StateUpdate[]) => void;
  readonly updateJq: readonly ResolvedTemplateJq[];
  /**
   * A run of this door may start outside a conversation turn, so an update that applies on
   * the reply's outcome applies only when the run is part of a conversation turn or one
   * resumes it.
   */
  readonly outcomeOnlyOnTurn: boolean;
  readonly sources?: BindingSourceSchemas;
  readonly suggestions?: readonly TemplateJqSuggestion[];
  readonly templates?: TemplatedTextCatalog;
}

export function UpdateList({
  updates,
  onChange,
  updateJq,
  outcomeOnlyOnTurn,
  sources,
  suggestions,
  templates,
}: UpdateListProps): ReactNode {
  const list = useListRows(updates, onChange);
  const add = (): void => {
    const first = updateJq[0];
    const next: StateUpdate =
      first !== undefined
        ? { template_jq: first.ref, jq: null, adapter: null, op_id: null, on: 'result' }
        : { template_jq: null, jq: { content: '' }, adapter: null, op_id: null, on: 'result' };
    list.add(next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
      {list.rows.map(({ id, item: update }, index) => (
        <UpdateRowEditor
          key={id}
          removeRef={list.removeRef(id)}
          update={update}
          index={index}
          updateJq={updateJq}
          outcomeOnlyOnTurn={outcomeOnlyOnTurn}
          sources={sources}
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
          Add update
        </Button>
      </div>
    </div>
  );
}
