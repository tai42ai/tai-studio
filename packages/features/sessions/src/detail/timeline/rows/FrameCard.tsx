/** An event shown as it came, for want of a row of its own. */
import { Badge, CodeBlock } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { RowOwner } from '../../fold';
import { jsonText } from './json-text';
import { RowCard } from './row-parts';

export function FrameCard({
  label,
  frame,
  owner,
}: {
  readonly label: string;
  readonly frame: unknown;
  readonly owner?: RowOwner;
}): ReactNode {
  return (
    <RowCard owner={owner} head={<Badge variant="warning">{label}</Badge>}>
      <CodeBlock code={jsonText(frame)} language="json" />
    </RowCard>
  );
}
