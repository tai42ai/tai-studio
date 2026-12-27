/** The caller's interactions inbox for the tests: a paged read and a live stream, both scripted. */
import {
  type ApiClient,
  ApiError,
  type Interaction,
  type InteractionsPage,
  type ParsedInteractionEvent,
  parseInteractionFrame,
  servedConstants,
} from '@tai42/api-client';
import { act } from '@testing-library/react';
import { type Mock, vi } from 'vitest';

/** The frame of one question, as the paged read serves it. */
export function question(id: string, members: Partial<Interaction> = {}): Interaction {
  return {
    interaction_id: id,
    group_id: `g-${id}`,
    answer_format: 'text',
    question: `Question ${id}`,
    format_payload: {},
    created_at: '2026-12-01T09:00:00Z',
    timeout_at: '2026-12-01T10:00:00Z',
    sensitive: false,
    server_verified: null,
    channel: null,
    recipient: null,
    origin: null,
    audience: null,
    media: null,
    payload: null,
    wording: null,
    data: null,
    pages: null,
    reactions: null,
    time_zone: null,
    ...members,
  };
}

export function page(items: readonly Interaction[], next: string | null = null): InteractionsPage {
  return {
    items: [...items],
    total: items.length,
    page_size: 200,
    next_cursor: next,
    truncated: false,
    unreadable: [],
  };
}

/** One connection of the stream: frames wait in it until the reader asks. */
class Connection {
  private readonly waiting: ParsedInteractionEvent[] = [];
  private wake: () => void = () => undefined;
  private ended = false;

  push(frame: ParsedInteractionEvent): void {
    this.waiting.push(frame);
    this.wake();
  }

  end(): void {
    this.ended = true;
    this.wake();
  }

  async *frames(): AsyncGenerator<ParsedInteractionEvent> {
    for (;;) {
      const frame = this.waiting.shift();
      if (frame !== undefined) yield frame;
      else if (this.ended) return;
      else
        await new Promise<void>((resolve) => {
          this.wake = resolve;
        });
    }
  }
}

/** Let what is under way reach the screen. */
export async function settle(step: () => void = () => undefined): Promise<void> {
  await act(async () => {
    step();
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
}

export interface Inbox {
  readonly client: Partial<ApiClient>;
  readonly list: Mock<ApiClient['listInteractions']>;
  readonly stream: Mock<ApiClient['streamInteractions']>;
  /** What the paged read answers from now on. */
  readonly hold: (...frames: readonly Interaction[]) => void;
  /** Deliver one frame of the live stream. */
  readonly emit: (event: string, data: object | string) => Promise<void>;
  /** End the open connection; the reader connects again. */
  readonly drop: () => Promise<void>;
}

export function scriptedInbox(...frames: readonly Interaction[]): Inbox {
  let held = frames;
  let connection = new Connection();
  const list = vi.fn<ApiClient['listInteractions']>(() => Promise.resolve(page(held)));
  const stream = vi.fn<ApiClient['streamInteractions']>(() => {
    connection = new Connection();
    return Promise.resolve(connection.frames());
  });
  return {
    client: {
      baseUrl: '',
      constants: servedConstants,
      listInteractions: list,
      streamInteractions: stream,
    },
    list,
    stream,
    hold: (...next) => {
      held = next;
    },
    emit: (event, data) =>
      settle(() => {
        connection.push(
          parseInteractionFrame({
            event,
            data: typeof data === 'string' ? data : JSON.stringify(data),
          }),
        );
      }),
    drop: () =>
      settle(() => {
        connection.end();
      }),
  };
}

/** The server's refusal of a stream of a feature it does not serve. */
export const notConfigured = (text: string): ApiError =>
  new ApiError(text, 501, 'interactions-not-configured');
