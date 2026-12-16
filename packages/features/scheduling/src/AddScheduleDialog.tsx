/**
 * The ADD-SCHEDULE dialog. The operator names the schedule, picks its target through the
 * SDK's `TargetFields` (a tool the server serves as `schedulable`, an agent, or one of the
 * caller's sessions; Tool when the dialog opens), supplies what each fire carries — a tool's
 * arguments as JSON, or the input an agent or a session receives — and chooses a schedule
 * spec — either an INTERVAL (seconds) or a CRONTAB expression. What was typed under one kind
 * is kept for a switch back and not sent.
 *
 * The JSON is validated CLIENT-SIDE before submit: bad JSON (or a non-object payload) blocks
 * the request with a visible message rather than being sent. On a valid submit the dialog
 * posts the served `ScheduleCreate` body through `addSchedule`: the target by its kind and
 * name, what each fire carries, the typed cadence (`{kind: 'interval', every}` or the five
 * crontab fields) and the schedule name; the server resolves a tool's schedule vehicle. A
 * refusal shows under the control of the member it names while that control is on screen,
 * else under the form.
 *
 * The crontab spec is entered as a single cron expression field rather than a visual
 * cron builder; it is split into its five fields (a sixth leading seconds field is
 * dropped), and an expression of any other length is a field error.
 */
import { refusedFieldFromError, type StateBinding } from '@tai42/api-client';
import {
  boundExecutionKey,
  Button,
  Dialog,
  ErrorState,
  placeRefusal,
  refusalUnder,
  StateBindingSection,
  SubjectSection,
  type TargetChoice,
  type TargetKind,
  useExecutionKeyBinding,
} from '@tai42/studio-sdk';
import { type ReactNode, useState } from 'react';

import { type ScheduleMode, validateScheduleForm } from './schedule-form';
import { ScheduleContractSection } from './ScheduleContractSection';
import { ScheduleFields } from './ScheduleFields';
import { ScheduleSpecFields } from './ScheduleSpecFields';
import { useAddSchedule } from './use-add-schedule';
import { useScheduleBinding } from './use-schedule-binding';
import { useScheduleContract } from './use-schedule-contract';
import { useScheduleExecutionKeys } from './use-schedule-execution-key';
import { useScheduleSubject } from './use-schedule-subject';
import { useScheduleTargets } from './use-schedule-targets';
import { useScheduleTools } from './use-schedule-tools';

/** The request-body members whose control each target kind draws. */
const MEMBERS_ON_SCREEN: Readonly<Record<TargetKind, readonly string[]>> = {
  tool: [
    'runs_as',
    'target_name',
    'tool_kwargs',
    'start_expr',
    'cancel_expr',
    'resume_expr',
    'extras_expr',
  ],
  agent: ['runs_as', 'target_name', 'input', 'start_expr'],
  session: ['runs_as', 'target_name', 'input', 'start_expr'],
};

export function AddScheduleDialog({ onClose }: { onClose: () => void }): ReactNode {
  const [name, setName] = useState('');
  const [target, setTarget] = useState<TargetChoice>({ target_kind: 'tool' });
  const [kwargs, setKwargs] = useState('{}');
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<ScheduleMode>('crontab');
  const [interval, setInterval] = useState('');
  const [cron, setCron] = useState('');
  // The optional door-layer state binding applied around every fire of this schedule.
  const [stateBinding, setStateBinding] = useState<StateBinding | null>(null);
  // The execution key + the four door-contract jqs a parkable-driving schedule carries.
  const contract = useScheduleContract();

  const kind = target.target_kind;
  const tools = useScheduleTools();
  const targetReads = useScheduleTargets(kind);
  // The state binding binds a started tool's arguments, so it reads a tool target alone.
  const boundTool = kind === 'tool' ? (target.target_name ?? null) : null;
  const {
    bindingProps,
    templatedTextTemplates,
    reads: bindingReads,
  } = useScheduleBinding(boundTool, stateBinding);
  const binding = useExecutionKeyBinding();
  const keysQuery = useScheduleExecutionKeys(binding.mode === 'checked');
  const subject = useScheduleSubject();
  const { add, submitted, kwargsError, inputError, submit } = useAddSchedule(onClose);
  const refusal = placeRefusal(
    add.error,
    refusedFieldFromError(add.error),
    kind === undefined ? [] : MEMBERS_ON_SCREEN[kind],
  );

  const validation = validateScheduleForm({ name, target, mode, interval, cron });

  const handleSubmit = (): void => {
    submit({
      validation,
      target,
      kwargs,
      contract: contract.contract,
      input,
      sessionStartExpr: contract.sessionStartExpr,
      body: {
        name,
        mode,
        cron,
        subjectTarget: subject.target,
        subjectKind: subject.kind,
        subjectKey: subject.key,
        stateBinding,
        executionKey: boundExecutionKey(contract.executionKey, binding),
      },
      setSubjectError: subject.setError,
    });
  };

  return (
    <Dialog
      title="Add schedule"
      description="Create a new scheduled task."
      refreshNoun="this form"
      refreshReads={[...tools.reads, ...bindingReads, subject.targets]}
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
        <ScheduleFields
          name={name}
          setName={setName}
          target={target}
          setTarget={setTarget}
          kwargs={kwargs}
          setKwargs={setKwargs}
          input={input}
          setInput={setInput}
          submitted={submitted}
          nameMissing={validation.nameMissing}
          targetMissing={validation.targetMissing}
          errors={{
            targetName: refusalUnder(refusal, 'target_name'),
            kwargs: kwargsError ?? refusalUnder(refusal, 'tool_kwargs'),
            input: inputError ?? refusalUnder(refusal, 'input'),
          }}
          tools={tools}
          targetReads={targetReads}
        />

        <ScheduleSpecFields
          mode={mode}
          setMode={setMode}
          interval={interval}
          setInterval={setInterval}
          cron={cron}
          setCron={setCron}
          submitted={submitted}
          intervalInvalid={validation.intervalInvalid}
          cronMissing={validation.cronMissing}
          cronInvalid={validation.cronInvalid}
        />

        <SubjectSection
          open={subject.open}
          onToggle={() => {
            subject.setOpen((open) => !open);
          }}
          target={subject.target}
          onTargetChange={subject.setTarget}
          kind={subject.kind}
          onKindChange={subject.setKind}
          subjectKey={subject.key}
          onKeyChange={subject.setKey}
          error={subject.error}
          targets={subject.targets}
          caption="Key this schedule’s state writes to a subject; leave blank for none."
          targetPlaceholder="Choose a conversation target"
          subjectKeyDescription="A literal key; a schedule fires with no payload to derive one."
        />

        <ScheduleContractSection
          contract={contract}
          kind={kind}
          keysQuery={keysQuery}
          binding={binding}
          refusal={refusal}
          templatedTextTemplates={templatedTextTemplates}
        />

        <StateBindingSection
          inputInjections
          outcomeOnlyOnTurn
          value={stateBinding}
          onChange={setStateBinding}
          {...bindingProps}
        />

        {refusal !== null && refusal.member === null ? (
          <ErrorState message={refusal.message} />
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--tai-space-2)' }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={handleSubmit}
            pending={add.isPending}
            pendingLabel="Creating schedule"
          >
            Create schedule
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
