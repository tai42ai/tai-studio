/** The usage panel: the session's turns and what they used; a figure no turn reported reads "—". */
import type { SessionDetail } from '@tai42/api-client';
import { formatCost, formatTokenCount } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { PanelCard, PanelRow } from './PanelCard';

export function UsagePanel({ usage }: Pick<SessionDetail, 'usage'>): ReactNode {
  return (
    <PanelCard title="Usage">
      <PanelRow label="Turns">{formatTokenCount(usage.turns)}</PanelRow>
      <PanelRow label="Input tokens">{formatTokenCount(usage.input_tokens)}</PanelRow>
      <PanelRow label="Output tokens">{formatTokenCount(usage.output_tokens)}</PanelRow>
      <PanelRow label="Cost">{formatCost(usage.cost_usd)}</PanelRow>
    </PanelCard>
  );
}
