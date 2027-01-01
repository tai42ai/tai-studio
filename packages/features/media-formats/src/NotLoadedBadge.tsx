/** The badge beside a conversion's tool that is not registered in the deployment. */
import { Badge, badgeTriggerStyle, Tooltip } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export function NotLoadedBadge(): ReactNode {
  return (
    <Tooltip content="This tool is not running here, so this conversion does nothing.">
      <button type="button" style={badgeTriggerStyle}>
        <Badge variant="warning">not loaded</Badge>
      </button>
    </Tooltip>
  );
}
