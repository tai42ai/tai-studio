/**
 * The migration program of a schema change: the jq program that rewrites every stored record
 * to fit the new schema. A collapsed section whose label says when no program is set; a migration refusal opens it, moves focus to it and shows above it, except
 * a program that does not compile, whose message is the field's own error.
 */
import { BindingJqField, ErrorState, type ExpressionInputShape } from '@tai42/studio-sdk';
import { type ReactNode, useEffect, useRef } from 'react';

import { subjectLabel } from './record-subject';
import type { MigrationProgram } from './useMigrationProgram';

/** What the program's `.` is: a record's whole document, or a template's subtree in it. */
export type MigrationInput = 'document' | 'template-subtree';

const SUBJECT_VARIABLE = {
  name: 'subject',
  blurb: "The record's subject.",
  keys: [
    { name: 'target_kind', gloss: "The target's kind." },
    { name: 'target_name', gloss: "The target's name." },
    { name: 'kind', gloss: "The subject's kind." },
    { name: 'key', gloss: "The subject's key." },
  ],
  sample: { target_kind: 'agent', target_name: 'assistant', kind: 'thread', key: 't-1' },
};

/** What the program reads and returns, for the jq editor the host injects. */
const PROGRAM_SHAPE: Record<MigrationInput, ExpressionInputShape> = {
  document: {
    id: 'state-migration',
    label: 'stored document',
    blurb: "One record's stored document.",
    keys: [],
    returns: 'the document in the new shape',
    variables: [SUBJECT_VARIABLE],
  },
  'template-subtree': {
    id: 'state-template-migration',
    label: 'template subtree',
    blurb: "The template's subtree in one stored record.",
    keys: [],
    returns: 'the subtree in the new shape',
    variables: [
      SUBJECT_VARIABLE,
      { name: 'parameters', blurb: "The attachment's parameters.", keys: [] },
      { name: 'declarations', blurb: "The attachment's declarations.", keys: [] },
    ],
  },
};

const PROGRAM_HELP: Record<MigrationInput, ReactNode> = {
  document: (
    <>
      A jq program that rewrites every stored record to fit the new schema. It reads the document as{' '}
      <code className="tai-mono">.</code> and the record&apos;s subject as{' '}
      <code className="tai-mono">$subject</code>. Nothing changes unless every record fits.
    </>
  ),
  'template-subtree': (
    <>
      A jq program that rewrites the template&apos;s subtree in every stored record of each attached
      state. It reads the subtree as <code className="tai-mono">.</code>, the record&apos;s subject
      as <code className="tai-mono">$subject</code>, the attachment&apos;s parameters as{' '}
      <code className="tai-mono">$parameters</code> and its declarations as{' '}
      <code className="tai-mono">$declarations</code>. Nothing changes unless every record fits the
      new schema.
    </>
  ),
};

/**
 * The refusal shown above the section; `null` for a program that does not compile. A template
 * change reaches states the person did not pick, so there the failed record's state is named;
 * the server's narrowing message names its state itself.
 */
function refusalText(refused: MigrationProgram['refused'], input: MigrationInput): string | null {
  if (refused === null || refused.refusal.kind === 'program') return null;
  if (refused.refusal.kind === 'narrows') return refused.message;
  const { state, subject, reason } = refused.refusal;
  const where = input === 'template-subtree' ? `state ${state}, subject` : 'subject';
  return `Migration failed on ${where} ${subjectLabel(subject)}: ${reason}. Nothing was changed.`;
}

export function MigrationProgramSection({
  migration,
  input,
}: {
  readonly migration: MigrationProgram;
  readonly input: MigrationInput;
}): ReactNode {
  const { program, setProgram, open, setOpen, refused } = migration;
  const summaryRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (refused !== null) summaryRef.current?.focus();
  }, [refused]);

  const refusal = refusalText(refused, input);
  return (
    <>
      {refusal !== null ? <ErrorState message={refusal} /> : null}
      <details open={open} data-testid="migration-program">
        <summary
          ref={summaryRef}
          style={{ cursor: 'pointer' }}
          onClick={(event) => {
            // `open` is the caller's state: the browser's own toggle would diverge from it.
            event.preventDefault();
            setOpen(!open);
          }}
        >
          {program.trim() === '' ? 'Migration program · none' : 'Migration program'}
        </summary>
        <div style={{ marginTop: 'var(--tai-space-2)' }}>
          <BindingJqField
            label="Migration program"
            hideLabel
            value={program}
            onChange={setProgram}
            shape={PROGRAM_SHAPE[input]}
            description={PROGRAM_HELP[input]}
            error={refused?.refusal.kind === 'program' ? refused.message : undefined}
          />
        </div>
      </details>
    </>
  );
}
