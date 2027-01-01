/**
 * Schema-level tests for the single-tier preset + tool-tags contracts. Every
 * preset is store-backed and versioned, so `presetRecord` requires a numeric
 * `active_version` and carries the first-class `output_schema` and `input_schema`
 * fields; any drift from the pinned shape must throw LOUDLY rather than coerce.
 */
import { describe, expect, it } from 'vitest';

import * as schemas from './schemas';

const record = {
  owner: 'alice',
  name: 'paris_weather',
  base_tool: 'weather',
  description: 'Paris weather',
  active_version: 1,
  extensions: [],
  output_schema: null,
  input_schema: null,
  input_map: null,
  output_map: null,
  state_binding: null,
  conversions: [],
  conflicted: false,
  conflicted_reason: null,
  displaced_from: null,
  uses: [],
  used_by: [],
};

describe('presetRecord — single-tier store-backed row', () => {
  it('parses a row with a numeric active_version and null output_schema', () => {
    const parsed = schemas.presetRecord.parse(record);
    expect(parsed.active_version).toBe(1);
    expect(parsed.output_schema).toBeNull();
    expect(parsed.conflicted).toBe(false);
  });

  it('parses a row carrying an object output_schema', () => {
    const parsed = schemas.presetRecord.parse({
      ...record,
      output_schema: { type: 'object', properties: {} },
    });
    expect(parsed.output_schema).toEqual({ type: 'object', properties: {} });
  });

  it('parses a row carrying an object input_schema', () => {
    const parsed = schemas.presetRecord.parse({
      ...record,
      input_schema: { type: 'object', properties: { city: { type: 'string' } } },
    });
    expect(parsed.input_schema).toEqual({
      type: 'object',
      properties: { city: { type: 'string' } },
    });
  });

  it('parses a row with a null input_schema', () => {
    const parsed = schemas.presetRecord.parse(record);
    expect(parsed.input_schema).toBeNull();
  });

  it('throws loudly when input_schema is absent (the backend always emits it)', () => {
    const { input_schema: _omitted, ...withoutSchema } = record;
    expect(() => schemas.presetRecord.parse(withoutSchema)).toThrow();
  });

  it('parses a combo carrying a {name, config} element (config-bearing extension)', () => {
    const parsed = schemas.presetRecord.parse({
      ...record,
      extensions: [['chain', { name: 'ask_external', config: { verifier: 'hmac' } }]],
    });
    expect(parsed.extensions[0]?.[1]).toEqual({
      name: 'ask_external',
      config: { verifier: 'hmac' },
    });
  });

  it('throws loudly on a null active_version (single-tier is always versioned)', () => {
    expect(() => schemas.presetRecord.parse({ ...record, active_version: null })).toThrow();
  });

  it('throws loudly when a required flag is missing (no silent default)', () => {
    const { conflicted: _omitted, ...withoutConflicted } = record;
    expect(() => schemas.presetRecord.parse(withoutConflicted)).toThrow();
  });

  it('throws loudly when output_schema is absent (the backend always emits it)', () => {
    const { output_schema: _omitted, ...withoutSchema } = record;
    expect(() => schemas.presetRecord.parse(withoutSchema)).toThrow();
  });

  it('parses a displaced row carrying its conflicted_reason and the name it lost', () => {
    const parsed = schemas.presetRecord.parse({
      ...record,
      name: 'paris_weather~1',
      conflicted: true,
      conflicted_reason: "its name 'paris_weather' is taken",
      displaced_from: 'paris_weather',
    });
    expect(parsed.conflicted_reason).toBe("its name 'paris_weather' is taken");
    expect(parsed.displaced_from).toBe('paris_weather');
  });

  it('throws loudly when displaced_from is absent (the backend always emits it)', () => {
    const { displaced_from: _omitted, ...withoutDisplaced } = record;
    expect(() => schemas.presetRecord.parse(withoutDisplaced)).toThrow();
  });

  it('throws loudly when conflicted_reason is absent (the backend always emits it)', () => {
    const { conflicted_reason: _omitted, ...withoutReason } = record;
    expect(() => schemas.presetRecord.parse(withoutReason)).toThrow();
  });

  it('throws loudly when extensions is a flat string list, not a combos list', () => {
    expect(() => schemas.presetRecord.parse({ ...record, extensions: ['chain'] })).toThrow();
  });

  it('parses the sorted uses / used_by cross-reference lists', () => {
    const parsed = schemas.presetRecord.parse({
      ...record,
      uses: ['paris_weather'],
      used_by: ['berlin_weather', 'london_weather'],
    });
    expect(parsed.uses).toEqual(['paris_weather']);
    expect(parsed.used_by).toEqual(['berlin_weather', 'london_weather']);
  });

  it('throws loudly when uses is absent (the backend always emits it)', () => {
    const { uses: _omitted, ...withoutUses } = record;
    expect(() => schemas.presetRecord.parse(withoutUses)).toThrow();
  });

  it('throws loudly when used_by is absent (the backend always emits it)', () => {
    const { used_by: _omitted, ...withoutUsedBy } = record;
    expect(() => schemas.presetRecord.parse(withoutUsedBy)).toThrow();
  });
});

describe('presetVersion — immutable version row', () => {
  const version = {
    version: 2,
    body: {
      base_tool: 'weather',
      description: 'Paris weather',
      fixed_kwargs: { units: 'imperial' },
      extensions: [],
      output_schema: null,
      input_schema: null,
      input_map: null,
      output_map: null,
    },
    tags: [],
    created_at: '2024-01-01T00:00:03+00:00',
    is_current: true,
  };

  it('parses a version carrying its full body', () => {
    const parsed = schemas.presetVersion.parse(version);
    expect(parsed.body.fixed_kwargs).toEqual({ units: 'imperial' });
    expect(parsed.body.output_schema).toBeNull();
    expect(parsed.body.input_schema).toBeNull();
    expect(parsed.is_current).toBe(true);
  });

  it('parses a version whose body carries an object input_schema', () => {
    const parsed = schemas.presetVersion.parse({
      ...version,
      body: { ...version.body, input_schema: { type: 'object', properties: {} } },
    });
    expect(parsed.body.input_schema).toEqual({ type: 'object', properties: {} });
  });

  it('throws loudly when the body drops a required field', () => {
    const { base_tool: _dropped, ...brokenBody } = version.body;
    expect(() => schemas.presetVersion.parse({ ...version, body: brokenBody })).toThrow();
  });

  it('defaults input_schema to null when the body omits it (the contract field carries a default)', () => {
    const { input_schema: _dropped, ...body } = version.body;
    expect(schemas.presetVersion.parse({ ...version, body }).body.input_schema).toBeNull();
  });
});

describe('toolTags — additive per-tool native surface', () => {
  it('parses an array of {name, owner, description, tags, badges, hidden} entries', () => {
    const parsed = schemas.toolTags.parse([
      {
        name: 'echo',
        description: null,
        tags: [],
        badges: [],
        hidden: false,
        owner: null,
        schedulable: false,
      },
      {
        name: 'acme_probe',
        description: 'Probes an endpoint',
        tags: ['acme'],
        badges: ['network'],
        hidden: true,
        owner: 'alice',
        schedulable: false,
      },
    ]);
    expect(parsed.map((row) => row.owner)).toEqual([null, 'alice']);
    expect(parsed[1]?.tags).toEqual(['acme']);
    expect(parsed[1]?.badges).toEqual(['network']);
    expect(parsed[1]?.hidden).toBe(true);
    expect(parsed[0]?.description).toBeNull();
    expect(parsed[1]?.description).toBe('Probes an endpoint');
  });

  it('throws loudly on a non-string tag (no coercion)', () => {
    expect(() =>
      schemas.toolTags.parse([
        {
          name: 'echo',
          description: null,
          tags: [1],
          badges: [],
          hidden: false,
          owner: null,
          schedulable: false,
        },
      ]),
    ).toThrow();
  });

  it('throws loudly on a non-string badge (no coercion)', () => {
    expect(() =>
      schemas.toolTags.parse([
        {
          name: 'echo',
          description: null,
          tags: [],
          badges: [2],
          hidden: false,
          owner: null,
          schedulable: false,
        },
      ]),
    ).toThrow();
  });

  it('throws loudly when the declared-visibility flag is absent (no silent default)', () => {
    expect(() =>
      schemas.toolTags.parse([
        { name: 'echo', description: null, tags: [], badges: [], owner: null, schedulable: false },
      ]),
    ).toThrow();
  });

  it('throws loudly when the owner is absent (an unread owner is never an unowned tool)', () => {
    expect(() =>
      schemas.toolTags.parse([
        {
          name: 'echo',
          description: null,
          tags: [],
          badges: [],
          hidden: false,
          schedulable: false,
        },
      ]),
    ).toThrow();
  });

  it('throws loudly when the declared badges are absent (no silent default)', () => {
    expect(() =>
      schemas.toolTags.parse([
        {
          name: 'echo',
          description: null,
          tags: [],
          hidden: false,
          owner: null,
          schedulable: false,
        },
      ]),
    ).toThrow();
  });

  it('throws loudly when the declared description is absent (no silent default)', () => {
    expect(() =>
      schemas.toolTags.parse([
        { name: 'echo', tags: [], badges: [], hidden: false, owner: null, schedulable: false },
      ]),
    ).toThrow();
  });

  it('throws loudly on a non-string description (no coercion)', () => {
    expect(() =>
      schemas.toolTags.parse([
        {
          name: 'echo',
          description: 3,
          tags: [],
          badges: [],
          hidden: false,
          owner: null,
          schedulable: false,
        },
      ]),
    ).toThrow();
  });
});

describe('holdersPreview — rename and delete preflight', () => {
  const holder = {
    kind: 'preset',
    tag: 'presets',
    name: 'nightly',
    locator: { preset: 'nightly' },
    summary: 'base of preset nightly',
    owned_kind: null,
  };

  it('parses an action plus its holder list', () => {
    const parsed = schemas.holdersPreview.parse({ action: 'rename', holders: [holder] });
    expect(parsed.holders).toEqual([holder]);
  });

  it('defaults an absent holder locator to an empty map', () => {
    const parsed = schemas.holdersPreview.parse({
      action: 'delete',
      holders: [{ kind: 'preset', tag: 'presets', name: 'nightly', summary: 'base' }],
    });
    expect(parsed.holders[0]?.locator).toEqual({});
  });

  it('throws loudly when a holder carries no summary', () => {
    expect(() =>
      schemas.holdersPreview.parse({
        action: 'delete',
        holders: [{ kind: 'preset', tag: 'presets', name: 'nightly', locator: {} }],
      }),
    ).toThrow();
  });

  it('throws loudly when a holder carries no tag', () => {
    expect(() =>
      schemas.holdersPreview.parse({
        action: 'delete',
        holders: [{ kind: 'preset', name: 'nightly', locator: {}, summary: 'base' }],
      }),
    ).toThrow();
  });
});

describe('presetValidation — dry-run verdict', () => {
  it('parses a clean verdict (valid, no error)', () => {
    const parsed = schemas.presetValidation.parse({ valid: true, error: null });
    expect(parsed.valid).toBe(true);
    expect(parsed.error).toBeNull();
  });

  it('parses an invalid verdict carrying the server message', () => {
    const parsed = schemas.presetValidation.parse({ valid: false, error: 'base tool missing' });
    expect(parsed.error).toBe('base tool missing');
  });

  it('throws loudly when valid is absent (no silent default)', () => {
    expect(() => schemas.presetValidation.parse({ error: null })).toThrow();
  });
});

describe('presetVersionTags — re-annotated version', () => {
  it('parses the identity plus the new tag list', () => {
    const parsed = schemas.presetVersionTags.parse({
      name: 'weather',
      version: 2,
      tags: ['stable'],
    });
    expect(parsed).toEqual({ name: 'weather', version: 2, tags: ['stable'] });
  });

  it('throws loudly on a non-string tag (no coercion)', () => {
    expect(() =>
      schemas.presetVersionTags.parse({ name: 'weather', version: 2, tags: [1] }),
    ).toThrow();
  });
});
