import { describe, expect, it } from 'vitest';

import { isRefusedBeforeWriting } from './config-write-refusal';
import { ApiError } from './errors';

const RELOADING = 'reloading — the server is applying a config reload; retry shortly';

/** A `503` whose body is `{ error, ...mark }`. */
function unavailable(mark: Readonly<Record<string, unknown>>, code?: string): ApiError {
  return new ApiError(RELOADING, 503, code, undefined, { error: RELOADING, ...mark });
}

describe('isRefusedBeforeWriting', () => {
  it.each([
    ['the reload gate (503)', unavailable({ reloading: true })],
    ['a leaving worker (503)', unavailable({ leaving: 'recycle' })],
    ['an MCP server still starting (503)', unavailable({}, 'mcp-server-starting')],
    ['an MCP server not loaded (503)', unavailable({}, 'mcp-server-not-loaded')],
    ['a request that cannot be applied (400)', new ApiError('refused', 400)],
    ['an access the session does not have (403)', new ApiError('refused', 403)],
    ['a tool selection still held (409)', new ApiError('refused', 409)],
  ])('reads %s as a refusal', (_refusal, error) => {
    expect(isRefusedBeforeWriting(error)).toBe(true);
  });

  it.each([
    ['a 503 without a mark', unavailable({})],
    ['a landed change with its completion owed (503)', unavailable({ completion_owed: true })],
    ['a failed reload (500)', new ApiError('Internal Server Error', 500)],
    ['a gateway (502)', new ApiError('bad gateway', 502)],
    ['a lost connection', new TypeError('Failed to fetch')],
  ])('reads %s as a write that may stand', (_failure, error) => {
    expect(isRefusedBeforeWriting(error)).toBe(false);
  });
});
