/**
 * The segments of an RFC 6901 JSON pointer (`/mcp/0/config`), a URI fragment's too
 * (`#/$defs/Name`), each un-escaped: `~1` is `/`, `~0` is `~`.
 */
export function jsonPointerPath(pointer: string): string[] {
  return pointer
    .split('/')
    .slice(1)
    .map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'));
}
