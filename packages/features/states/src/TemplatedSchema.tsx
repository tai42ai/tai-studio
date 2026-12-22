/**
 * A schema served as a template, read-only: the stored template's id or the text itself, and
 * its render parameters.
 */
import type { TemplatedText } from '@tai42/api-client';
import { CodeBlock } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export function TemplatedSchema({ template }: { readonly template: TemplatedText }): ReactNode {
  const kwargEntries = Object.entries(template.kwargs ?? {});
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}>
        <span style={{ fontSize: 'var(--tai-text-sm)', color: 'var(--tai-color-text-muted)' }}>
          {template.id !== undefined ? 'Stored template' : 'Template text'}
        </span>
        {template.id !== undefined ? (
          <code style={{ fontFamily: 'var(--tai-font-mono)', wordBreak: 'break-all' }}>
            {template.id}
          </code>
        ) : (
          <CodeBlock code={template.content ?? ''} />
        )}
      </div>
      {kwargEntries.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}>
          <span style={{ fontSize: 'var(--tai-text-sm)', color: 'var(--tai-color-text-muted)' }}>
            Render parameters
          </span>
          {kwargEntries.map(([key, raw]) => (
            <div key={key} style={{ fontFamily: 'var(--tai-font-mono)', wordBreak: 'break-all' }}>
              <code>{key}</code>
              <span style={{ color: 'var(--tai-color-text-muted)' }}>: </span>
              <code>{typeof raw === 'string' ? raw : JSON.stringify(raw)}</code>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
