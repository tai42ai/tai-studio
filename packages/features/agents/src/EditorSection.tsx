/** One section of the agent editor's form: a titled region the section nav links to by its id and focuses. */
import { Card } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export interface EditorSectionProps {
  readonly id: string;
  readonly title: string;
  readonly children: ReactNode;
}

export function EditorSection({ id, title, children }: EditorSectionProps): ReactNode {
  return (
    <section id={id} aria-labelledby={`${id}-title`} tabIndex={-1}>
      <Card>
        <div className="tai-stack">
          <h2 id={`${id}-title`} className="tai-card-title">
            {title}
          </h2>
          {children}
        </div>
      </Card>
    </section>
  );
}
