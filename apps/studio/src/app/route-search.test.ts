/**
 * The shell's URL-search parsers: `safeInternalPath`, the login returnTo guard — only an
 * unambiguous same-origin root-relative path may be redirected to after login; every
 * backslash, protocol-relative, control-character, or absolute-URL variant a browser could
 * normalize into a cross-origin open redirect must fall back to the root `/`, where the
 * capability-gated landing route picks the destination — the tags parser and the
 * `/agents` and `/sessions` search parsers.
 */
import { describe, expect, it } from 'vitest';

import {
  parseAgentsSearch,
  parseSessionsSearch,
  parseTags,
  safeInternalPath,
} from './route-search';

describe('safeInternalPath', () => {
  it('passes unambiguous internal paths through unchanged', () => {
    for (const path of [
      '/',
      '/tools',
      '/tools?tool=demo',
      '/observability?tab=runs&outcome=error',
      '/plugins/acme/dashboard',
      '/settings#section',
      '/authorize?request=req-1',
      '/x/%2Fnot-a-separator', // a percent-encoded slash stays a path segment
    ]) {
      expect(safeInternalPath(path)).toBe(path);
    }
  });

  it('falls back to the default route when no target is given', () => {
    expect(safeInternalPath(undefined)).toBe('/');
  });

  it('rejects protocol-relative targets', () => {
    for (const evil of ['//evil.com', '//evil.com/path', '///evil.com']) {
      expect(safeInternalPath(evil)).toBe('/');
    }
  });

  it('rejects absolute URLs carrying a scheme and host', () => {
    for (const evil of [
      'https://evil.com',
      'http://evil.com/x',
      'javascript:alert(1)',
      'mailto:x@evil.com',
    ]) {
      expect(safeInternalPath(evil)).toBe('/');
    }
  });

  it('rejects backslash targets a browser folds into `//host`', () => {
    for (const evil of [
      '/\\evil.com',
      '\\\\evil.com',
      '/\\/evil.com',
      '\\/evil.com',
      '/\\\\evil.com',
      '/path\\evil.com',
    ]) {
      expect(safeInternalPath(evil)).toBe('/');
    }
  });

  it('rejects control-character tricks a browser strips before navigating', () => {
    for (const evil of ['/\t/evil.com', '/\n//evil.com', '/\r/evil.com', '/\u0000/evil.com']) {
      expect(safeInternalPath(evil)).toBe('/');
    }
  });

  it('rejects values not rooted at a single leading slash', () => {
    for (const evil of ['evil.com', 'tools', ' /tools', '']) {
      expect(safeInternalPath(evil)).toBe('/');
    }
  });
});

describe('parseTags', () => {
  it('accepts a JSON string array', () => {
    expect(parseTags('["x","y"]')).toEqual(['x', 'y']);
  });

  it('splits a comma-separated list and drops blanks', () => {
    expect(parseTags(' a, ,b ')).toEqual(['a', 'b']);
  });

  it('is undefined when nothing remains', () => {
    expect(parseTags(' , ')).toBeUndefined();
    expect(parseTags(undefined)).toBeUndefined();
  });
});

describe('parseAgentsSearch', () => {
  it('parses the template opened, the create flag, the kind and the visibility', () => {
    expect(
      parseAgentsSearch({ agent: 'planner', kind: 'claude-code', visibility: 'shared' }),
    ).toStrictEqual({
      agent: 'planner',
      create: undefined,
      kind: 'claude-code',
      visibility: 'shared',
      tags: undefined,
      q: undefined,
    });
    expect(parseAgentsSearch({ create: true }).create).toBe(true);
  });

  it('drops an agent, a create flag, a kind or a visibility that is not its shape', () => {
    expect(
      parseAgentsSearch({ agent: 5, create: 'yes', kind: 7, visibility: 'public' }),
    ).toStrictEqual({
      agent: undefined,
      create: undefined,
      kind: undefined,
      visibility: undefined,
      tags: undefined,
      q: undefined,
    });
    expect(parseAgentsSearch({ create: false }).create).toBeUndefined();
  });
});

describe('parseSessionsSearch', () => {
  const NOTHING = { session: undefined, state: undefined, agent: undefined, open: undefined };

  it('parses the session opened, the two filters and the agent the dialog opens on', () => {
    expect(
      parseSessionsSearch({ session: 'ses-1', state: 'waiting', agent: 'writer', open: 'reader' }),
    ).toStrictEqual({ session: 'ses-1', state: 'waiting', agent: 'writer', open: 'reader' });
  });

  it.each(['opening', 'idle', 'running', 'waiting', 'failed', 'expired', 'closing', 'closed'])(
    'knows the state %s',
    (state) => {
      expect(parseSessionsSearch({ state }).state).toBe(state);
    },
  );

  it('drops a state the server does not have, a value that is no string and an empty one', () => {
    expect(
      parseSessionsSearch({ session: 5, state: 'asleep', agent: '', open: true }),
    ).toStrictEqual(NOTHING);
    expect(parseSessionsSearch({})).toStrictEqual(NOTHING);
  });
});
