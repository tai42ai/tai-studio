/** The kinds of place: their names and order on the screen, and what a person is told of each. */
import type { ConversionPlace } from '@tai42/api-client';

export const ROUTE_KIND = 'routes';
export const AGENT_KIND = 'agents';
export const PRESET_KIND = 'presets';

/** The kinds in the order the table lists them. */
const KINDS = [
  { kind: ROUTE_KIND, label: 'Route' },
  { kind: AGENT_KIND, label: 'Agent template' },
  { kind: PRESET_KIND, label: 'Preset' },
] as const;

/** When a preset's conversions reach its tool. */
export const PRESET_RESULT =
  "Its tool gets the result only if the preset's Input map passes it on.";

const ON_AN_AGENT =
  "What you set here counts for files that come through this route. The agent's own conversions do not, so a format not set here reaches the agent as it is.";

/** What becomes of a route's converted files, by what the route hands them to. */
const ROUTE_SENTENCES: ReadonlyMap<string | null, string> = new Map([
  ['tool', "The tool gets the result only if the route's Start expression passes it on."],
  ['model', "The model gets the result only if the route's Start expression passes it on."],
  ['agent', ON_AN_AGENT],
  ['session', ON_AN_AGENT],
]);

/** A kind as a person reads it; one that has no name here is shown by its key. */
export function kindLabel(kind: string): string {
  return KINDS.find((each) => each.kind === kind)?.label ?? kind;
}

/** What to know before the lines of `place` are set. */
export function placeSentence({ kind, target }: ConversionPlace): string | undefined {
  switch (kind) {
    case ROUTE_KIND:
      return ROUTE_SENTENCES.get(target);
    case AGENT_KIND:
      return 'Saving makes a new version. Sessions already open keep the old one.';
    case PRESET_KIND:
      return `${PRESET_RESULT} Saving makes a new version.`;
    default:
      return undefined;
  }
}

/** By kind in the table's order, one that has no name here last, then by name. */
export function sortedPlaces(places: readonly ConversionPlace[]): ConversionPlace[] {
  const rank = (place: ConversionPlace): number => {
    const at = KINDS.findIndex(({ kind }) => kind === place.kind);
    return at === -1 ? KINDS.length : at;
  };
  return [...places].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
