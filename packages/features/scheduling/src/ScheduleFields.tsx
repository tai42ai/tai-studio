/**
 * The top fields of the add-schedule dialog: the schedule name, the target (its kind and the
 * pickers that draw each list's states — the schedulable tools, the agents, the caller's
 * sessions), and what each fire carries for the target's kind: a tool's arguments, or the
 * input an agent or a session receives.
 */
import {
  errorMessage,
  ErrorState,
  Field,
  TARGET_NAME_REQUIRED,
  type TargetChoice,
  TargetFields,
  type TargetKind,
  type TargetToolPicker,
  Textarea,
  TextInput,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { ScheduleTargetReads } from './use-schedule-targets';
import type { useScheduleTools } from './use-schedule-tools';

const SCHEDULE_TARGET_KINDS: readonly TargetKind[] = ['tool', 'agent', 'session'];

const AGENT_LINE =
  'Every run of this schedule reaches one session. It opens on the first run, and again when it has ended or you choose another agent.';

const SESSION_LINE = 'Every run of this schedule reaches this session.';

const INPUT_LINE =
  '{text, attachments}: what the session receives on every run. With a start expression, what it builds from this is sent.';

const JSON_FIELD_STYLE = { fontFamily: 'var(--tai-font-mono)', minHeight: '6rem' } as const;

export interface ScheduleFieldsProps {
  readonly name: string;
  readonly setName: (value: string) => void;
  readonly target: TargetChoice;
  readonly setTarget: (value: TargetChoice) => void;
  readonly kwargs: string;
  readonly setKwargs: (value: string) => void;
  readonly input: string;
  readonly setInput: (value: string) => void;
  readonly submitted: boolean;
  readonly nameMissing: boolean;
  readonly targetMissing: boolean;
  /** Each field's error: the form's own, or the server's refusal of its member. */
  readonly errors: {
    readonly targetName: string | undefined;
    readonly kwargs: string | undefined;
    readonly input: string | undefined;
  };
  readonly tools: ReturnType<typeof useScheduleTools>;
  readonly targetReads: ScheduleTargetReads;
}

/** The tool picker of a schedule: the tools the server serves as schedulable. */
function scheduleToolPicker(tools: ScheduleFieldsProps['tools']): TargetToolPicker {
  // The read serves no schedulable tool at all, versus every one it serves is hidden.
  const nothingSchedulable = tools.toolsQuery.data?.length === 0;
  return {
    query: tools.toolsQuery,
    ...(nothingSchedulable
      ? {
          description:
            'A tool can be scheduled once it carries the schedule_task extension: set it under Edit extension sets on the Tools page.',
        }
      : {}),
    emptyNote: nothingSchedulable
      ? 'No tool can be scheduled.'
      : 'No tool to schedule. Hidden tools are not offered.',
    excludeNames: tools.excludeToolNames,
    displayNames: tools.displayNames,
    toolDescriptions: tools.toolDescriptions,
    badgesByTool: tools.badgesByTool,
  };
}

export function ScheduleFields({
  name,
  setName,
  target,
  setTarget,
  kwargs,
  setKwargs,
  input,
  setInput,
  submitted,
  nameMissing,
  targetMissing,
  errors,
  tools,
  targetReads,
}: ScheduleFieldsProps): ReactNode {
  const kind = target.target_kind;
  const required =
    submitted && targetMissing && kind !== undefined ? TARGET_NAME_REQUIRED[kind] : undefined;
  return (
    <>
      <Field label="Name" error={submitted && nameMissing ? 'A name is required.' : undefined}>
        <TextInput
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          placeholder="nightly-report"
        />
      </Field>

      <TargetFields
        value={target}
        onChange={setTarget}
        kinds={SCHEDULE_TARGET_KINDS}
        nameError={errors.targetName ?? required}
        offersRetry
        tool={scheduleToolPicker(tools)}
        agents={targetReads.agents}
        agentLine={AGENT_LINE}
        sessions={targetReads.sessions}
        sessionLine={SESSION_LINE}
      />
      {kind === 'tool' && tools.metaRead.isLoadingError ? (
        <ErrorState
          message={`Overlay tags are unavailable: ${errorMessage(tools.metaRead.error)}`}
          onRetry={() => void tools.metaRead.refetch()}
        />
      ) : null}

      {kind === 'tool' ? (
        <Field
          label="Tool arguments"
          description="A JSON object passed to the tool. Leave as {} for none."
          error={errors.kwargs}
        >
          <Textarea
            value={kwargs}
            onChange={(event) => {
              setKwargs(event.target.value);
            }}
            style={JSON_FIELD_STYLE}
          />
        </Field>
      ) : (
        <Field label="Input" description={INPUT_LINE} error={errors.input}>
          <Textarea
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
            }}
            style={JSON_FIELD_STYLE}
          />
        </Field>
      )}
    </>
  );
}
