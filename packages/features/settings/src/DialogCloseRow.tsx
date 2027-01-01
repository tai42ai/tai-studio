import { Button } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** The last row of a dialog that only shows: its Close button. */
export function DialogCloseRow({ onClose }: { readonly onClose: () => void }): ReactNode {
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
      <Button type="button" onClick={onClose}>
        Close
      </Button>
    </div>
  );
}
