import { describe, expect, it } from 'vitest';

import { createApiClient } from './index';

const fanout = { mode: 'local' };
const saved = {
  version: 3,
  body: {
    base_tool: 'weather',
    description: 'Paris weather',
    fixed_kwargs: {},
    extensions: [],
    output_schema: null,
    input_schema: null,
    input_map: null,
    output_map: null,
  },
  tags: [],
  created_at: 'now',
  is_current: true,
  fanout,
};

function answering(data: unknown) {
  return createApiClient({
    getToken: () => 'k',
    fetch: () =>
      Promise.resolve(
        new Response(JSON.stringify({ data }), {
          headers: { 'content-type': 'application/json' },
        }),
      ),
  });
}

describe('the notes of a version change', () => {
  it('are read from the answer of a save', async () => {
    const answer = await answering({ ...saved, notes: ['first line'] }).savePresetVersion('p', {});
    expect(answer.notes).toEqual(['first line']);
  });

  it('are read from the answer of a rollback', async () => {
    const answer = await answering({
      name: 'p',
      active_version: 1,
      fanout,
      notes: ['first line'],
    }).rollbackPreset('p', 1);
    expect(answer.notes).toEqual(['first line']);
  });
});
