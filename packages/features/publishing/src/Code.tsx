/** A name or a value inside a sentence. A long one breaks inside itself on a narrow screen. */
import type { ReactNode } from 'react';

export function Code({ children }: { readonly children: string }): ReactNode {
  return (
    <code className="tai-code" style={{ overflowWrap: 'anywhere' }}>
      {children}
    </code>
  );
}
