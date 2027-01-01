import { describe, expect, it } from 'vitest';

import { filesWords, sourceWords, startWords } from './version-words';

describe('sourceWords', () => {
  it('names the agent and its version of a publish from a session', () => {
    const source = {
      kind: 'session',
      session: 's-1',
      agent: 'assistant',
      agent_version: 4,
      path: 'site',
    } as const;
    expect(sourceWords({ source })).toBe('Published from assistant v4');
  });

  it('names what a publish from storage copied', () => {
    expect(sourceWords({ source: { kind: 'stored', stored: 'reports/may' } })).toBe(
      'Published from Storage: reports/may',
    );
  });

  it('tells an upload from a version with no content', () => {
    expect(sourceWords({ source: { kind: 'upload' } })).toBe('Uploaded');
    expect(sourceWords({ source: null })).toBe('Created');
  });
});

describe('startWords', () => {
  it('gives the start command and the port', () => {
    expect(startWords({ start: 'node server.js', port: 8080 })).toBe('node server.js, port 8080');
  });

  it('gives a dash for a version with neither', () => {
    expect(startWords({ start: null, port: null })).toBe('—');
  });
});

describe('filesWords', () => {
  it('counts the files and their size, and gives a dash with none', () => {
    expect(filesWords({ files: { count: 3, bytes: 2048 } })).toBe('3 files, 2.0 KB');
    expect(filesWords({ files: null })).toBe('—');
  });
});
