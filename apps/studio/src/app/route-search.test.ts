/**
 * The shell's URL-search parsers: `safeInternalPath`, the login returnTo guard — only an
 * unambiguous same-origin root-relative path may be redirected to after login; every
 * backslash, protocol-relative, control-character, or absolute-URL variant a browser could
 * normalize into a cross-origin open redirect must fall back to the root `/`, where the
 * capability-gated landing route picks the destination — the tags parser and the
 * `/agents` and `/publishing` search parsers.
 */
import { describe, expect, it } from 'vitest';

import {
  parseAgentsSearch,
  parsePublishingSearch,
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
  it("parses the tab and every tab's members", () => {
    const members = {
      tab: 'sessions',
      agent: 'planner',
      create: true,
      kind: 'claude-code',
      visibility: 'shared',
      tags: ['text'],
      q: 'plan',
      session: 'ses-1',
      state: 'waiting',
      open: 'reader',
      app: 'notes',
    };
    expect(parseAgentsSearch(members)).toStrictEqual(members);
  });

  it.each(['agents', 'sessions', 'apps'])('knows the tab %s', (tab) => {
    expect(parseAgentsSearch({ tab }).tab).toBe(tab);
  });

  it.each(['opening', 'idle', 'running', 'waiting', 'failed', 'expired', 'closing', 'closed'])(
    'knows the session state %s',
    (state) => {
      expect(parseAgentsSearch({ state }).state).toBe(state);
    },
  );

  const NOTHING = {
    tab: undefined,
    agent: undefined,
    create: undefined,
    kind: undefined,
    visibility: undefined,
    tags: undefined,
    q: undefined,
    session: undefined,
    state: undefined,
    open: undefined,
    app: undefined,
  };

  it('drops a value of the wrong shape', () => {
    expect(
      parseAgentsSearch({
        tab: 'runs',
        agent: 5,
        create: 'yes',
        kind: 7,
        visibility: 'public',
        tags: 3,
        q: 5,
        session: 5,
        state: 'asleep',
        open: true,
        app: 9,
      }),
    ).toStrictEqual(NOTHING);
    expect(parseAgentsSearch({ create: false })).toStrictEqual(NOTHING);
  });

  it('drops an empty name, which names nothing', () => {
    expect(parseAgentsSearch({ agent: '', session: '', open: '', app: '' })).toStrictEqual(NOTHING);
  });
});

describe('parsePublishingSearch', () => {
  it('parses the tab, the publication opened and the two filters', () => {
    expect(
      parsePublishingSearch({ tab: 'domain', publication: 'notes', kind: 'files', q: 'no' }),
    ).toStrictEqual({ tab: 'domain', publication: 'notes', kind: 'files', q: 'no' });
    expect(parsePublishingSearch({ tab: 'published' }).tab).toBe('published');
  });

  it('drops a value of the wrong shape', () => {
    expect(
      parsePublishingSearch({ tab: 'versions', publication: '', kind: 7, q: 5 }),
    ).toStrictEqual({ tab: undefined, publication: undefined, kind: undefined, q: undefined });
  });
});
