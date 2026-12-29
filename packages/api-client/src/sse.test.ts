import { describe, expect, it, vi } from 'vitest';

import { SseFrameParser, sseOpenToken } from './sse';

describe('sseOpenToken', () => {
  it('gives each open of one page its own token', () => {
    expect(sseOpenToken()).not.toBe(sseOpenToken());
  });

  it('gives the first open of two page loads different tokens', async () => {
    vi.resetModules();
    const first = await import('./sse');
    vi.resetModules();
    const second = await import('./sse');
    expect(second.sseOpenToken()).not.toBe(first.sseOpenToken());
  });
});

describe('SseFrameParser', () => {
  it('parses a single complete frame', () => {
    const p = new SseFrameParser();
    const frames = p.push('event: interaction.add\ndata: {"interaction_id":"1"}\n\n');
    expect(frames).toEqual([{ event: 'interaction.add', data: '{"interaction_id":"1"}' }]);
  });

  it('assembles a frame split across chunks', () => {
    const p = new SseFrameParser();
    expect(p.push('event: interaction.add\nda')).toEqual([]);
    expect(p.push('ta: {"interaction_id":"1"}\n\n')).toEqual([
      { event: 'interaction.add', data: '{"interaction_id":"1"}' },
    ]);
  });

  it('joins multi-line data fields', () => {
    const p = new SseFrameParser();
    const frames = p.push('data: line1\ndata: line2\n\n');
    expect(frames[0]?.data).toBe('line1\nline2');
  });

  it('handles CRLF frame separators', () => {
    const p = new SseFrameParser();
    const frames = p.push('event: x\r\ndata: y\r\n\r\n');
    expect(frames).toEqual([{ event: 'x', data: 'y' }]);
  });

  it('ends each frame at its own separator where a chunk holds both', () => {
    const p = new SseFrameParser();
    expect(p.push('data: a\r\n\r\ndata: b\n\ndata: c\r\n\r')).toEqual([
      { event: 'message', data: 'a' },
      { event: 'message', data: 'b' },
    ]);
    expect(p.push('\ndata: d\n\n')).toEqual([
      { event: 'message', data: 'c' },
      { event: 'message', data: 'd' },
    ]);
  });

  it('emits multiple frames from one chunk and strips the leading data space', () => {
    const p = new SseFrameParser();
    const frames = p.push('data: a\n\ndata: b\n\n');
    expect(frames.map((f) => f.data)).toEqual(['a', 'b']);
  });

  it('ignores comment lines', () => {
    const p = new SseFrameParser();
    const frames = p.push(': keep-alive\ndata: real\n\n');
    expect(frames).toEqual([{ event: 'message', data: 'real' }]);
  });

  it('captures the id field as the resume token', () => {
    const p = new SseFrameParser();
    const frames = p.push(
      'id: 42-0\nevent: interaction.answered\ndata: {"interaction_id":"1"}\n\n',
    );
    expect(frames).toEqual([
      { id: '42-0', event: 'interaction.answered', data: '{"interaction_id":"1"}' },
    ]);
  });

  it('omits id when the frame carries none', () => {
    const p = new SseFrameParser();
    const [frame] = p.push('event: token\ndata: hi\n\n');
    expect(frame).toEqual({ event: 'token', data: 'hi' });
    expect(frame && 'id' in frame).toBe(false);
  });
});
