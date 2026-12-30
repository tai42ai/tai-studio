/**
 * The thread's writes under the caller's grant: the reply mode and the message box, each offered
 * by its own route. Without its grant the mode still reads as its sentence, and a line stands in
 * each control's place.
 */
import { apiRoutes } from '@tai42/api-client';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ComposeMessage } from './ComposeMessage';
import { PageWriteEnds, renderWithProviders, scopedProjection } from './test-utils';
import { ThreadMode } from './ThreadMode';

const MODE_OUTSIDE = 'Changing the reply mode is outside your access.';
const SEND_OUTSIDE = 'Sending a message is outside your access.';

function renderThread(route: { readonly method: string; readonly path: string }) {
  renderWithProviders(
    <PageWriteEnds route="chat" thread="svc-chat/u1">
      {(ends) => (
        <>
          <ThreadMode route="chat" threadId="svc-chat/u1" line={ends.line} />
          <ComposeMessage route="chat" threadId="svc-chat/u1" line={ends.line} />
        </>
      )}
    </PageWriteEnds>,
    {
      client: {
        getConversationThreadMode: vi
          .fn()
          .mockResolvedValue({ mode: 'agent', source: 'route', thread_id: 'svc-chat/u1' }),
      },
      projection: scopedProjection({ routes: [{ path: route.path, methods: [route.method] }] }),
    },
  );
}

describe("the thread's writes", () => {
  it('a reader reads the mode, with a line in place of each control', async () => {
    renderThread(apiRoutes.get_api_conversations_route_name_thread_mode);
    expect(
      await screen.findByText('The agent answers new messages in this thread.'),
    ).toBeInTheDocument();
    expect(await screen.findByText(MODE_OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText(SEND_OUTSIDE)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  });

  it('a session admitting the mode route is offered the mode alone', async () => {
    renderThread(apiRoutes.put_api_conversations_route_name_thread_mode);
    expect(
      await screen.findByRole('checkbox', { name: 'Agent replies automatically' }),
    ).toBeChecked();
    expect(screen.queryByText(MODE_OUTSIDE)).toBeNull();
    expect(screen.getByText(SEND_OUTSIDE)).toBeInTheDocument();
  });

  it('a session admitting the message route is offered the box alone', async () => {
    renderThread(apiRoutes.post_api_conversations_route_name_thread_messages);
    expect(await screen.findByRole('textbox', { name: 'Message' })).toBeInTheDocument();
    expect(screen.queryByText(SEND_OUTSIDE)).toBeNull();
    expect(await screen.findByText(MODE_OUTSIDE)).toBeInTheDocument();
  });
});
