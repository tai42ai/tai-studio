/** What sharing a publication gives, with the act that opens its share dialog. */
import { Button } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { PageCard } from './PageCard';

export function SharingCard({ onShare }: { readonly onShare: () => void }): ReactNode {
  return (
    <PageCard title="Sharing">
      <p style={{ margin: 0 }}>People you share with see this publication and its versions.</p>
      <div>
        <Button type="button" onClick={onShare}>
          Share…
        </Button>
      </div>
    </PageCard>
  );
}
