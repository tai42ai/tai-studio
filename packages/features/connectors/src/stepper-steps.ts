/** The steps a dialog's `Stepper` shows. */
import type { StepperStep } from '@tai42/studio-sdk';

/** `order` by its labels: the steps before `current` done, those after it upcoming. */
export function stepperSteps<Id extends string>(
  order: readonly Id[],
  labels: Readonly<Record<Id, string>>,
  current: Id,
): StepperStep[] {
  const index = order.indexOf(current);
  return order.map((id, position) => ({
    id,
    label: labels[id],
    status: position < index ? 'done' : position === index ? 'current' : 'upcoming',
  }));
}
