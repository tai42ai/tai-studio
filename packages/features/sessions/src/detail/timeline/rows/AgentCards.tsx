/** The agent's own text: a message, and the reasoning shown live beside it. */
import { Card, CodeBlock, Markdown } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { MessageRow, ReasoningRow } from '../../fold';
import { jsonText } from './json-text';
import { PreservedText, RowCard, WorkTag } from './row-parts';

export function MessageCard({ row }: { readonly row: MessageRow }): ReactNode {
  return (
    <RowCard owner={row} head={<span className="tai-label">Agent</span>}>
      <div data-settled={row.settled} className="tai-stack tai-stack-2">
        <Markdown markdown={row.text} />
        {row.structured === undefined ? null : (
          <CodeBlock code={jsonText(row.structured)} language="json" />
        )}
      </div>
    </RowCard>
  );
}

export function ReasoningCard({ row }: { readonly row: ReasoningRow }): ReactNode {
  return (
    <Card>
      {/* React writes `open` only where it changes, so a press on the summary holds after it. */}
      <details data-settled={row.settled} open={!row.settled}>
        <summary style={{ cursor: 'pointer' }}>
          <span className="tai-muted">Reasoning</span>
        </summary>
        <PreservedText>{row.text}</PreservedText>
      </details>
      <WorkTag owner={row} />
    </Card>
  );
}
