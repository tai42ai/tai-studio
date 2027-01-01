import type { PersonLimits } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_DRAFT,
  defaultPlaceholders,
  draftOf,
  editedMembers,
  membersNamedBy,
} from './limits-form';

const NONE = {
  max_open_sessions: null,
  max_agents: null,
  max_lifetime_seconds: null,
  network_reach: null,
  environment_reach: null,
  share_with_everyone: null,
  max_publications: null,
  max_apps: null,
  max_publication_version_bytes: null,
  publish_not_live: null,
} as const;

const DEFAULTS = {
  max_open_sessions: 5,
  max_agents: 20,
  max_lifetime_seconds: 86400 + 7200,
  network_reach: 'open',
  environment_reach: 'custom',
  share_with_everyone: true,
  max_publications: 20,
  max_apps: 5,
  max_publication_version_bytes: 268435456,
  publish_not_live: false,
} as const;

describe('the limits form', () => {
  it('reads an override as the dialog shows it: days and hours', () => {
    const draft = draftOf({
      ...NONE,
      max_lifetime_seconds: 2 * 86400 + 3 * 3600,
    });
    expect(draft.max_lifetime_seconds).toEqual({ days: '2', hours: '3' });
    expect(draft.max_agents).toBe('');
  });

  it('sends only the members the administrator changed, a cleared one as null', () => {
    expect(
      editedMembers({ max_open_sessions: '8', network_reach: DEFAULT_DRAFT.network_reach }),
    ).toEqual({ max_open_sessions: 8, network_reach: null });
    expect(editedMembers({})).toEqual({});
  });

  it('converts the lifetime to seconds', () => {
    expect(
      editedMembers({
        max_lifetime_seconds: { days: '1', hours: '6' },
      }),
    ).toEqual({
      max_lifetime_seconds: 30 * 3600,
    });
  });

  it('reads a blank days or hours box of the longest session as none of that unit', () => {
    expect(editedMembers({ max_lifetime_seconds: { days: '', hours: '5' } })).toEqual({
      max_lifetime_seconds: 5 * 3600,
    });
    expect(editedMembers({ max_lifetime_seconds: { days: '3', hours: ' ' } })).toEqual({
      max_lifetime_seconds: 3 * 86400,
    });
  });

  it('names the rows a refusal names, and none where its text names none', () => {
    expect(membersNamedBy('max_lifetime_seconds must be a positive integer')).toEqual([
      'max_lifetime_seconds',
    ]);
    expect(membersNamedBy('network_reach must be open or tools-only')).toEqual(['network_reach']);
    expect(membersNamedBy('environment_reach must be base or custom')).toEqual([
      'environment_reach',
    ]);
    expect(membersNamedBy('share_with_everyone must be true or false')).toEqual([
      'share_with_everyone',
    ]);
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
      network_reach: 'Default: Internet',
      environment_reach: 'Default: Packages and images',
      share_with_everyone: 'Default: on',
      max_publications: 'Default: 20',
      max_apps: 'Default: 5',
      max_publication_version_bytes: 'Default: 256 MiB',
      publish_not_live: 'Default: off',
    });
  });

  it('shows the largest version in MiB and sends it in bytes', () => {
    expect(draftOf({ ...NONE, max_publication_version_bytes: 134217728 })).toMatchObject({
      max_publication_version_bytes: '128',
    });
    expect(editedMembers({ max_publication_version_bytes: '128' })).toEqual({
      max_publication_version_bytes: 134217728,
    });
    expect(editedMembers({ max_publication_version_bytes: '' })).toEqual({
      max_publication_version_bytes: null,
    });
  });

  it.each([1, 1500000, 268435455])(
    'sends a stored largest version of %i bytes back as it was',
    (bytes) => {
      const draft = draftOf({ ...NONE, max_publication_version_bytes: bytes });
      expect(
        editedMembers({ max_publication_version_bytes: draft.max_publication_version_bytes }),
      ).toEqual({ max_publication_version_bytes: bytes });
    },
  );

  it('sends the publication and app counts and the not-live switch as set', () => {
    expect(editedMembers({ max_publications: '8', max_apps: '2', publish_not_live: true })).toEqual(
      { max_publications: 8, max_apps: 2, publish_not_live: true },
    );
  });

  it('reads a stored environment reach, blank where unset', () => {
    expect(draftOf({ ...NONE, environment_reach: 'base' })).toMatchObject({
      environment_reach: 'base',
    });
    expect(draftOf(NONE)).toMatchObject({ environment_reach: '' });
  });

  it('sends a picked environment reach alone', () => {
    expect(editedMembers({ environment_reach: 'base' })).toEqual({
      environment_reach: 'base',
    });
  });

  it('sends the share switch as set, off included, and as null back at its default', () => {
    expect(draftOf({ ...NONE, share_with_everyone: false }).share_with_everyone).toBe(false);
    expect(editedMembers({ share_with_everyone: false })).toEqual({ share_with_everyone: false });
    expect(editedMembers({ share_with_everyone: DEFAULT_DRAFT.share_with_everyone })).toEqual({
      share_with_everyone: null,
    });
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
