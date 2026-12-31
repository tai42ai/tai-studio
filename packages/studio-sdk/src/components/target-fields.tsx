/**
 * `TargetFields` — a record's target, the one set of controls every form naming a target
 * draws: the "Target kind" select over the kinds the form offers and, under it, the picker
 * of the picked kind (the tools, the agents, or the caller's sessions), each with its line.
 * Presentational: the host owns each read and hands it in, and configures the tool picker
 * with the tool list it offers. A form whose record calls its tool target draws the retry
 * choice under the tool picker. A kind change clears the name, so the name is only ever one
 * the picker chose for the kind on screen.
 */
import type { RetryLevel } from '@tai42/api-client';
import type { ReactNode } from 'react';

import { type AgentListQuery, AgentPicker } from './agent-picker';
import { Field } from './field';
import { RetryField } from './retry-field';
import { Select } from './select';
import { type SessionListQuery, SessionPicker } from './session-picker';
import { ToolPicker, type ToolPickerProps } from './tool-picker';

/** A kind of record target. */
export type TargetKind = 'agent' | 'tool' | 'session';

const KIND_LABEL: Readonly<Record<TargetKind, string>> = {
  agent: 'Agent',
  tool: 'Tool',
  session: 'Session',
};

/** Each kind's line under its picker when the form is saved with no target picked. */
export const TARGET_NAME_REQUIRED: Readonly<Record<TargetKind, string>> = {
  agent: 'An agent is required.',
  tool: 'A tool is required.',
  session: 'A session is required.',
};

/** The target's keys on any form value that carries one. */
export interface TargetChoice {
  target_kind?: TargetKind;
  target_name?: string;
  /** A tool target's retry choice; absent is the default. */
  retry?: RetryLevel;
}

/** The host's tool picker: everything but what the target's value and error decide. */
export type TargetToolPicker = Omit<ToolPickerProps, 'value' | 'onChange' | 'error' | 'label'>;

export interface TargetFieldsProps<T extends TargetChoice> {
  /** The form value (or sub-value) holding the target's kind and name. */
  readonly value: T;
  readonly onChange: (next: T) => void;
  /** The target kinds the form offers, in their listed order. */
  readonly kinds: readonly TargetKind[];
  /** The group's line, if the form gives one. */
  readonly description?: string | undefined;
  readonly kindError?: string | undefined;
  /** The picker's error: the form's own, or the server's refusal of the target. */
  readonly nameError?: string | undefined;
  /** Whether the record calls its tool target, and so carries a retry choice. */
  readonly offersRetry?: boolean | undefined;
  readonly tool: TargetToolPicker;
  readonly agents: AgentListQuery;
  /** The line under the Agent picker, if the form gives one. */
  readonly agentLine?: string | undefined;
  readonly sessions: SessionListQuery;
  /** The line under the Session picker. */
  readonly sessionLine: string;
}

export function TargetFields<T extends TargetChoice>({
  value,
  onChange,
  kinds,
  description,
  kindError,
  nameError,
  offersRetry = false,
  tool,
  agents,
  agentLine,
  sessions,
  sessionLine,
}: TargetFieldsProps<T>): ReactNode {
  const kind = value.target_kind;
  const name = value.target_name ?? '';
  const setName = (next: string): void => {
    onChange({ ...value, target_name: next });
  };
  return (
    <Field group label="Target" description={description}>
      <Field label="Target kind" error={kindError}>
        <Select
          value={kind ?? ''}
          placeholder="Select a target kind"
          options={kinds.map((offered) => ({ value: offered, label: KIND_LABEL[offered] }))}
          onValueChange={(next) => {
            const picked = kinds.find((offered) => offered === next);
            if (picked === undefined) return;
            const { target_name: _cleared, ...rest } = value;
            onChange({ ...rest, target_kind: picked } as T);
          }}
        />
      </Field>
      {kind === 'tool' ? (
        <ToolPicker {...tool} value={name} onChange={setName} label="Tool" error={nameError} />
      ) : null}
      {kind === 'tool' && offersRetry ? (
        <RetryField
          value={value.retry}
          onChange={(retry) => {
            onChange({ ...value, retry });
          }}
        />
      ) : null}
      {kind === 'agent' ? (
        <AgentPicker
          query={agents}
          value={name}
          onValueChange={setName}
          description={agentLine}
          error={nameError}
        />
      ) : null}
      {kind === 'session' ? (
        <SessionPicker
          query={sessions}
          value={name}
          onValueChange={setName}
          description={sessionLine}
          error={nameError}
        />
      ) : null}
    </Field>
  );
}
