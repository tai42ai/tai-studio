/**
 * The muted line standing where a control is not drawn because the caller may not use it. It
 * says nothing until the session's access is known, while no control is offered to anyone.
 */
import type { ReactNode } from 'react';

import { useCapabilities } from '../hooks/useCapabilities';

export function OutsideAccessNote({ children }: { readonly children: ReactNode }): ReactNode {
  const { state } = useCapabilities();
  if (state.status !== 'ready') return null;
  return (
    <p
      role="status"
      style={{ margin: 0, color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}
    >
      {children}
    </p>
  );
}
