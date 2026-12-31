/**
 * The register form's local field state, in two modes: a blank create form (a Tool
 * target), or a form prefilled from an existing hook (the per-row Edit door). Each target
 * kind's typed values live in their own slots — a tool's arguments and four door-contract
 * jqs, an agent or a session target's input and start expression — so a switch of kind
 * keeps them for a switch back. `reset` clears the fields after a successful create and
 * bumps `formResetToken` so the seeded-once condition and jq controls remount blank.
 */
import type { HookParams, StateBinding, TemplatedText } from '@tai42/api-client';
import type { TargetChoice } from '@tai42/studio-sdk';
import { useState } from 'react';

/** Serialize a JSON object for its textarea; an empty or absent one prefills blank. */
function serializeJsonObject(value: object | null): string {
  return value === null || Object.keys(value).length === 0 ? '' : JSON.stringify(value, null, 2);
}

/** The target a create form opens on. */
const BLANK_TARGET: TargetChoice = { target_kind: 'tool' };

interface IdentitySeed {
  readonly name: string;
  readonly topic: string;
  readonly target: TargetChoice;
  readonly toolKwargs: string;
  readonly input: string;
  readonly maxAttempts: string;
  readonly condition: TemplatedText | null;
  readonly startExpr: TemplatedText | null;
  readonly cancelExpr: TemplatedText | null;
  readonly resumeExpr: TemplatedText | null;
  readonly extrasExpr: TemplatedText | null;
  readonly sessionStartExpr: TemplatedText | null;
  readonly executionKey: string;
  readonly stateBinding: StateBinding | null;
}

interface SubjectSeed {
  readonly subjectTarget: string;
  readonly subjectKind: string;
  readonly subjectKeyExpr: TemplatedText | null;
  readonly subjectOpen: boolean;
}

/** The blank-or-prefilled seed for the identity + kwargs + gate fields. */
function identitySeed(initial?: HookParams): IdentitySeed {
  if (initial === undefined) {
    return {
      name: '',
      topic: '',
      target: BLANK_TARGET,
      toolKwargs: '',
      input: '',
      maxAttempts: '',
      condition: null,
      startExpr: null,
      cancelExpr: null,
      resumeExpr: null,
      extrasExpr: null,
      sessionStartExpr: null,
      executionKey: '',
      stateBinding: null,
    };
  }
  const tool = initial.target_kind === 'tool';
  return {
    name: initial.name,
    topic: initial.topic,
    target: {
      target_kind: initial.target_kind,
      target_name: initial.target_name,
      retry: initial.retry,
    },
    toolKwargs: serializeJsonObject(initial.tool_kwargs),
    input: serializeJsonObject(initial.input),
    maxAttempts: initial.run_max_attempts === null ? '' : String(initial.run_max_attempts),
    condition: initial.condition,
    startExpr: tool ? initial.start_expr : null,
    cancelExpr: initial.cancel_expr,
    resumeExpr: initial.resume_expr,
    extrasExpr: initial.extras_expr,
    sessionStartExpr: tool ? null : initial.start_expr,
    executionKey: initial.runs_as ?? '',
    stateBinding: initial.state_binding,
  };
}

/** The blank-or-prefilled seed for the optional subject group. */
function subjectSeed(initial?: HookParams): SubjectSeed {
  const subject = initial?.subject ?? null;
  if (subject === null) {
    return { subjectTarget: '', subjectKind: '', subjectKeyExpr: null, subjectOpen: false };
  }
  return {
    subjectTarget: `${subject.target_kind}:${subject.target_name}`,
    subjectKind: subject.kind,
    subjectKeyExpr: subject.key_expr,
    subjectOpen: true,
  };
}

export interface HookFormFields {
  readonly name: string;
  readonly setName: (value: string) => void;
  readonly topic: string;
  readonly setTopic: (value: string) => void;
  readonly target: TargetChoice;
  readonly setTarget: (value: TargetChoice) => void;
  readonly toolKwargs: string;
  readonly setToolKwargs: (value: string) => void;
  readonly input: string;
  readonly setInput: (value: string) => void;
  /** The hook's own attempts, as typed; empty for the deployment's number. */
  readonly maxAttempts: string;
  readonly setMaxAttempts: (value: string) => void;
  readonly condition: TemplatedText | null;
  readonly setCondition: (value: TemplatedText | null) => void;
  readonly startExpr: TemplatedText | null;
  readonly setStartExpr: (value: TemplatedText | null) => void;
  readonly cancelExpr: TemplatedText | null;
  readonly setCancelExpr: (value: TemplatedText | null) => void;
  readonly resumeExpr: TemplatedText | null;
  readonly setResumeExpr: (value: TemplatedText | null) => void;
  readonly extrasExpr: TemplatedText | null;
  readonly setExtrasExpr: (value: TemplatedText | null) => void;
  readonly sessionStartExpr: TemplatedText | null;
  readonly setSessionStartExpr: (value: TemplatedText | null) => void;
  readonly executionKey: string;
  readonly setExecutionKey: (value: string) => void;
  readonly subjectTarget: string;
  readonly setSubjectTarget: (value: string) => void;
  readonly subjectKind: string;
  readonly setSubjectKind: (value: string) => void;
  readonly subjectKeyExpr: TemplatedText | null;
  readonly setSubjectKeyExpr: (value: TemplatedText | null) => void;
  readonly subjectOpen: boolean;
  readonly setSubjectOpen: (updater: (open: boolean) => boolean) => void;
  readonly stateBinding: StateBinding | null;
  readonly setStateBinding: (value: StateBinding | null) => void;
  readonly submitted: boolean;
  readonly setSubmitted: (value: boolean) => void;
  readonly kwargsError: string | null;
  readonly setKwargsError: (value: string | null) => void;
  readonly inputError: string | null;
  readonly setInputError: (value: string | null) => void;
  readonly subjectError: string | null;
  readonly setSubjectError: (value: string | null) => void;
  readonly formResetToken: number;
  readonly reset: () => void;
}

/** The jq fields of each target kind (a tool's four, a session's start), plus a reset to clear them all. */
function useHookDoorContract(seed: IdentitySeed) {
  const [startExpr, setStartExpr] = useState<TemplatedText | null>(seed.startExpr);
  const [cancelExpr, setCancelExpr] = useState<TemplatedText | null>(seed.cancelExpr);
  const [resumeExpr, setResumeExpr] = useState<TemplatedText | null>(seed.resumeExpr);
  const [extrasExpr, setExtrasExpr] = useState<TemplatedText | null>(seed.extrasExpr);
  const [sessionStartExpr, setSessionStartExpr] = useState<TemplatedText | null>(
    seed.sessionStartExpr,
  );
  const reset = (): void => {
    setStartExpr(null);
    setCancelExpr(null);
    setResumeExpr(null);
    setExtrasExpr(null);
    setSessionStartExpr(null);
  };
  return {
    startExpr,
    setStartExpr,
    cancelExpr,
    setCancelExpr,
    resumeExpr,
    setResumeExpr,
    extrasExpr,
    setExtrasExpr,
    sessionStartExpr,
    setSessionStartExpr,
    reset,
  };
}

/** What the latest submit found: that it was attempted, and each field's error. */
function useHookSubmitVerdict() {
  const [submitted, setSubmitted] = useState(false);
  const [kwargsError, setKwargsError] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [subjectError, setSubjectError] = useState<string | null>(null);
  const clear = (): void => {
    setSubmitted(false);
    setKwargsError(null);
    setInputError(null);
    setSubjectError(null);
  };
  return {
    submitted,
    setSubmitted,
    kwargsError,
    setKwargsError,
    inputError,
    setInputError,
    subjectError,
    setSubjectError,
    clear,
  };
}

export function useHookFormFields(initial?: HookParams): HookFormFields {
  const [identity] = useState(() => identitySeed(initial));
  const [subject] = useState(() => subjectSeed(initial));

  const [name, setName] = useState(identity.name);
  const [topic, setTopic] = useState(identity.topic);
  const [target, setTarget] = useState<TargetChoice>(identity.target);
  const [toolKwargs, setToolKwargs] = useState(identity.toolKwargs);
  const [input, setInput] = useState(identity.input);
  const [maxAttempts, setMaxAttempts] = useState(identity.maxAttempts);
  const [condition, setCondition] = useState<TemplatedText | null>(identity.condition);
  const { reset: resetDoor, ...door } = useHookDoorContract(identity);
  const [executionKey, setExecutionKey] = useState(identity.executionKey);
  const [subjectTarget, setSubjectTarget] = useState(subject.subjectTarget);
  const [subjectKind, setSubjectKind] = useState(subject.subjectKind);
  const [subjectKeyExpr, setSubjectKeyExpr] = useState<TemplatedText | null>(
    subject.subjectKeyExpr,
  );
  const [subjectOpen, setSubjectOpen] = useState(subject.subjectOpen);
  const [stateBinding, setStateBinding] = useState<StateBinding | null>(identity.stateBinding);
  const { clear: clearVerdict, ...verdict } = useHookSubmitVerdict();
  const [formResetToken, setFormResetToken] = useState(0);

  const reset = (): void => {
    setName('');
    setTopic('');
    setTarget(BLANK_TARGET);
    setToolKwargs('');
    setInput('');
    setMaxAttempts('');
    setCondition(null);
    resetDoor();
    setExecutionKey('');
    setSubjectTarget('');
    setSubjectKind('');
    setSubjectKeyExpr(null);
    setStateBinding(null);
    clearVerdict();
    setFormResetToken((token) => token + 1);
  };

  return {
    name,
    setName,
    topic,
    setTopic,
    target,
    setTarget,
    toolKwargs,
    setToolKwargs,
    input,
    setInput,
    maxAttempts,
    setMaxAttempts,
    condition,
    setCondition,
    ...door,
    executionKey,
    setExecutionKey,
    subjectTarget,
    setSubjectTarget,
    subjectKind,
    setSubjectKind,
    subjectKeyExpr,
    setSubjectKeyExpr,
    subjectOpen,
    setSubjectOpen,
    stateBinding,
    setStateBinding,
    ...verdict,
    formResetToken,
    reset,
  };
}
