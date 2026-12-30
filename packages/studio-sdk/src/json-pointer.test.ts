import { describe, expect, it } from 'vitest';

import { jsonPointerPath } from './json-pointer';

describe('jsonPointerPath', () => {
  it.each([
    ['', []],
    ['#', []],
    ['/mcp/0/config', ['mcp', '0', 'config']],
    ['#/$defs/Name', ['$defs', 'Name']],
    ['/', ['']],
  ])('splits %j', (pointer, path) => {
    expect(jsonPointerPath(pointer)).toEqual(path);
  });

  it('un-escapes each segment once, a slash before a tilde', () => {
    expect(jsonPointerPath('/a~1b/c~0d/e~01f')).toEqual(['a/b', 'c~d', 'e~1f']);
  });
});
