/** The inbox's card for a waiting question the server cannot read: its id and its withdrawal. */
import { apiRoutes } from '@tai42/api-client';
import { Badge, Button, Card, useCanWrite, useFocusReturnOnLeave } from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';
import { useId, useRef } from 'react';

import { UNREADABLE_LABEL, UNREADABLE_MESSAGE } from './inbox-messages';
import { listStyle } from './InboxGroup';

const headStyle: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 'var(--tai-space-2)',
};

const idStyle: CSSProperties = {
  minWidth: 0,
  fontFamily: 'var(--tai-font-mono)',
  fontSize: 'var(--tai-text-sm)',
  overflowWrap: 'anywhere',
};

const cancelRowStyle: CSSProperties = { display: 'flex', justifyContent: 'flex-end' };

export function UnreadableCard({
  interactionId,
  onCancel,
}: {
  readonly interactionId: string;
  /** Open the page's withdraw-confirm for this question. */
  readonly onCancel: () => void;
}): ReactNode {
  const mayCancel = useCanWrite(apiRoutes.post_api_interactions_interaction_id_cancel.path);
  const idElement = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  useFocusReturnOnLeave(rootRef);
  return (
    <Card>
      <div ref={rootRef} style={listStyle} data-testid="interaction-unreadable">
        <div style={headStyle}>
          <Badge variant="warning">{UNREADABLE_LABEL}</Badge>
          <span id={idElement} style={idStyle}>
            {interactionId}
          </span>
        </div>
        <p style={{ margin: 0 }}>{UNREADABLE_MESSAGE}</p>
        {mayCancel ? (
          <div style={cancelRowStyle}>
            <Button type="button" variant="ghost" aria-describedby={idElement} onClick={onCancel}>
              Cancel question
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
