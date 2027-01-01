/** One titled card of a publication's page. */
import { Card } from '@tai42/studio-sdk';
import { type ReactNode, useId } from 'react';

export interface PageCardProps {
  readonly title: string;
  readonly children: ReactNode;
}

export function PageCard({ title, children }: PageCardProps): ReactNode {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <Card>
        <div className="tai-stack">
          <h2 id={titleId} className="tai-card-title">
            {title}
          </h2>
          {children}
        </div>
      </Card>
    </section>
  );
}
