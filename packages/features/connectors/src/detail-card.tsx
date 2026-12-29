/** One card of a connector's detail: a titled region, and the list of entries one may hold. */
import { Card } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';
import { useId } from 'react';

export function DetailCard({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactNode {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId}>
      <Card>
        <div className="tai-stack">
          <h2 id={headingId} className="tai-section-title" style={{ margin: 0 }}>
            {title}
          </h2>
          {children}
        </div>
      </Card>
    </section>
  );
}

/** The entries of a card, each a `<li>`, under one another. */
export function CardList({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <ul className="tai-stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {children}
    </ul>
  );
}
