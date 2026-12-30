/** Labelled facts as a list: the label at the start, its value beside it. */
import type { ReactNode } from 'react';

export function FactRow({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 'var(--tai-space-3)' }}>
      <dt className="tai-muted" style={{ minWidth: '10rem' }}>
        {label}
      </dt>
      <dd style={{ margin: 0, minWidth: 0, flex: '1 1 12rem', overflowWrap: 'anywhere' }}>
        {children}
      </dd>
    </div>
  );
}

export function FactList({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <dl className="tai-stack tai-stack-2" style={{ margin: 0 }}>
      {children}
    </dl>
  );
}
