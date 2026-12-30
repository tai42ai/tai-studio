/**
 * The frame the custom connector dialog's steps share: one form, its actions row standing from step
 * to step, the refusal that has no control of its own, and where the focus goes — to the step as it
 * opens, and to the first control that says something is wrong after a press.
 */
import {
  Button,
  CodeBlock,
  FormReadyScope,
  useFormReadiness,
  WriteFailure,
} from '@tai42/studio-sdk';
import { type ReactNode, useEffect, useRef } from 'react';

import type { Refusal } from './custom-connector-refusal';
import { ConnectorRefusalNotice, readConnectorRefusal } from './notice';

/** What the dialog's one write is called where its failure is reported. */
export type SaveScope = 'create connector' | 'edit connector';

export interface FormAction {
  readonly label: string;
  /** The label while the write it starts runs, shown with an ellipsis. */
  readonly pendingLabel?: string;
  readonly pending?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}

/** A refusal said over the actions row. */
export function RefusalLines({
  refusal,
  scope,
}: {
  readonly refusal: Refusal;
  readonly scope: SaveScope;
}): ReactNode {
  if (refusal.at === 'start') {
    return (
      <div role="alert" className="tai-stack tai-stack-2">
        <p className="tai-field-error" style={{ margin: 0 }}>
          {refusal.text}
        </p>
        <CodeBlock code={refusal.cause} />
      </div>
    );
  }
  const off = readConnectorRefusal(refusal.error);
  return off === null ? (
    <WriteFailure error={refusal.error} scope={scope} />
  ) : (
    <ConnectorRefusalNotice refusal={off} />
  );
}

/** Focuses the step as it opens, and what is wrong after each press that found something. */
function useStepFocus(step: string, faults: number) {
  const body = useRef<HTMLDivElement>(null);
  const opened = useRef(step);
  useEffect(() => {
    if (opened.current === step) return;
    opened.current = step;
    body.current?.focus();
  }, [step]);
  useEffect(() => {
    if (faults === 0) return;
    // A confirm that closes with the refusal gives the focus back on a turn of its own first.
    const turn = window.setTimeout(() => {
      body.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }, 0);
    return () => {
      window.clearTimeout(turn);
    };
  }, [faults]);
  return body;
}

export function StepForm({
  step,
  faults,
  refusal,
  action,
  line = null,
  onCancel,
  children,
}: {
  /** The step's name, as its stepper reads it. */
  readonly step: string;
  /** How many presses found something wrong. */
  readonly faults: number;
  /** What is said over the actions row; `null` for nothing. */
  readonly refusal: ReactNode;
  readonly action: FormAction;
  /** What the running write does, under the actions row. */
  readonly line?: string | null;
  readonly onCancel: () => void;
  readonly children: ReactNode;
}): ReactNode {
  const body = useStepFocus(step, faults);
  const { label, pendingLabel, pending = false, disabled = false, onPress } = action;
  const readiness = useFormReadiness();
  return (
    <form
      className="tai-stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        // A form in a dialog opened from this one submits through React's tree too.
        if (event.target !== event.currentTarget) return;
        if (!pending && !disabled && readiness.ready) onPress();
      }}
    >
      <div ref={body} role="group" aria-label={step} tabIndex={-1} style={{ outline: 'none' }}>
        <FormReadyScope value={readiness.hold}>{children}</FormReadyScope>
      </div>
      {refusal}
      <div className="tai-dialog-actions">
        <Button type="button" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          disabled={disabled}
          aria-disabled={!readiness.ready}
          pending={pending}
          pendingLabel={pendingLabel}
        >
          {label}
        </Button>
      </div>
      {line !== null ? (
        <p role="status" className="tai-muted" style={{ margin: 0 }}>
          {line}
        </p>
      ) : null}
    </form>
  );
}
