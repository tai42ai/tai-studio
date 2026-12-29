/**
 * A manual SSE frame parser over `fetch` + `ReadableStream` — never the
 * `EventSource` API, which cannot send the auth header. Handles frames
 * split across stream chunks and multi-line `data:` fields.
 */
export interface SseFrame {
  readonly event: string;
  /** The concatenated `data:` lines (joined by "\n"). */
  readonly data: string;
  /**
   * The frame's `id:` field when present — the server's resume token, echoed back
   * as `Last-Event-ID` on reconnect so the stream resumes after it. Absent for
   * frames without an `id:` line.
   */
  readonly id?: string;
}

// CANONICAL constraint for every SSE open in this client. Engines coalesce
// concurrent fetches to an IDENTICAL URL onto one connection, serializing later
// opens behind the first — and an SSE body never ends, so a second identical open
// would block forever (Firefox does this deterministically). Any stream two
// consumers can open at once (the always-mounted interactions badge + the inbox
// page, or the same page in two tabs) MUST give each open a distinct URL. Append
// this token to the SSE request URL; servers ignore it. It is random, as tabs share
// no counter, and drawn with `getRandomValues`, as `randomUUID` is absent from a page
// served over plain HTTP.
export function sseOpenToken(): string {
  const words = crypto.getRandomValues(new Uint32Array(2));
  return Array.from(words, (word) => word.toString(36)).join('');
}

/**
 * Incrementally parse SSE text. Feed it chunks; it yields complete frames and
 * retains any partial trailing frame across calls. A frame ends on a blank line.
 */
export class SseFrameParser {
  private buffer = '';

  /** Push a decoded text chunk; return every complete frame it now contains. */
  push(chunk: string): SseFrame[] {
    this.buffer += chunk;
    const frames: SseFrame[] = [];
    let start = 0;
    // One pass over the text: a search of the rest per frame costs the square of a long log.
    for (const blank of this.buffer.matchAll(/\r\n\r\n|\n\n/g)) {
      const frame = parseFrame(this.buffer.slice(start, blank.index));
      if (frame) frames.push(frame);
      start = blank.index + blank[0].length;
    }
    this.buffer = this.buffer.slice(start);
    return frames;
  }
}

function parseFrame(raw: string): SseFrame | null {
  let event = 'message';
  let id: string | undefined;
  const dataLines: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (line.startsWith(':')) continue; // comment
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    // A single leading space after the colon is stripped per the SSE spec.
    let value = colon === -1 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') event = value;
    else if (field === 'data') dataLines.push(value);
    else if (field === 'id') id = value;
  }
  if (dataLines.length === 0 && event === 'message') return null;
  return id === undefined
    ? { event, data: dataLines.join('\n') }
    : { event, data: dataLines.join('\n'), id };
}

/**
 * Consume an authed SSE endpoint as an async iterator of frames. The caller
 * supplies the fetch (with the auth header + abort signal) and handles
 * reconnect semantics.
 */
export async function* readSseFrames(
  response: Response,
  signal?: AbortSignal,
): AsyncGenerator<SseFrame> {
  if (!response.body) throw new Error('SSE response has no body');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseFrameParser();
  try {
    for (;;) {
      // An abort is a loud termination, never a silent iterator end: surface the
      // signal's AbortError so the caller can tell a cancelled stream apart from a
      // clean close. This matches fetch/ReadableStream, which reject an in-flight
      // read on abort; the caller's own abort guard swallows it where cancellation
      // is the expected outcome.
      signal?.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      for (const frame of parser.push(decoder.decode(value, { stream: true }))) {
        yield frame;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
