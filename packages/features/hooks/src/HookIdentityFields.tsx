/**
 * The register form's required identity block: name (read-only on a hook that is
 * edited; with the overwrite notice when a typed name hits a registered hook), topic, the target (its kind and the picker of the
 * kind: every registered tool, searchable and labelled with display names, flagging a
 * stored tool the deployment no longer lists; the agents; the caller's sessions), the
 * execution-key picker, and what each fire carries for the target's kind: a tool's
 * optional arguments JSON, or an agent or a session target's optional input; and last, how many
 * attempts a run of the hook gets, for every kind. Required-field
 * errors show only after a submit attempt; the save's refusal shows under its member.
 */
import type { AgentListing, SessionListing } from '@tai42/api-client';
import {
  type ExecutionKeyBinding,
  ExecutionKeyPicker,
  type ExecutionKeyQuery,
  Field,
  NumberInput,
  type PlacedRefusal,
  refusalUnder,
  TARGET_NAME_REQUIRED,
  TargetFields,
  type TargetKind,
  Textarea,
  TextInput,
  type ToolListQuery,
} from '@tai42/studio-sdk';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import type { HookFormFields } from './useHookFormFields';

const HOOK_TARGET_KINDS: readonly TargetKind[] = ['tool', 'agent', 'session'];

const AGENT_LINE =
  'Events with the same subject key reach one session; with no subject, every event reaches one. It opens on the first event, and again when it has ended or you choose another agent.';

const SESSION_LINE = 'Every event reaches this session.';

const INPUT_LINE =
  "{text, attachments}. Blank: the event's payload as text. With a start expression, what it builds from the event is sent and this is not.";

export interface HookIdentityFieldsProps {
  readonly fields: HookFormFields;
  readonly missing: {
    readonly name: boolean;
    readonly topic: boolean;
    readonly target: boolean;
  };
  /** The save's refusal, shown under the control of the member it names. */
  readonly refusal: PlacedRefusal | null;
  /** Whether a registered hook is edited: its name is its key, so a save under another name
   *  would register a second hook. */
  readonly nameFixed: boolean;
  readonly replacesExisting: boolean;
  readonly trimmedName: string;
  /** The api-key list read the execution-key picker renders. */
  readonly keysQuery: ExecutionKeyQuery;
  /** The registered-tools read the tool picker offers. */
  readonly toolsQuery: ToolListQuery;
  /** The raw-name → display-name map the tool picker labels its options with. */
  readonly toolDisplayNames: Readonly<Record<string, string>>;
  /** The raw-name → declared-description map the tool picker draws and searches. */
  readonly toolDescriptions: Readonly<Record<string, string>>;
  readonly agentsQuery: UseQueryResult<AgentListing>;
  readonly sessionsQuery: UseQueryResult<SessionListing>;
  /** How the form binds its key (`useExecutionKeyBinding()`). */
  readonly binding: ExecutionKeyBinding;
}

/** The flag the Tool picker puts on a stored tool the deployment no longer lists. */
export const TOOL_UNLISTED_LABEL = 'not registered';

/** What each fire carries for the target's kind: a tool's arguments, or the input. */
function HookFireField({
  fields,
  kind,
  refusal,
}: {
  readonly fields: HookFormFields;
  readonly kind: TargetKind | undefined;
  readonly refusal: PlacedRefusal | null;
}): ReactNode {
  if (kind === 'tool') {
    return (
      <Field
        label="Tool arguments"
        description="A JSON object of keyword arguments passed to the tool. Blank means none. An argument given here wins over the same name built by Start or sent by a link."
        error={fields.kwargsError ?? refusalUnder(refusal, 'tool_kwargs')}
      >
        <Textarea
          value={fields.toolKwargs}
          rows={4}
          placeholder='{ "channel": "ops" }'
          onChange={(event) => {
            fields.setToolKwargs(event.target.value);
          }}
        />
      </Field>
    );
  }
  return (
    <Field
      label="Input"
      description={INPUT_LINE}
      error={fields.inputError ?? refusalUnder(refusal, 'input')}
    >
      <Textarea
        value={fields.input}
        rows={4}
        onChange={(event) => {
          fields.setInput(event.target.value);
        }}
      />
    </Field>
  );
}

export function HookIdentityFields({
  fields,
  missing,
  refusal,
  nameFixed,
  replacesExisting,
  trimmedName,
  keysQuery,
  toolsQuery,
  toolDisplayNames,
  toolDescriptions,
  agentsQuery,
  sessionsQuery,
  binding,
}: HookIdentityFieldsProps): ReactNode {
  const { submitted } = fields;
  const kind = fields.target.target_kind;
  const targetRequired =
    submitted && missing.target && kind !== undefined ? TARGET_NAME_REQUIRED[kind] : undefined;
  return (
    <>
      <Field label="Name" error={submitted && missing.name ? 'A name is required.' : undefined}>
        <TextInput
          value={fields.name}
          readOnly={nameFixed}
          placeholder="e.g. notify-on-event"
          onChange={(event) => {
            fields.setName(event.target.value);
          }}
        />
      </Field>
      {replacesExisting ? (
        <p role="status" style={{ margin: 0, color: 'var(--tai-color-warn-text)' }}>
          Replaces the existing hook <strong>{trimmedName}</strong> — its current registration is
          overwritten.
        </p>
      ) : null}
      <Field label="Topic" error={submitted && missing.topic ? 'A topic is required.' : undefined}>
        <TextInput
          value={fields.topic}
          placeholder="e.g. events.created"
          onChange={(event) => {
            fields.setTopic(event.target.value);
          }}
        />
      </Field>
      <TargetFields
        value={fields.target}
        onChange={fields.setTarget}
        kinds={HOOK_TARGET_KINDS}
        nameError={refusalUnder(refusal, 'target_name') ?? targetRequired}
        offersRetry
        tool={{
          query: toolsQuery,
          unlistedLabel: TOOL_UNLISTED_LABEL,
          displayNames: toolDisplayNames,
          toolDescriptions,
          emptyNote: 'No tools are registered on this deployment.',
        }}
        agents={agentsQuery}
        agentLine={AGENT_LINE}
        sessions={sessionsQuery}
        sessionLine={SESSION_LINE}
      />
      <ExecutionKeyPicker
        query={keysQuery}
        binding={binding}
        value={fields.executionKey}
        onValueChange={fields.setExecutionKey}
        recordKind="hook"
        error={refusalUnder(refusal, 'runs_as')}
      />
      <HookFireField fields={fields} kind={kind} refusal={refusal} />
      <Field
        label="Max attempts"
        description="Optional. How many attempts in all a run of this hook gets when it fails before the hook acts. Blank uses the deployment's number."
        error={refusalUnder(refusal, 'run_max_attempts')}
      >
        <NumberInput
          value={fields.maxAttempts}
          min={1}
          onChange={(event) => {
            fields.setMaxAttempts(event.target.value);
          }}
        />
      </Field>
    </>
  );
}
