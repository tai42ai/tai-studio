/**
 * The add-schedule dialog's submit: it parses the kwargs JSON, builds the served
 * `ScheduleCreate` body from the form and posts it through `addSchedule`, closing the
 * dialog on success. Bad JSON and a field error block the request; the verdict of an
 * earlier submit is cleared when a new one starts.
 */
import { runsAsRefusalOf } from '@tai42/api-client';
import { invalidateBoundStateAttachments, useApi } from '@tai42/studio-sdk';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { schedulesKey } from './keys';
import {
  buildScheduleBody,
  hasFieldError,
  parseKwargs,
  type ScheduleBody,
  type ScheduleBodyInput,
  type ScheduleValidation,
} from './schedule-form';

/** What one submit reads from the form. */
export interface AddScheduleRequest {
  readonly kwargs: string;
  readonly validation: ScheduleValidation;
  readonly body: Omit<ScheduleBodyInput, 'tool' | 'intervalValue'> & {
    readonly tool: string | null;
  };
  /** Sets the subject field's error; the subject is the one field the body build refuses. */
  readonly setSubjectError: (message: string | null) => void;
}

export function useAddSchedule(onClose: () => void) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [submitted, setSubmitted] = useState(false);
  const [kwargsError, setKwargsError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: (body: ScheduleBody) => api.addSchedule(body),
    onSuccess: (_added, body) => {
      void queryClient.invalidateQueries({ queryKey: schedulesKey });
      void invalidateBoundStateAttachments(queryClient, body.state_binding ?? null);
      onClose();
    },
  });

  function submit({ kwargs, validation, body, setSubjectError }: AddScheduleRequest) {
    add.reset();
    setSubmitted(true);
    setKwargsError(null);
    setSubjectError(null);

    const kwargsResult = parseKwargs(kwargs);
    if (!kwargsResult.ok) {
      setKwargsError(kwargsResult.message);
      return;
    }
    const { tool } = body;
    if (hasFieldError(validation) || tool === null) return;

    const built = buildScheduleBody(
      { ...body, tool, intervalValue: validation.intervalValue },
      kwargsResult.value,
    );
    if (!built.ok) {
      // A cron expression of the wrong length is a field error caught above, so only the
      // subject reaches here.
      setSubjectError(built.message);
      return;
    }
    add.mutate(built.body);
  }

  return { add, keyRefusal: runsAsRefusalOf(add.error), submitted, kwargsError, submit };
}
