/**
 * The open records a declarations edit would leave uncovered, as the server's refusal names
 * them, and the input the template's close program takes to close them.
 */
import {
  ErrorState,
  type JsonSchema,
  SchemaForm,
  type SchemaFormErrors,
  ScrollRegion,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  XCircleIcon,
} from '@tai42/studio-sdk';
import { type ReactNode, useEffect, useId, useRef } from 'react';

import type { CloseInput } from './closeInput';
import type { OrphanRecord } from './reconcileOrphans';

export interface OrphanCloseFieldsProps {
  readonly orphans: readonly OrphanRecord[];
  /** The schema of the template's close input; `null` when its close program takes none. */
  readonly inputSchema: JsonSchema | null;
  readonly input: CloseInput;
  readonly inputErrors: SchemaFormErrors;
  readonly onInputChange: (value: unknown) => void;
}

function CloseInputFields({
  schema,
  input,
  errors,
  onChange,
}: {
  readonly schema: JsonSchema;
  readonly input: CloseInput;
  readonly errors: SchemaFormErrors;
  readonly onChange: (value: unknown) => void;
}): ReactNode {
  if (input.unfillable !== null) {
    return <ErrorState message={input.unfillable} />;
  }
  // The form draws the error of the input as a whole for some schemas only, so it is drawn here.
  const { '': wholeError, ...fieldErrors } = errors;
  return (
    <>
      <SchemaForm schema={schema} value={input.value} onChange={onChange} errors={fieldErrors} />
      {wholeError !== undefined ? (
        <p role="alert" className="tai-field-error" style={{ margin: 0 }}>
          <XCircleIcon />
          {wholeError}
        </p>
      ) : null}
    </>
  );
}

export function OrphanCloseFields({
  orphans,
  inputSchema,
  input,
  inputErrors,
  onInputChange,
}: OrphanCloseFieldsProps): ReactNode {
  const headingId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  // Each refusal brings a new list; focus on the section is what announces it.
  useEffect(() => {
    sectionRef.current?.focus();
  }, [orphans]);

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby={headingId}
      style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}
    >
      <h4 id={headingId} style={{ margin: 0, fontSize: 'var(--tai-text-sm)' }}>
        Open records the new declarations no longer cover
      </h4>
      <ScrollRegion
        label="Open records"
        axis="vertical"
        style={{ maxHeight: '16rem', overflowY: 'auto' }}
      >
        <Table>
          <THead>
            <TR>
              <TH>Subject</TH>
              <TH>Kind</TH>
              <TH>Item</TH>
            </TR>
          </THead>
          <TBody>
            {orphans.map((orphan, index) => (
              // Records may share subject, kind and id; the list is only ever replaced whole.
              <TR key={index}>
                <TD style={{ fontFamily: 'var(--tai-font-mono)' }}>{orphan.subject}</TD>
                <TD>{orphan.kind}</TD>
                <TD title={orphan.id ?? undefined}>{orphan.label ?? orphan.id ?? '—'}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </ScrollRegion>
      <p style={{ margin: 0 }}>
        Saving closes these records with the template&apos;s close program.
        {inputSchema !== null ? ' It takes:' : null}
      </p>
      {inputSchema !== null ? (
        <CloseInputFields
          schema={inputSchema}
          input={input}
          errors={inputErrors}
          onChange={onInputChange}
        />
      ) : null}
    </section>
  );
}
