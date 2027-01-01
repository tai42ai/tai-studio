import { type ReactNode, useEffect, useRef } from 'react';

import { type TableRowProps, TR } from './table';

export interface DeepLinkedRowProps extends Omit<TableRowProps, 'ref' | 'aria-current' | 'style'> {
  /** The row a deep link points at: marked current on the accent tint, scrolled to. */
  readonly highlighted: boolean;
}

/** A table row a deep link can point at. */
export function DeepLinkedRow({ highlighted, ...props }: DeepLinkedRowProps): ReactNode {
  const rowRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (highlighted) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [highlighted]);
  return (
    <TR
      {...props}
      ref={rowRef}
      aria-current={highlighted ? 'true' : undefined}
      style={highlighted ? { background: 'var(--tai-color-accent-tint)' } : undefined}
    />
  );
}
