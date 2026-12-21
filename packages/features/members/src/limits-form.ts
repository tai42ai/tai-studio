/**
 * The "Limits…" dialog's form: the seven per-person settings as the dialog edits them,
 * their drafts read from a person's override, the write that sends only what the
 * administrator changed, and which rows a refused save's text sits under.
 */
import type {
  EnvironmentReach,
  NetworkReach,
  PersonLimits,
  PersonLimitsOverride,
} from '@tai42/api-client';

/** The seven settings, in the dialog's row order. */
export type LimitMember = keyof PersonLimitsOverride;

export const LIMIT_MEMBERS: readonly LimitMember[] = [
  'max_open_sessions',
  'max_agents',
  'max_lifetime_seconds',
  'idle_shutdown_seconds',
  'network_reach',
  'environment_reach',
  'disk_class',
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
  readonly environment_reach: EnvironmentReach | '';
  readonly disk_class: string;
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
    environment_reach: override.environment_reach ?? '',
    disk_class: override.disk_class ?? '',
  };
}

/** The dialog's blank draft of a member: what "Use default" leaves. */
export const DEFAULT_DRAFT: LimitsDraft = draftOf({
  max_open_sessions: null,
  max_agents: null,
  max_lifetime_seconds: null,
  idle_shutdown_seconds: null,
  network_reach: null,
  environment_reach: null,
  disk_class: null,
});

/** A typed number as the wire's integer; a blank is `null`, anything else is sent as typed for the server to judge. */
function typedNumber(text: string, unit: number): number | null {
  if (text.trim() === '') return null;
  return Math.round(Number(text) * unit);
}

/** A typed name trimmed; a blank is `null`, anything else is sent as typed for the server to judge. */
function typedName(text: string): string | null {
  const name = text.trim();
  return name === '' ? null : name;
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
    environment_reach: draft.environment_reach === '' ? null : draft.environment_reach,
    disk_class: typedName(draft.disk_class),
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

/** The members a refused save's text names, none where it names none. */
export function membersNamedBy(text: string): readonly LimitMember[] {
  return LIMIT_MEMBERS.filter((member) => text.includes(member));
}

/** "Internet" and "Platform tools only", the network reach's two words. */
export const NETWORK_LABEL: Record<NetworkReach, string> = {
  open: 'Internet',
  'tools-only': 'Platform tools only',
};

/** "Packages and images" and "Base image only", the environment reach's two words. */
export const ENVIRONMENT_LABEL: Record<EnvironmentReach, string> = {
  custom: 'Packages and images',
  base: 'Base image only',
};

function durationText(seconds: number): string {
  const { days, hours } = durationDraft(seconds);
  const parts = [
    days === '0' ? '' : `${days} ${days === '1' ? 'day' : 'days'}`,
    hours === '0' ? '' : `${hours} ${hours === '1' ? 'hour' : 'hours'}`,
  ].filter((part) => part !== '');
  return parts.length === 0 ? '0 hours' : parts.join(' ');
}

/** Each row's placeholder: "Default: <value>", the deployment default the read answers. */
export function defaultPlaceholders(limits: PersonLimits): Record<LimitMember, string> {
  const { defaults } = limits;
  return {
    max_open_sessions: `Default: ${String(defaults.max_open_sessions)}`,
    max_agents: `Default: ${String(defaults.max_agents)}`,
    max_lifetime_seconds: `Default: ${durationText(defaults.max_lifetime_seconds)}`,
    idle_shutdown_seconds: `Default: ${String(defaults.idle_shutdown_seconds / SECONDS_PER_MINUTE)} min`,
    network_reach: `Default: ${NETWORK_LABEL[defaults.network_reach]}`,
    environment_reach: `Default: ${ENVIRONMENT_LABEL[defaults.environment_reach]}`,
    disk_class: `Default: ${defaults.disk_class ?? "the provider's own"}`,
  };
}
