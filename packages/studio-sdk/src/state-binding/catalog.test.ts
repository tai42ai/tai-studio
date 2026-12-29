import { describe, expect, it } from 'vitest';

import type { StateBindingBase } from './binding-value';
import {
  findByRef,
  namedTemplates,
  resolveNamedCall,
  resolveTemplateJq,
  type TemplateCallNaming,
} from './catalog';
import type { BindingStateOption, BindingTemplateOption } from './types';

const TALLY: BindingTemplateOption = {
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
};
const LOG: BindingTemplateOption = {
  name: 'log',
  templateJq: [
    { name: 'current', purpose: 'input', description: 'The log head.' },
    { name: 'append', purpose: 'update', writes: [['entries']] },
  ],
};
const CATALOG = [TALLY, LOG];

describe('resolveTemplateJq', () => {
  it('offers the programs of every purpose', () => {
    const resolved = resolveTemplateJq([TALLY]);
    expect(resolved.map((entry) => entry.ref).sort()).toEqual(['bump', 'current']);
  });

  it('filters by purpose', () => {
    const inputs = resolveTemplateJq([TALLY], 'input');
    expect(inputs).toHaveLength(1);
    expect(inputs[0]?.ref).toBe('current');
    const updates = resolveTemplateJq([TALLY], 'update');
    expect(updates[0]?.ref).toBe('bump');
  });

  it('qualifies an ambiguous name across two templates and leaves a unique one bare', () => {
    const inputs = resolveTemplateJq(CATALOG, 'input');
    // `current` is declared by both → both qualified.
    expect(inputs.map((entry) => entry.ref).sort()).toEqual(['log.current', 'tally.current']);
    const updates = resolveTemplateJq(CATALOG, 'update');
    // `bump` and `append` are each unique → bare.
    expect(updates.map((entry) => entry.ref).sort()).toEqual(['append', 'bump']);
  });

  it('counts a name over every purpose, listing the asked one alone', () => {
    const digest: BindingTemplateOption = {
      name: 'digest',
      templateJq: [{ name: 'bump', purpose: 'input' }],
    };
    expect(resolveTemplateJq([TALLY, digest], 'update').map((entry) => entry.ref)).toEqual([
      'tally.bump',
    ]);
    expect(resolveTemplateJq([TALLY, digest], 'input').map((entry) => entry.ref)).toEqual([
      'current',
      'digest.bump',
    ]);
  });

  it('is empty over no template', () => {
    expect(resolveTemplateJq([])).toEqual([]);
  });
});

describe('findByRef', () => {
  it('finds a resolved entry by its reference', () => {
    const resolved = resolveTemplateJq([TALLY], 'update');
    expect(findByRef('bump', resolved)?.template).toBe('tally');
    expect(findByRef('missing', resolved)).toBeUndefined();
  });

  it('finds an entry by its qualified name, whichever spelling its reference has', () => {
    expect(findByRef('tally.bump', resolveTemplateJq([TALLY], 'update'))?.ref).toBe('bump');
    expect(findByRef('tally.current', resolveTemplateJq(CATALOG, 'input'))?.template).toBe('tally');
  });

  it('finds nothing by a plain name two templates bear', () => {
    expect(findByRef('current', resolveTemplateJq(CATALOG, 'input'))).toBeUndefined();
  });
});

describe('namedTemplates', () => {
  const attachedTally: BindingTemplateOption = {
    name: 'tally',
    templateJq: [{ name: 'as_attached', purpose: 'input' }],
  };
  const state: BindingStateOption = {
    name: 'counters',
    owner: 'ann',
    attachments: { status: 'ready', templates: [attachedTally] },
  };

  it('takes an attached template from its attachment, and a checked one yet to attach from the catalog', () => {
    expect(namedTemplates([], state, CATALOG)).toEqual([attachedTally]);
    expect(namedTemplates(['tally', 'log'], state, CATALOG)).toEqual([attachedTally, LOG]);
  });

  it('takes the checked templates alone while the attachments are not read', () => {
    const loading: BindingStateOption = { ...state, attachments: { status: 'loading' } };
    expect(namedTemplates(['log'], loading, CATALOG)).toEqual([LOG]);
    expect(namedTemplates(['log'], undefined, CATALOG)).toEqual([LOG]);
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
    expect(resolveNamedCall('counters__tally__current', binding, [], CATALOG, byState)).toEqual({
      state: 'counters',
      ref: 'current',
    });
    // On `notes` both templates declare `current`, so the row ref is attachment-qualified.
    expect(resolveNamedCall('notes__tally__current', binding, [], CATALOG, byState)).toEqual({
      state: 'notes',
      ref: 'tally.current',
    });
    expect(resolveNamedCall('current', binding, [], CATALOG, byState)).toEqual({
      state: 'notes',
      ref: 'log.current',
    });
  });

  it("counts the row ref over the state's attached templates", () => {
    const states: BindingStateOption[] = [
      { name: 'counters', owner: 'ann', attachments: { status: 'ready', templates: [LOG] } },
    ];
    const binding = { states: [attach('counters', ['tally'])] };
    const byTemplate: TemplateCallNaming = (target) => `${target.template}__${target.name}`;
    expect(resolveNamedCall('tally__current', binding, states, CATALOG, byTemplate)).toEqual({
      state: 'counters',
      ref: 'tally.current',
    });
    expect(resolveNamedCall('log__current', binding, states, CATALOG, byTemplate)).toEqual({
      state: 'counters',
      ref: 'log.current',
    });
  });

  it('is null for a name the host naming does not give', () => {
    const binding = { states: [attach('counters', ['tally']), attach('notes', ['tally'])] };
    expect(resolveNamedCall('current', binding, [], CATALOG, byState)).toBeNull();
    // An update jq is never named as a call.
    expect(resolveNamedCall('counters__tally__bump', binding, [], CATALOG, byState)).toBeNull();
  });
});
