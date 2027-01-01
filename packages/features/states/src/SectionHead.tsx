/** The head of a section of a states screen: its title, and at the other end what acts on the section. */
import type { ReactNode } from 'react';

export interface SectionHeadProps {
  readonly title: string;
  /** Where the title stands against a taller act: its middle, or its bottom beside a labelled field. */
  readonly align?: 'center' | 'flex-end';
  readonly children?: ReactNode;
}

export function SectionHead({ title, align = 'center', children }: SectionHeadProps): ReactNode {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: align,
        justifyContent: 'space-between',
        gap: 'var(--tai-space-2)',
      }}
    >
      <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>{title}</h3>
      {children}
    </div>
  );
}
