/** Scripted streams, reads held open and raising callbacks for the tests of the stream. */
import type { ParsedSessionEvent } from '@tai42/api-client';
import { afterEach, beforeEach, vi } from 'vitest';

/** One connection's frames, after which it ends by itself. */
export async function* connection(
  ...frames: readonly ParsedSessionEvent[]
): AsyncGenerator<ParsedSessionEvent> {
  for (const frame of frames) yield await Promise.resolve(frame);
}

/** Frames, then the connection stays open. */
export async function* openConnection(
  ...frames: readonly ParsedSessionEvent[]
): AsyncGenerator<ParsedSessionEvent> {
  yield* connection(...frames);
  await new Promise<never>(() => undefined);
}

/** Frames, then the connection drops with `error`. */
export async function* droppedConnection(
  error: Error,
  ...frames: readonly ParsedSessionEvent[]
): AsyncGenerator<ParsedSessionEvent> {
  yield* connection(...frames);
  throw error;
}

/** `frame` carrying the resume cursor `id`. */
export const withId = (id: string, frame: ParsedSessionEvent): ParsedSessionEvent => ({
  ...frame,
  id,
});

/** A `read` whose answers the test settles, oldest first. */
export function heldReads() {
  const waiting: { readonly resolve: () => void; readonly reject: (error: Error) => void }[] = [];
  const read = vi.fn(
    () =>
      new Promise<void>((resolve, reject) => {
        waiting.push({ resolve, reject });
      }),
  );
  return {
    read,
    land: () => waiting.shift()?.resolve(),
    fail: (error: Error) => waiting.shift()?.reject(error),
  };
}

type Listener = (reason: unknown) => void;

/** The part of Node's `process` the collector uses; this package holds no types of Node. */
interface RejectionSource {
  readonly listeners: (event: 'unhandledRejection') => Listener[];
  readonly removeAllListeners: (event: 'unhandledRejection') => void;
  readonly on: (event: 'unhandledRejection', listener: Listener) => void;
}

/**
 * Collect the unhandled rejections of each test of the block: the runner fails a run on one, and
 * here it is the result.
 */
export function collectUnhandled(): () => Promise<readonly unknown[]> {
  const { process } = globalThis as unknown as { readonly process: RejectionSource };
  let reasons: unknown[] = [];
  let runners: Listener[] = [];
  beforeEach(() => {
    reasons = [];
    runners = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    process.on('unhandledRejection', (reason) => {
      reasons.push(reason);
    });
  });
  afterEach(() => {
    process.removeAllListeners('unhandledRejection');
    for (const listener of runners) process.on('unhandledRejection', listener);
  });
  return async () => {
    vi.useRealTimers();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    return reasons;
  };
}
