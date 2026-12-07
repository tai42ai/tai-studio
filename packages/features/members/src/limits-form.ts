/**
 * The "Limits…" dialog's form: the five per-person settings as the dialog edits them,
 * their drafts read from a person's override, the write that sends only what the
 * administrator changed, and which rows a refused save's text sits under.
 */
import type { NetworkReach, PersonLimits, PersonLimitsOverride } from '@tai42/api-client';

/** The five settings, in the dialog's row order. */
export type LimitMember = keyof PersonLimitsOverride;

export const LIMIT_MEMBERS: readonly LimitMember[] = [
  'max_open_sessions',
  'max_agents',
  'max_lifetime_seconds',
  'idle_shutdown_seconds',
  'network_reach',
];

/** The "Longest session" field's two parts. */
export interface DurationDraft {
  readonly days: string;
  readonly hours: string;
}

/** What the dialog's controls hold: a blank text or an empty reach is the deployment default. */
export interface LimitsDraft {
  readonly max_open_sessions: string;
  readonly max_agents: string;
  readonly max_lifetime_seconds: DurationDraft;
  readonly idle_shutdown_seconds: string;
  readonly network_reach: NetworkReach | '';
}

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const HOURS_PER_DAY = 24;

/** Whole days and the hours left over; a lifetime of no whole hours keeps its seconds as fractional hours. */
function durationDraft(seconds: number | null): DurationDraft {
  if (seconds === null) return { days: '', hours: '' };
  const hours = seconds / SECONDS_PER_HOUR;
  const days = Math.floor(hours / HOURS_PER_DAY);
  return { days: String(days), hours: String(hours - days * HOURS_PER_DAY) };
}

const countDraft = (value: number | null): string => (value === null ? '' : String(value));

export function draftOf(override: PersonLimitsOverride): LimitsDraft {
  return {
    max_open_sessions: countDraft(override.max_open_sessions),
    max_agents: countDraft(override.max_agents),
    max_lifetime_seconds: durationDraft(override.max_lifetime_seconds),
    idle_shutdown_seconds:
      override.idle_shutdown_seconds === null
        ? ''
        : String(override.idle_shutdown_seconds / SECONDS_PER_MINUTE),
    network_reach: override.network_reach ?? '',
  };
}

/** The dialog's blank draft of a member: what "Use default" leaves. */
export const DEFAULT_DRAFT: LimitsDraft = draftOf({
  max_open_sessions: null,
  max_agents: null,
  max_lifetime_seconds: null,
  idle_shutdown_seconds: null,
  network_reach: null,
});

/** A typed number as the wire's integer; a blank is `null`, anything else is sent as typed for the server to judge. */
function typedNumber(text: string, unit: number): number | null {
  if (text.trim() === '') return null;
  return Math.round(Number(text) * unit);
}

function lifetimeSeconds({ days, hours }: DurationDraft): number | null {
  if (days.trim() === '' && hours.trim() === '') return null;
  const total =
    Number(days.trim() === '' ? 0 : days) * HOURS_PER_DAY + Number(hours.trim() === '' ? 0 : hours);
  return Math.round(total * SECONDS_PER_HOUR);
}

export function overrideOf(draft: LimitsDraft): PersonLimitsOverride {
  return {
    max_open_sessions: typedNumber(draft.max_open_sessions, 1),
    max_agents: typedNumber(draft.max_agents, 1),
    max_lifetime_seconds: lifetimeSeconds(draft.max_lifetime_seconds),
    idle_shutdown_seconds: typedNumber(draft.idle_shutdown_seconds, SECONDS_PER_MINUTE),
    network_reach: draft.network_reach === '' ? null : draft.network_reach,
  };
}

/**
 * The save's body: the members whose value the administrator changed, each set or
 * `null` (back to the default); an untouched member is absent and stays as stored.
 */
export function changedMembers(
  stored: PersonLimitsOverride,
  draft: LimitsDraft,
): Partial<PersonLimitsOverride> {
  const next = overrideOf(draft);
  const patch: Partial<Record<LimitMember, unknown>> = {};
  for (const member of LIMIT_MEMBERS) {
    if (next[member] !== stored[member]) patch[member] = next[member];
  }
  return patch as Partial<PersonLimitsOverride>;
}

/** The members a refused save's text names; a text that names none sits under every row. */
export function membersNamedBy(text: string): readonly LimitMember[] {
  const named = LIMIT_MEMBERS.filter((member) => text.includes(member));
  return named.length === 0 ? LIMIT_MEMBERS : named;
}

/** "Internet" and "Platform tools only", the network reach's two words. */
export const NETWORK_LABEL: Record<NetworkReach, string> = {
  open: 'Internet',
  'tools-only': 'Platform tools only',
};

function durationText(seconds: number): string {
  const { days, hours } = durationDraft(seconds);
  const parts = [
    days === '0' ? '' : `${days} ${days === '1' ? 'day' : 'days'}`,
    hours === '0' ? '' : `${hours} ${hours === '1' ? 'hour' : 'hours'}`,
  ].filter((part) => part !== '');
  return parts.length === 0 ? '0 hours' : parts.join(' ');
}

/**
 * Each row's placeholder: "Default: <value>", the value in effect where the person
 * holds no override of that member — the deployment default; a member the person
 * overrides reads its default from nothing the server answers, so its placeholder is
 * "Default" alone.
 */
export function defaultPlaceholders(limits: PersonLimits): Record<LimitMember, string> {
  const { override, effective } = limits;
  const text: Record<LimitMember, string> = {
    max_open_sessions: String(effective.max_open_sessions),
    max_agents: String(effective.max_agents),
    max_lifetime_seconds: durationText(effective.max_lifetime_seconds),
    idle_shutdown_seconds: `${String(effective.idle_shutdown_seconds / SECONDS_PER_MINUTE)} min`,
    network_reach: NETWORK_LABEL[effective.network_reach],
  };
  const out = {} as Record<LimitMember, string>;
  for (const member of LIMIT_MEMBERS) {
    out[member] = override[member] === null ? `Default: ${text[member]}` : 'Default';
  }
  return out;
}
