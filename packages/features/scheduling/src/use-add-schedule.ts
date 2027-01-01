/**
 * The add-schedule dialog's submit: it reads what each fire carries for the target's kind
 * (a tool's arguments JSON, or the input an agent or a session receives), builds the served
 * `ScheduleCreate` body from the form and posts it through `addSchedule`, closing the dialog
 * on success. Bad JSON and a field error block the request; the verdict of an earlier submit is
 * cleared when a new one starts.
 */
import type { TemplatedText } from '@tai42/api-client';
import {
  invalidateBoundStateAttachments,
  parseSessionInput,
  type TargetChoice,
  type TargetKind,
  useApi,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { schedulesKey } from './keys';
import {
  buildScheduleBody,
  hasFieldError,
  parseKwargs,
  type ScheduleBody,
  type ScheduleBodyInput,
  type ScheduleDoorContract,
  type ScheduleFire,
  type ScheduleValidation,
} from './schedule-form';

/** What one submit reads from the form. */
export interface AddScheduleRequest {
  readonly validation: ScheduleValidation;
  readonly target: TargetChoice;
  /** A tool target's arguments, as typed. */
  readonly kwargs: string;
  readonly contract: ScheduleDoorContract;
  /** An agent or a session target's input, as typed. */
  readonly input: string;
  readonly sessionStartExpr: TemplatedText | null;
  readonly body: Omit<ScheduleBodyInput, 'targetName' | 'fire' | 'intervalValue'>;
  /** Sets the subject field's error; the subject is the one field the body build refuses. */
  readonly setSubjectError: (message: string | null) => void;
}

type FireRead = { readonly ok: true; readonly fire: ScheduleFire } | { readonly ok: false };

export function useAddSchedule({
  onClose,
  onFailed,
}: {
  readonly onClose: () => void;
  /** Told every refusal of the write. */
  readonly onFailed: WriteLineEnds['failed'];
}) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [submitted, setSubmitted] = useState(false);
  const [kwargsError, setKwargsError] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: (write: { readonly name: string; readonly body: ScheduleBody }) =>
      api.addSchedule(write.body),
    onSuccess: (_added, { body }) => {
      void queryClient.invalidateQueries({ queryKey: schedulesKey });
      void invalidateBoundStateAttachments(queryClient, body.state_binding ?? null);
      onClose();
    },
    onError: (error, { name }) => {
      onFailed({ error, scope: 'add schedule', about: `add schedule ${name}` });
    },
  });

  /** What each fire carries for `kind`, or the field error its text shows. */
  function readFire(kind: TargetKind, request: AddScheduleRequest): FireRead {
    if (kind === 'tool') {
      const kwargs = parseKwargs(request.kwargs);
      if (!kwargs.ok) {
        setKwargsError(kwargs.message);
        return { ok: false };
      }
      const { retry } = request.target;
      return { ok: true, fire: { kind, kwargs: kwargs.value, retry, contract: request.contract } };
    }
    const input = parseSessionInput(request.input, { required: true });
    if (!input.ok) {
      setInputError(input.message);
      return { ok: false };
    }
    return { ok: true, fire: { kind, input: input.input, startExpr: request.sessionStartExpr } };
  }

  function submit(request: AddScheduleRequest) {
    add.reset();
    setSubmitted(true);
    setKwargsError(null);
    setInputError(null);
    request.setSubjectError(null);

    const kind = request.target.target_kind;
    if (kind === undefined) return;
    const read = readFire(kind, request);
    if (!read.ok || hasFieldError(request.validation)) return;

    const built = buildScheduleBody({
      ...request.body,
      targetName: request.target.target_name ?? '',
      fire: read.fire,
      intervalValue: request.validation.intervalValue,
    });
    if (!built.ok) {
      // A cron expression of the wrong length is a field error caught above, so only the
      // subject reaches here.
      request.setSubjectError(built.message);
      return;
    }
    add.mutate({ name: request.body.name.trim(), body: built.body });
  }

  return { add, submitted, kwargsError, inputError, submit };
}
