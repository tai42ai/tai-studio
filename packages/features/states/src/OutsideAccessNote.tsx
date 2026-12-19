/** The muted line standing where a control is not drawn because the caller may not use it. */
import type { ReactNode } from 'react';

export function OutsideAccessNote({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <p
      role="status"
      style={{ margin: 0, color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}
    >
      {children}
    </p>
  );
}
