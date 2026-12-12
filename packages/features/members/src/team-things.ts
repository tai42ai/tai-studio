/**
 * The "Team things…" dialog's words and acts: the line under its title, its empty
 * text, which acts a row offers against the caller, and each confirm's line.
 */
import type { TeamThing } from '@tai42/api-client';

/** One act on a row of the view. */
export type TeamThingAct = 'transfer' | 'disable' | 'enable';

/** Whom the dialog is about, as its title and lines name them. */
export interface TeamThingsSubject {
  /** The person's email, or a principal's display name. */
  readonly name: string;
  /** Every principal the view names as an owner. */
  readonly owners: readonly string[];
  /** The caller's own principal is among `owners`. */
  readonly isOwn: boolean;
}

export function teamThingsLine({ name, isOwn }: TeamThingsSubject): string {
  return isOwn
    ? `Private things and disabled things of ${name}. Things of the account you are signed in as appear only where disabled; a shared thing that is enabled is not listed.`
    : `Private things and disabled things of ${name}. A shared thing that is enabled is not listed.`;
}

export const teamThingsEmpty = (name: string): string =>
  `${name} has no private or disabled things.`;

/**
 * A row's acts: the caller's own record offers "Enable" alone (the view lists it only
 * while disabled); another principal's offers "Transfer…" and the one of "Disable" and
 * "Enable" its state allows.
 */
export function rowActs(row: TeamThing, ownedByCaller: boolean): readonly TeamThingAct[] {
  if (ownedByCaller) return row.enabled ? [] : ['enable'];
  return ['transfer', row.enabled ? 'disable' : 'enable'];
}

/** The kinds that fire later as a key of their owner's. */
const FIRE_LATER_KINDS: ReadonlySet<string> = new Set(['schedules', 'hooks', 'trigger-links']);

/** The conversation routes' registered kind. */
const ROUTE_KIND = 'routes';

export function transferLine(kind: string): string {
  if (kind === ROUTE_KIND) {
    return "The route keeps its sharing and its key; it delivers again when its new owner sets a key of their own and, where it names a session or another person's connection, one they may use. Its owner is told.";
  }
  return FIRE_LATER_KINDS.has(kind)
    ? 'The thing keeps its sharing and its key; it fires again when its new owner sets a key of their own. Its owner is told.'
    : 'The thing keeps its sharing. Its owner is told.';
}

export const disableLine = (name: string): string =>
  `${name} can no longer be used, run or fired. Its owner keeps reading it.`;

export const enableLine = (name: string): string => `${name} can be used, run and fired again.`;
