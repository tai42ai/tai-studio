/**
 * The states' schemas: a state's and a template's list row and a state's detail carry
 * whose the record is and whom it is shared with, over the closed documents; a consumers read is
 * the state's holders.
 */
import { describe, expect, it } from 'vitest';

import {
  stateConsumers,
  stateDetail,
  stateList,
  stateListItem,
  stateTemplateList,
  stateTemplateListItem,
} from './states';

const ownership = {
  owner: 'u-1',
  owner_display_name: 'Alice',
  enabled: true,
  transferred_by: 'u-2',
  transferred_at: '2026-01-02T00:00:00Z',
  visibility: 'shared',
  shared_with: ['u-3'],
};
const state = {
  name: 'profile',
  subject_kinds: ['person'],
  default_subject_kind: 'person',
  ...ownership,
};
const template = {
  name: 'notes',
  attached_to_own: 1,
  attached_to_others: 0,
  delete_refusal: 'state template notes is attached on your state(s) profile — detach yours',
  shipped_default: false,
  ...ownership,
};

describe('the ownership fields of a state and a state template', () => {
  it('stand on a state row, a state detail and a template row', () => {
    expect(stateList.parse([state])[0]).toMatchObject(ownership);
    expect(stateDetail.parse({ ...state, attachments: [] })).toMatchObject(ownership);
    expect(stateTemplateList.parse([template])[0]).toMatchObject(ownership);
  });

  it.each([
    ['private', null],
    ['shared', '*'],
    ['shared', ['u-3', 'u-4']],
  ])('take the %s sharing %j', (visibility, shared_with) => {
    expect(stateListItem.parse({ ...state, visibility, shared_with })).toMatchObject({
      visibility,
      shared_with,
    });
  });

  it.each(Object.keys(ownership))('are refused without %s', (field) => {
    const without = (row: object) =>
      Object.fromEntries(Object.entries(row).filter(([key]) => key !== field));
    expect(stateListItem.safeParse(without(state)).success).toBe(false);
    expect(stateDetail.safeParse({ ...without(state), attachments: [] }).success).toBe(false);
    expect(stateTemplateListItem.safeParse(without(template)).success).toBe(false);
  });

  it('leave the documents closed to any other field', () => {
    expect(stateListItem.safeParse({ ...state, extra: 1 }).success).toBe(false);
    expect(stateTemplateListItem.safeParse({ ...template, extra: 1 }).success).toBe(false);
  });
});

describe('stateConsumers', () => {
  it('parses a holder at its place and a count holder', () => {
    const rows = [
      {
        kind: 'report step',
        tag: 'reports',
        name: 'greeter',
        locator: { step: 'ask' },
        summary: "report 'greeter' step 'ask' binds state 'profile'",
        owned_kind: 'reports',
      },
      {
        kind: 'preset',
        tag: 'presets',
        name: 'presets',
        locator: { count: 2 },
        summary: 'preset: 2 you may not read',
        owned_kind: null,
      },
    ];
    expect(stateConsumers.parse(rows)).toEqual(rows);
  });

  it('refuses a row that carries no summary', () => {
    expect(stateConsumers.safeParse([{ kind: 'hook', tag: 'hooks', name: 'h' }]).success).toBe(
      false,
    );
  });
});
