/** The frame of a page outside the shell: one centred card, the brand mark first. */
import { Card } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { BrandMark } from './brand-mark';

export function CardPage({ children }: { children: ReactNode }): ReactNode {
  return (
    <main
      style={{
        minHeight: '100%',
        display: 'grid',
        placeItems: 'center',
        padding: 'var(--tai-space-6)',
      }}
    >
      <Card style={{ width: 'min(28rem, 100%)' }}>
        <BrandMark size={40} style={{ display: 'block', borderRadius: 'var(--tai-radius-tile)' }} />
        {children}
      </Card>
    </main>
  );
}
