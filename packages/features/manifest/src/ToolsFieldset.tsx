import type { ReactNode } from 'react';

/** A group of controls that picks tools: its legend, what the pick does, then the controls. */
export function ToolsFieldset({
  legend,
  description,
  'data-testid': testId,
  children,
}: {
  readonly legend: string;
  readonly description: string;
  readonly 'data-testid'?: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <fieldset
      data-testid={testId}
      style={{
        border: 'none',
        margin: 0,
        padding: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--tai-space-2)',
      }}
    >
      <legend style={{ padding: 0, fontSize: 'var(--tai-text-sm)', fontWeight: 600 }}>
        {legend}
      </legend>
      <p
        style={{
          margin: 0,
          fontSize: 'var(--tai-text-sm)',
          color: 'var(--tai-color-text-muted)',
        }}
      >
        {description}
      </p>
      {children}
    </fieldset>
  );
}
