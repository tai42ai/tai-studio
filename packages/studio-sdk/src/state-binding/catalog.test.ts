import { describe, expect, it } from 'vitest';

import type { StateBindingBase } from './binding-value';
import { findByRef, resolveNamedCall, resolveTemplateJq, type TemplateCallNaming } from './catalog';
import type { BindingTemplateOption } from './types';

const CATALOG: BindingTemplateOption[] = [
  {
    name: 'tally',
    templateJq: [
      { name: 'current', purpose: 'input', description: 'The running tally.' },
      {
        name: 'bump',
        purpose: 'update',
        description: 'Add to the tally.',
        writes: [['tally']],
      },
    ],
  },
  {
    name: 'log',
    templateJq: [
      { name: 'current', purpose: 'input', description: 'The log head.' },
      { name: 'append', purpose: 'update', writes: [['entries']] },
    ],
  },
];

describe('resolveTemplateJq', () => {
  it('offers only the chosen templates', () => {
    const resolved = resolveTemplateJq(['tally'], CATALOG);
    expect(resolved.map((entry) => entry.ref).sort()).toEqual(['bump', 'current']);
  });

  it('filters by purpose', () => {
    const inputs = resolveTemplateJq(['tally'], CATALOG, 'input');
    expect(inputs).toHaveLength(1);
    expect(inputs[0]?.ref).toBe('current');
    const updates = resolveTemplateJq(['tally'], CATALOG, 'update');
    expect(updates[0]?.ref).toBe('bump');
  });

  it('qualifies an ambiguous name across two templates and leaves a unique one bare', () => {
    const inputs = resolveTemplateJq(['tally', 'log'], CATALOG, 'input');
    // `current` is declared by both → both qualified.
    expect(inputs.map((entry) => entry.ref).sort()).toEqual(['log.current', 'tally.current']);
    const updates = resolveTemplateJq(['tally', 'log'], CATALOG, 'update');
    // `bump` and `append` are each unique → bare.
    expect(updates.map((entry) => entry.ref).sort()).toEqual(['append', 'bump']);
  });

  it('is empty when no template is chosen', () => {
    expect(resolveTemplateJq([], CATALOG)).toEqual([]);
  });
});

describe('findByRef', () => {
  it('finds a resolved entry by its reference', () => {
    const resolved = resolveTemplateJq(['tally'], CATALOG, 'update');
    expect(findByRef('bump', resolved)?.template).toBe('tally');
    expect(findByRef('missing', resolved)).toBeUndefined();
  });
});

const attach = (state: string, templates: string[]): StateBindingBase['states'][number] => ({
  state,
  templates,
  subject_expr: null,
  scope_expr: null,
  updates: [],
});

/** A host naming that qualifies a jq by its state once its template is attached on two states. */
const byState: TemplateCallNaming = (target, binding) =>
  binding.states.filter((entry) => entry.templates.includes(target.template)).length > 1
    ? `${target.state}__${target.template}__${target.name}`
    : target.name;

describe('resolveNamedCall — the inverse of a host naming, over the binding', () => {
  it('resolves a host-named call to its attached state and the row ref', () => {
    const binding = { states: [attach('counters', ['tally']), attach('notes', ['tally', 'log'])] };
    expect(resolveNamedCall('counters__tally__current', binding, CATALOG, byState)).toEqual({
      state: 'counters',
      ref: 'current',
    });
    // On `notes` both templates declare `current`, so the row ref is attachment-qualified.
    expect(resolveNamedCall('notes__tally__current', binding, CATALOG, byState)).toEqual({
      state: 'notes',
      ref: 'tally.current',
    });
    expect(resolveNamedCall('current', binding, CATALOG, byState)).toEqual({
      state: 'notes',
      ref: 'log.current',
    });
  });

  it('is null for a name the host naming does not give', () => {
    const binding = { states: [attach('counters', ['tally']), attach('notes', ['tally'])] };
    expect(resolveNamedCall('current', binding, CATALOG, byState)).toBeNull();
    // An update jq is never named as a call.
    expect(resolveNamedCall('counters__tally__bump', binding, CATALOG, byState)).toBeNull();
  });
});
