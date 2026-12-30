/**
 * A state's declaration as content, for a caller who may not save it: the base schema whole,
 * what the platform composes onto it, the subject kinds and the retention, with no control
 * that edits.
 */
import type { StateDetail } from '@tai42/api-client';
import { Field, JsonTree } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { AttachedSubtrees, ResolvedSchema } from './ComposedSchema';
import { schemaTemplate } from './SchemaField';
import { subjectKindsDescription } from './subjectKinds';
import { TemplatedSchema } from './TemplatedSchema';

/** The base schema: its template, the inline document opened whole, or "—" when unset. */
function BaseSchema({ schema }: { readonly schema: StateDetail['schema'] }): ReactNode {
  const template = schemaTemplate(schema);
  if (template !== null) return <TemplatedSchema template={template} />;
  if (schema === undefined || Object.keys(schema).length === 0) return <>—</>;
  return <JsonTree data={schema} label="Base schema" defaultExpanded />;
}

function retentionText(days: number | null): string {
  if (days === null) {
    return "The deployment's default retention; with no default, records are kept forever.";
  }
  return days === 1 ? '1 day' : `${String(days)} days`;
}

export function DeclarationReadout({ state }: { readonly state: StateDetail }): ReactNode {
  return (
    <>
      <Field
        label="Base schema"
        description="The document shape for a subject before any template is attached."
        group
      >
        <BaseSchema schema={state.schema} />
      </Field>
      {schemaTemplate(state.schema) !== null && state.effective_schema !== null ? (
        <ResolvedSchema schema={state.effective_schema} />
      ) : null}
      <AttachedSubtrees attachments={state.attachments} />
      <Field label="Subject kinds" description={subjectKindsDescription(state.subject_kinds)} group>
        {state.subject_kinds.join(', ')}
      </Field>
      <Field label="Default subject kind" group>
        {state.default_subject_kind}
      </Field>
      <Field label="Retention" group>
        {retentionText(state.retention_days)}
      </Field>
    </>
  );
}
