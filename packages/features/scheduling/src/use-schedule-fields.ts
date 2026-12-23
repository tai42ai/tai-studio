/** What is typed in the add-schedule dialog's own fields — the name, the target, what each
 *  fire carries and the cadence — and which of them are missing or malformed. */
import type { TargetChoice } from '@tai42/studio-sdk';
import { useState } from 'react';

import { type ScheduleMode, validateScheduleForm } from './schedule-form';

export function useScheduleFields() {
  const [name, setName] = useState('');
  const [target, setTarget] = useState<TargetChoice>({ target_kind: 'tool' });
  const [kwargs, setKwargs] = useState('{}');
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<ScheduleMode>('crontab');
  const [interval, setInterval] = useState('');
  const [cron, setCron] = useState('');
  return {
    name,
    setName,
    target,
    setTarget,
    kwargs,
    setKwargs,
    input,
    setInput,
    mode,
    setMode,
    interval,
    setInterval,
    cron,
    setCron,
    validation: validateScheduleForm({ name, target, mode, interval, cron }),
  };
}
