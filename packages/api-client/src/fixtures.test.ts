/**
 * Fixtures guard + zod-validation.
 *
 * GUARD: the capture set must REFUSE every secret-bearing endpoint. env-config and
 * the connection endpoints are excluded outright; adding one to the capture set must
 * fail `assertCaptureSetSafe` — the regression this pins against is a live secret
 * committed into the PUBLIC fixtures.
 *
 * ZOD: every captured fixture (captured from the live e2e boot skeleton by
 * `pnpm fixtures:refresh`) must validate against the api-client schema that consumes
 * that endpoint — so a skeleton response-shape drift is caught in CI.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import type { ZodType } from 'zod';

import {
  assertCaptureSetSafe,
  EXCLUDED_FROM_CAPTURE,
  FIXTURE_ENDPOINTS,
  isExcluded,
} from '../fixtures/contract.mjs';
import * as schemas from './schemas';

const fixturesDir = resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures');

describe('fixtures capture guard', () => {
  it('excludes env-config and every connection endpoint outright', () => {
    expect(EXCLUDED_FROM_CAPTURE).toContain('/api/config/env');
    expect(isExcluded('/api/config/env')).toBe(true);
    expect(isExcluded('/api/connections')).toBe(true);
    expect(isExcluded('/api/connections/connectors')).toBe(true);
    expect(isExcluded('/api/connections/abc')).toBe(true);
  });

  it('excludes the runs index, whose turn rows carry tool results', () => {
    expect(isExcluded('/api/runs')).toBe(true);
    expect(() => {
      assertCaptureSetSafe([
        ...FIXTURE_ENDPOINTS,
        { name: 'runs', path: '/api/runs', schema: 'runsPage' },
      ]);
    }).toThrow(/EXCLUDED/);
  });

  it('captures the sessions, limits, doors, agents and agent kinds reads', () => {
    expect(FIXTURE_ENDPOINTS.map((endpoint) => endpoint.path)).toEqual(
      expect.arrayContaining([
        '/api/sessions',
        '/api/me/limits',
        '/api/doors',
        '/api/agents',
        '/api/agent-kinds',
      ]),
    );
  });

  it('never captures an excluded endpoint (the current capture set is safe)', () => {
    for (const endpoint of FIXTURE_ENDPOINTS) {
      expect(isExcluded(endpoint.path)).toBe(false);
    }
    expect(() => {
      assertCaptureSetSafe();
    }).not.toThrow();
  });

  it('FAILS loudly if a secret-bearing endpoint is added to the capture set', () => {
    // Simulate the regression: adding env-config (a live secret) to the capture set.
    const poisoned = [
      ...FIXTURE_ENDPOINTS,
      { name: 'env', path: '/api/config/env', schema: 'envConfig' },
    ];
    expect(() => {
      assertCaptureSetSafe(poisoned);
    }).toThrow(/EXCLUDED/);

    // And a connection endpoint (excluded outright).
    const poisonedConnector = [
      ...FIXTURE_ENDPOINTS,
      { name: 'connectors', path: '/api/connections/connectors', schema: 'connectors' },
    ];
    expect(() => {
      assertCaptureSetSafe(poisonedConnector);
    }).toThrow(/EXCLUDED/);
  });
});

describe('captured fixtures validate against their zod schemas', () => {
  const schemaMap = schemas as unknown as Record<string, ZodType>;

  for (const endpoint of FIXTURE_ENDPOINTS) {
    it(`${endpoint.name} validates with schemas.${endpoint.schema}`, () => {
      const schema = schemaMap[endpoint.schema];
      if (schema === undefined) throw new Error(`schema ${endpoint.schema} does not exist`);
      const raw: unknown = JSON.parse(
        readFileSync(resolve(fixturesDir, `${endpoint.name}.json`), 'utf8'),
      );
      const result = schema.safeParse(raw);
      if (!result.success) {
        throw new Error(
          `fixture ${endpoint.name}.json failed ${endpoint.schema}: ${result.error.message}`,
        );
      }
    });
  }
});

describe('the skeleton span shape', () => {
  it('a span exactly as the skeleton maps it parses with runSpan', () => {
    const span = {
      id: 'span_1',
      parentId: null,
      traceId: 'trace_1',
      name: 'lookup',
      kind: 'TOOL',
      level: 'DEFAULT',
      statusMessage: null,
      start: '2026-07-05T11:58:03Z',
      end: '2026-07-05T11:58:04Z',
      model: null,
      inputTokens: null,
      outputTokens: null,
      totalTokens: null,
      metadata: { 'tai42.step_role': 'sub_step' },
      input: { q: 1 },
      output: { a: 2 },
    };
    const result = schemas.runSpan.safeParse(span);
    expect(result.success, result.error?.message).toBe(true);
  });
});
