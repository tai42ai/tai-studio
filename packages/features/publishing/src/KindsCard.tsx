/** The kinds the deployment publishes: files, apps, and each page kind it has. */
import type { PageKind } from '@tai42/api-client';
import { Card, publicationKindChoices } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export function KindsCard({ pageKinds }: { readonly pageKinds: readonly PageKind[] }): ReactNode {
  return (
    <Card>
      <div className="tai-stack tai-stack-3">
        <h2 className="tai-card-title">Kinds</h2>
        <ul
          className="tai-stack tai-stack-2"
          style={{ margin: 0, paddingLeft: 'var(--tai-space-4)' }}
        >
          {publicationKindChoices(pageKinds).map(({ value, label }) => (
            <li key={value}>{label}</li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
