import type { ToolSchema } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import { stringArguments } from './string-arguments';

const tool = (input: ToolSchema['input']): ToolSchema => ({
  input,
  output: null,
  description: null,
});

describe('stringArguments', () => {
  it('names the arguments that take any string, null beside it or not', () => {
    const input = {
      type: 'object',
      properties: {
        document: { type: 'string' },
        pages: { type: 'integer' },
        query: { anyOf: [{ type: 'string' }, { type: 'null' }] },
        hint: { type: ['string', 'null'] },
        link: { $ref: '#/$defs/Link' },
        either: { oneOf: [{ type: 'string' }, { type: 'integer' }] },
      },
      $defs: { Link: { type: 'string', format: 'uri' } },
    };
    expect(stringArguments(tool(input))).toEqual(['document', 'query', 'hint', 'link']);
  });

  it('leaves out an argument with fixed values, one that is only null and one that states no type', () => {
    const input = {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['fast', 'exact'] },
        version: { type: 'string', const: 'v1' },
        nothing: { anyOf: [{ type: 'null' }] },
        anything: {},
      },
    };
    expect(stringArguments(tool(input))).toEqual([]);
  });

  it('names none for a tool that takes no argument', () => {
    expect(stringArguments(tool({ type: 'object' }))).toEqual([]);
  });
});
