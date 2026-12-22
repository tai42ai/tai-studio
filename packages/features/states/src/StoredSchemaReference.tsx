/** A schema served as a stored template reference: the template's id and its render parameters. */
import type { TemplatedText } from '@tai42/api-client';
import type { ReactNode } from 'react';

export function StoredSchemaReference({
  reference,
}: {
  readonly reference: TemplatedText;
}): ReactNode {
  const kwargEntries = Object.entries(reference.kwargs ?? {});
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-1)' }}>
        <span style={{ fontSize: 'var(--tai-text-sm)', color: 'var(--tai-color-text-muted)' }}>
          Stored template
        </span>
        <code style={{ fontFamily: 'var(--tai-font-mono)', wordBreak: 'break-all' }}>
          {reference.id}
        </code>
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
