/**
 * What the platform composes onto a state's base schema, read-only for every caller: the
 * schema a stored template reference resolves to, and the subtrees the attached templates
 * contribute.
 */
import { Badge, Field, JsonTree } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export function ResolvedSchema({
  schema,
}: {
  readonly schema: Record<string, unknown>;
}): ReactNode {
  return (
    <Field label="Resolved schema" description="Resolved from the stored template." group>
      <JsonTree data={schema} label="Resolved schema" />
    </Field>
  );
}

/** One attached template and the path its subtree sits at. */
export interface AttachedSubtree {
  readonly template: string;
  readonly path: readonly string[];
}

export function AttachedSubtrees({
  attachments,
}: {
  readonly attachments: readonly AttachedSubtree[];
}): ReactNode {
  if (attachments.length === 0) return null;
  return (
    <Field
      label="Attached subtrees"
      description="Edited on the Templates tab; read-only here."
      group
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}>
        {attachments.map((attachment) => (
          <div
            key={`${attachment.template}:${attachment.path.join('/')}`}
            style={{ display: 'flex', alignItems: 'center', gap: 'var(--tai-space-2)' }}
          >
            <Badge variant="primary">{attachment.template}</Badge>
            <span style={{ fontFamily: 'var(--tai-font-mono)' }}>
              {attachment.path.length > 0 ? attachment.path.join(' / ') : '(root)'}
            </span>
          </div>
        ))}
      </div>
    </Field>
  );
}
