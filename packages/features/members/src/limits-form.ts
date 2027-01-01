/**
 * The "Limits…" dialog's form: the per-person settings as the dialog edits them,
 * their drafts read from a person's override, the write that sends only what the
 * administrator changed, and which rows a refused save's text sits under.
 */
import type {
  EnvironmentReach,
  NetworkReach,
  PersonLimits,
  PersonLimitsOverride,
} from '@tai42/api-client';

export type LimitMember = keyof PersonLimitsOverride;

/** The settings, in the dialog's row order. */
export const LIMIT_MEMBERS: readonly LimitMember[] = [
  'max_open_sessions',
  'max_agents',
  'max_publications',
  'max_apps',
  'max_publication_version_bytes',
  'publish_not_live',
  'max_lifetime_seconds',
  'network_reach',
  'environment_reach',
  'share_with_everyone',
];

/** The "Longest session" field's two parts. */
export interface DurationDraft {
  readonly days: string;
  readonly hours: string;
}

/** What the dialog's controls hold: a blank text, an empty reach or a `null` switch is the deployment default. */
export interface LimitsDraft {
  readonly max_open_sessions: string;
  readonly max_agents: string;
  readonly max_publications: string;
  readonly max_apps: string;
  /** In MiB. */
  readonly max_publication_version_bytes: string;
  readonly publish_not_live: boolean | null;
  readonly max_lifetime_seconds: DurationDraft;
  readonly network_reach: NetworkReach | '';
  readonly environment_reach: EnvironmentReach | '';
  readonly share_with_everyone: boolean | null;
}

const SECONDS_PER_HOUR = 3600;
const HOURS_PER_DAY = 24;
const BYTES_PER_MIB = 1048576;

/** Whole days and the hours left over; a lifetime of no whole hours keeps its seconds as fractional hours. */
function durationDraft(seconds: number | null): DurationDraft {
  if (seconds === null) return { days: '', hours: '' };
  const hours = seconds / SECONDS_PER_HOUR;
  const days = Math.floor(hours / HOURS_PER_DAY);
  return { days: String(days), hours: String(hours - days * HOURS_PER_DAY) };
}

const countDraft = (value: number | null): string => (value === null ? '' : String(value));

const mibText = (bytes: number): string => String(bytes / BYTES_PER_MIB);

const mibDraft = (bytes: number | null): string => (bytes === null ? '' : mibText(bytes));

export function draftOf(override: PersonLimitsOverride): LimitsDraft {
  return {
    max_open_sessions: countDraft(override.max_open_sessions),
    max_agents: countDraft(override.max_agents),
    max_publications: countDraft(override.max_publications),
    max_apps: countDraft(override.max_apps),
    max_publication_version_bytes: mibDraft(override.max_publication_version_bytes),
    publish_not_live: override.publish_not_live,
    max_lifetime_seconds: durationDraft(override.max_lifetime_seconds),
    network_reach: override.network_reach ?? '',
    environment_reach: override.environment_reach ?? '',
    share_with_everyone: override.share_with_everyone,
  };
}

/** The dialog's blank draft of a member: what "Use default" leaves. */
export const DEFAULT_DRAFT: LimitsDraft = draftOf({
  max_open_sessions: null,
  max_agents: null,
  max_publications: null,
  max_apps: null,
  max_publication_version_bytes: null,
  publish_not_live: null,
  max_lifetime_seconds: null,
  network_reach: null,
  environment_reach: null,
  share_with_everyone: null,
});

/** A typed number as the wire's integer; a blank is `null`, anything else is sent as typed for the server to judge. */
function typedNumber(text: string): number | null {
  if (text.trim() === '') return null;
  return Math.round(Number(text));
}

/** Typed MiB as the wire's whole bytes. */
function mibBytes(text: string): number | null {
  if (text.trim() === '') return null;
  return Math.round(Number(text) * BYTES_PER_MIB);
}

function lifetimeSeconds({ days, hours }: DurationDraft): number | null {
  if (days.trim() === '' && hours.trim() === '') return null;
  const total =
    Number(days.trim() === '' ? 0 : days) * HOURS_PER_DAY + Number(hours.trim() === '' ? 0 : hours);
  return Math.round(total * SECONDS_PER_HOUR);
}

function overrideOf(draft: LimitsDraft): PersonLimitsOverride {
  return {
    max_open_sessions: typedNumber(draft.max_open_sessions),
    max_agents: typedNumber(draft.max_agents),
    max_publications: typedNumber(draft.max_publications),
    max_apps: typedNumber(draft.max_apps),
    max_publication_version_bytes: mibBytes(draft.max_publication_version_bytes),
    publish_not_live: draft.publish_not_live,
    max_lifetime_seconds: lifetimeSeconds(draft.max_lifetime_seconds),
    network_reach: draft.network_reach === '' ? null : draft.network_reach,
    environment_reach: draft.environment_reach === '' ? null : draft.environment_reach,
    share_with_everyone: draft.share_with_everyone,
  };
}

/**
 * The save's body: the members the administrator edited, each set or `null` (back to the
 * default); an untouched member is absent and stays as stored.
 */
export function editedMembers(edits: Partial<LimitsDraft>): Partial<PersonLimitsOverride> {
  const next = overrideOf({ ...DEFAULT_DRAFT, ...edits });
  const patch: Partial<Record<LimitMember, unknown>> = {};
  for (const member of LIMIT_MEMBERS) {
    if (edits[member] !== undefined) patch[member] = next[member];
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

/** "<n> MiB", a version's size in the unit its field takes. */
export const versionSizeText = (bytes: number): string => `${mibText(bytes)} MiB`;

const switchText = (on: boolean): string => (on ? 'on' : 'off');

/** Each row's placeholder: "Default: <value>", the deployment default the read answers. */
export function defaultPlaceholders(limits: PersonLimits): Record<LimitMember, string> {
  const { defaults } = limits;
  return {
    max_open_sessions: `Default: ${String(defaults.max_open_sessions)}`,
    max_agents: `Default: ${String(defaults.max_agents)}`,
    max_publications: `Default: ${String(defaults.max_publications)}`,
    max_apps: `Default: ${String(defaults.max_apps)}`,
    max_publication_version_bytes: `Default: ${versionSizeText(defaults.max_publication_version_bytes)}`,
    publish_not_live: `Default: ${switchText(defaults.publish_not_live)}`,
    max_lifetime_seconds: `Default: ${durationText(defaults.max_lifetime_seconds)}`,
    network_reach: `Default: ${NETWORK_LABEL[defaults.network_reach]}`,
    environment_reach: `Default: ${ENVIRONMENT_LABEL[defaults.environment_reach]}`,
    share_with_everyone: `Default: ${switchText(defaults.share_with_everyone)}`,
  };
}
