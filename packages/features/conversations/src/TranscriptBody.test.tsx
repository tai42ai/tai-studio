/**
 * The transcript body's grouping: a send made during a turn is drawn inside that turn's
 * exchange when the turn is on the page, and as an exchange of its own otherwise. And its
 * empty states: nothing matched yet, nothing matches. And the React action of its visitor
 * bubbles.
 */
import type { ConversationMessage } from '@tai42/api-client';
import { screen, within } from '@testing-library/react';
import { type ComponentProps, createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  fullProjection,
  makeMessage,
  makeRoute,
  PageWriteEnds,
  renderWithProviders,
} from './test-utils';
import { TranscriptBody } from './TranscriptBody';

function renderBody(
  items: ConversationMessage[],
  scan: Partial<ComponentProps<typeof TranscriptBody>> = {},
): void {
  renderWithProviders(
    <PageWriteEnds route="chat" thread="svc-chat/+15551234567">
      {(ends) => (
        <TranscriptBody
          isPending={false}
          isLoadingError={false}
          error={null}
          onRetry={() => undefined}
          items={items}
          q={undefined}
          now={1_800_000_100_000}
          examined={items.length}
          truncated={false}
          hasOlder={false}
          loadingOlder={false}
          pageFailed={false}
          loadOlderRef={createRef<HTMLButtonElement>()}
          onLoadOlder={() => undefined}
          onRetryOlder={() => undefined}
          line={ends.line}
          {...scan}
        />
      )}
    </PageWriteEnds>,
    {
      client: {
        listConversationRoutes: vi
          .fn()
          .mockResolvedValue({ items: [makeRoute()], total: 1, unreadable: 0 }),
      },
      projection: fullProjection(),
    },
  );
}

const midTurnSend = makeMessage({
  message_id: 's-mid',
  origin: 'send',
  inbound_text: '',
  answer: 'Looking now.',
  answer_status: null,
  sent_by: 'notify',
  turn_message_id: 'm1',
  created_at: 1_800_000_000.5,
});

describe('TranscriptBody — sends made during a turn', () => {
  it('draws a mid-turn send inside its turn, not as an exchange of its own', () => {
    renderBody([makeMessage(), midTurnSend]);

    // `getByTestId` throws unless exactly one exchange is drawn.
    const exchange = screen.getByTestId('conversation-exchange');
    expect(within(exchange).getByText('Looking now.')).toBeInTheDocument();
  });

  it('draws the sends made during a turn in the order they were sent', () => {
    const laterSend = makeMessage({
      ...midTurnSend,
      message_id: 's-mid-2',
      answer: 'Found it.',
      created_at: 1_800_000_000.9,
    });
    renderBody([makeMessage(), laterSend, midTurnSend]);

    const sends = screen.getAllByTestId('exchange-mid-turn-send');
    expect(sends.map((send) => send.textContent)).toEqual([
      expect.stringContaining('Looking now.'),
      expect.stringContaining('Found it.'),
    ]);
  });

  it('draws a mid-turn send as its own exchange when its turn is not on the page', () => {
    renderBody([midTurnSend]);

    // `getByTestId` throws unless exactly one exchange is drawn.
    const exchange = screen.getByTestId('conversation-exchange');
    expect(within(exchange).getByText('Agent')).toBeInTheDocument();
    expect(within(exchange).getByText('Looking now.')).toBeInTheDocument();
  });

  it('keeps a send outside any turn as its own exchange', () => {
    const outOfTurn = makeMessage({
      message_id: 's-out',
      origin: 'send',
      inbound_text: '',
      answer: 'Reminder.',
      answer_status: null,
      sent_by: 'notify',
    });
    renderBody([makeMessage(), outOfTurn]);

    expect(screen.getAllByTestId('conversation-exchange')).toHaveLength(2);
  });
});

describe('TranscriptBody — the React action', () => {
  it("draws it on each visitor's message and on no send", async () => {
    renderBody([makeMessage(), midTurnSend, makeMessage({ message_id: 'm2' })]);

    expect(await screen.findByRole('button', { name: 'React to message m1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'React to message m2' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^React to message/ })).toHaveLength(2);
  });
});

describe('TranscriptBody — an empty text filter', () => {
  it('says nothing matched yet over its paging control while the scan stopped short', () => {
    renderBody([], { q: 'widget', examined: 600, truncated: true, hasOlder: true });

    const title = screen.getByText('No match yet');
    expect(
      screen.getByText('No messages among the 600 looked at matches. Load more to look further.'),
    ).toBeInTheDocument();
    const more = screen.getByRole('button', { name: 'Load older messages' });
    expect(title.compareDocumentPosition(more) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('No matching messages')).toBeNull();
  });

  it('says nothing matches once the scan reached the end', () => {
    renderBody([], { q: 'widget', examined: 600 });

    expect(screen.getByText('No matching messages')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load older messages' })).toBeNull();
  });
});
