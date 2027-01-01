import { describe, expect, it } from 'vitest';

import { draftChanged, settingsBody, settingsDraft } from './publication-settings-form';
import { publication } from './test-utils';

const STORED = settingsDraft(publication());

describe('settingsDraft', () => {
  it('reads what is unset as the empty choices', () => {
    expect(STORED).toEqual({
      domain: '',
      target: '',
      sandboxProfile: null,
      tools: [],
      runsAs: '',
    });
  });

  it("reads the owner's own id and nothing as the owner's account, and a key as itself", () => {
    const runsAsOf = (runs_as: string | null) => settingsDraft(publication({ runs_as })).runsAs;
    expect([runsAsOf('u-alice'), runsAsOf(null), runsAsOf('k-reports')]).toEqual([
      '',
      '',
      'k-reports',
    ]);
  });
});

describe('draftChanged', () => {
  it('compares by value', () => {
    expect(draftChanged({ ...STORED, tools: [] }, STORED)).toBe(false);
    expect(draftChanged({ ...STORED, tools: ['echo'] }, STORED)).toBe(true);
  });
});

describe('settingsBody', () => {
  const DRAFT = {
    domain: ' docs.example.org ',
    target: ' main ',
    sandboxProfile: 'small',
    tools: ['echo'],
    runsAs: 'k-reports',
  };

  it('sends the settings of files: neither a target nor a sandbox profile', () => {
    expect(settingsBody(DRAFT, 'files', true)).toEqual({
      domain: 'docs.example.org',
      tools: ['echo'],
      runs_as: 'k-reports',
    });
  });

  it("sends an app's sandbox profile", () => {
    expect(settingsBody(DRAFT, 'app', false)).toEqual({
      domain: 'docs.example.org',
      tools: ['echo'],
      sandbox_profile: 'small',
    });
  });

  it("sends a page kind's target", () => {
    expect(settingsBody(DRAFT, 'chat', false)).toEqual({
      domain: 'docs.example.org',
      tools: ['echo'],
      target: 'main',
    });
  });

  it('clears what was emptied: no domain, the default profile, the own account', () => {
    expect(settingsBody(STORED, 'app', true)).toEqual({
      domain: null,
      tools: [],
      sandbox_profile: null,
      runs_as: null,
    });
  });
});
