import type { PersonLimits } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import {
  changedMembers,
  DEFAULT_DRAFT,
  defaultPlaceholders,
  draftOf,
  membersNamedBy,
} from './limits-form';

const NONE = {
  max_open_sessions: null,
  max_agents: null,
  max_lifetime_seconds: null,
  idle_shutdown_seconds: null,
  network_reach: null,
  environment_reach: null,
  disk_class: null,
} as const;

const DEFAULTS = {
  max_open_sessions: 5,
  max_agents: 20,
  max_lifetime_seconds: 86400 + 7200,
  idle_shutdown_seconds: 600,
  network_reach: 'open',
  environment_reach: 'custom',
  disk_class: null,
} as const;

describe('the limits form', () => {
  it('reads an override as the dialog shows it: days and hours, minutes', () => {
    const draft = draftOf({
      ...NONE,
      max_lifetime_seconds: 2 * 86400 + 3 * 3600,
      idle_shutdown_seconds: 900,
    });
    expect(draft.max_lifetime_seconds).toEqual({ days: '2', hours: '3' });
    expect(draft.idle_shutdown_seconds).toBe('15');
    expect(draft.max_agents).toBe('');
  });

  it('sends only the members the administrator changed, a cleared one as null', () => {
    const stored = { ...NONE, max_agents: 30, network_reach: 'tools-only' as const };
    const draft = {
      ...draftOf(stored),
      max_open_sessions: '8',
      network_reach: DEFAULT_DRAFT.network_reach,
    };
    expect(changedMembers(stored, draft)).toEqual({ max_open_sessions: 8, network_reach: null });
  });

  it('converts the lifetime and the idle shutdown to seconds', () => {
    const draft = {
      ...DEFAULT_DRAFT,
      max_lifetime_seconds: { days: '1', hours: '6' },
      idle_shutdown_seconds: '10',
    };
    expect(changedMembers(NONE, draft)).toEqual({
      max_lifetime_seconds: 30 * 3600,
      idle_shutdown_seconds: 600,
    });
  });

  it('reads a blank days or hours box of the longest session as none of that unit', () => {
    const hoursOnly = {
      ...DEFAULT_DRAFT,
      max_lifetime_seconds: { days: '', hours: '5' },
    };
    const daysOnly = {
      ...DEFAULT_DRAFT,
      max_lifetime_seconds: { days: '3', hours: ' ' },
    };
    expect(changedMembers(NONE, hoursOnly)).toEqual({ max_lifetime_seconds: 5 * 3600 });
    expect(changedMembers(NONE, daysOnly)).toEqual({ max_lifetime_seconds: 3 * 86400 });
  });

  it('names the rows a refusal names, and none where its text names none', () => {
    expect(membersNamedBy('idle_shutdown_seconds cannot exceed max_lifetime_seconds')).toEqual([
      'max_lifetime_seconds',
      'idle_shutdown_seconds',
    ]);
    expect(membersNamedBy('network_reach must be open or tools-only')).toEqual(['network_reach']);
    expect(membersNamedBy('environment_reach must be base or custom')).toEqual([
      'environment_reach',
    ]);
    expect(membersNamedBy('disk_class must be a non-empty string')).toEqual(['disk_class']);
    expect(membersNamedBy('the store is down')).toEqual([]);
  });

  it('shows each deployment default from the read, on an overridden row too', () => {
    const limits: PersonLimits = {
      person: 'm-1',
      override: { ...NONE, max_agents: 30 },
      defaults: DEFAULTS,
      effective: { ...DEFAULTS, max_agents: 30 },
    };
    expect(defaultPlaceholders(limits)).toEqual({
      max_open_sessions: 'Default: 5',
      max_agents: 'Default: 20',
      max_lifetime_seconds: 'Default: 1 day 2 hours',
      idle_shutdown_seconds: 'Default: 10 min',
      network_reach: 'Default: Internet',
      environment_reach: 'Default: Packages and images',
      disk_class: "Default: the provider's own",
    });
  });

  it("shows the deployment's disk class where it names one", () => {
    const defaults = { ...DEFAULTS, disk_class: 'standard-disk' };
    expect(
      defaultPlaceholders({ person: 'm-1', override: NONE, defaults, effective: defaults })
        .disk_class,
    ).toBe('Default: standard-disk');
  });

  it('reads a stored environment reach and disk class, blank where unset', () => {
    expect(draftOf({ ...NONE, environment_reach: 'base', disk_class: 'fast-disk' })).toMatchObject({
      environment_reach: 'base',
      disk_class: 'fast-disk',
    });
    expect(draftOf(NONE)).toMatchObject({ environment_reach: '', disk_class: '' });
  });

  it('sends a picked environment reach, a typed disk class trimmed, and a blank one as null', () => {
    const stored = { ...NONE, disk_class: 'fast-disk' };
    expect(
      changedMembers(NONE, {
        ...DEFAULT_DRAFT,
        environment_reach: 'base',
        disk_class: ' fast-disk ',
      }),
    ).toEqual({ environment_reach: 'base', disk_class: 'fast-disk' });
    expect(changedMembers(stored, { ...draftOf(stored), disk_class: '  ' })).toEqual({
      disk_class: null,
    });
    expect(changedMembers(stored, { ...draftOf(stored), disk_class: ' fast-disk' })).toEqual({});
  });

  it('writes a default longest session in whole days alone, hours alone, or zero hours', () => {
    const placeholderOf = (seconds: number): string =>
      defaultPlaceholders({
        person: 'm-1',
        override: NONE,
        defaults: { ...DEFAULTS, max_lifetime_seconds: seconds },
        effective: { ...DEFAULTS, max_lifetime_seconds: seconds },
      }).max_lifetime_seconds;
    expect(placeholderOf(86400)).toBe('Default: 1 day');
    expect(placeholderOf(3 * 86400)).toBe('Default: 3 days');
    expect(placeholderOf(3600)).toBe('Default: 1 hour');
    expect(placeholderOf(0)).toBe('Default: 0 hours');
  });
});
