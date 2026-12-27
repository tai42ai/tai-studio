/**
 * Shared scaffolding for the interactions-stream tests: the scripted SSE client,
 * the parsed-event builders, the seed factory, and the `renderStream` harness
 * that mounts `useInteractionsStream` behind the API provider.
 */
import type {
  ApiClient,
  Interaction,
  InteractionEvent,
  ParsedInteractionEvent,
} from '@tai42/api-client';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { vi } from 'vitest';

import { ApiProvider } from './useApi';
import { useInteractionsStream } from './useSse';

export function iterate(frames: ParsedInteractionEvent[]): AsyncGenerator<ParsedInteractionEvent> {
  async function* gen(): AsyncGenerator<ParsedInteractionEvent> {
    // Deliver each frame on a resolved microtask so the fake stream is genuinely
    // asynchronous, matching the real fetch/ReadableStream tail.
    for (const frame of frames) yield await Promise.resolve(frame);
  }
  return gen();
}

/** A pending record shaped like the paged base the door serves. */
export function seedItem(id: string, extra: Partial<Interaction> = {}): Interaction {
  return {
    interaction_id: id,
    group_id: `g-${id}`,
    question: '',
    answer_format: 'text',
    format_payload: {},
    created_at: '2026-07-04T00:00:00Z',
    timeout_at: '2026-07-04T00:05:00Z',
    sensitive: false,
    server_verified: null,
    time_zone: null,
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
    ...extra,
  };
}

/** A live `interaction.add`, `interaction.answered` or `interaction.removed`, under resume token `id`. */
export const add = (
  item: string,
  id?: string,
  extra?: Partial<Interaction>,
): ParsedInteractionEvent => known({ event: 'interaction.add', data: seedItem(item, extra) }, id);
export const answered = (item: string, id?: string): ParsedInteractionEvent =>
  known({ event: 'interaction.answered', data: ids(item) }, id);
export const removed = (item: string, id?: string): ParsedInteractionEvent =>
  known({ event: 'interaction.removed', data: ids(item) }, id);

/** A frame of `event` the client could not parse. */
export const malformed = (event: string, id?: string): ParsedInteractionEvent => ({
  known: false,
  ...(id === undefined ? {} : { id }),
  raw: { event, data: 'not json' },
});

function known(event: InteractionEvent, id?: string): ParsedInteractionEvent {
  return { known: true, ...(id === undefined ? {} : { id }), event };
}

function ids(item: string) {
  return { interaction_id: item, group_id: `g-${item}` };
}

export function scriptedClient(...batches: ParsedInteractionEvent[][]): ApiClient {
  const stream = vi.fn<(signal?: AbortSignal) => Promise<AsyncGenerator<ParsedInteractionEvent>>>();
  for (const batch of batches) stream.mockResolvedValueOnce(iterate(batch));
  // Any further reconnects yield an empty (already-drained) stream.
  stream.mockImplementation(() => Promise.resolve(iterate([])));
  return { streamInteractions: stream } as unknown as ApiClient;
}

/** A client whose one connection stays open and delivers each frame when the test sends it. */
export function openClient(): {
  readonly client: ApiClient;
  readonly send: (...frames: ParsedInteractionEvent[]) => Promise<void>;
} {
  const sent: ParsedInteractionEvent[] = [];
  let wake = (): void => undefined;
  async function* tail(): AsyncGenerator<ParsedInteractionEvent> {
    for (;;) {
      yield* sent.splice(0);
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    }
  }
  return {
    client: { streamInteractions: () => Promise.resolve(tail()) } as unknown as ApiClient,
    send: (...frames) => {
      sent.push(...frames);
      wake();
      return flush();
    },
  };
}

export interface RenderOpts {
  readonly seed?: readonly Interaction[];
  readonly total?: number;
  readonly readAt?: number;
  readonly onResync?: () => void | Promise<void>;
  /** Told the ids of the published list at each render. */
  readonly onRender?: (ids: string[]) => void;
}

/** What the caller holds of the list; `readAt` matters only after a gap whose events are lost. */
interface ListProps {
  readonly seed: readonly Interaction[];
  readonly total: number;
  readonly readAt?: number | undefined;
}

export function renderStream(client: ApiClient, opts: RenderOpts = {}) {
  const onResync = opts.onResync ?? vi.fn(() => undefined);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiProvider value={client}>{children}</ApiProvider>
  );
  const initialProps: ListProps = {
    seed: opts.seed ?? [],
    total: opts.total ?? opts.seed?.length ?? 0,
    readAt: opts.readAt,
  };
  const view = renderHook(
    ({ seed, total, readAt }: ListProps) => {
      const state = useInteractionsStream({ seed, total, readAt, onResync });
      opts.onRender?.(state.interactions.map((item) => item.interaction_id));
      return state;
    },
    {
      wrapper,
      initialProps,
    },
  );
  return { ...view, onResync };
}

export async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
