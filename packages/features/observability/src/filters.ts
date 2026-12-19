/**
 * The observability filter set lives in the URL search params — the single
 * source of truth is the SDK route contract, so the filter type is DERIVED from
 * `PageProps<'observability'>['search']` rather than re-declared. These helpers
 * project that search state onto the two typed api-client query shapes
 * (`MetricsQuery` for the dashboard, `RunsQuery` for the runs index) and merge
 * partial edits back into a full search object for `navigate`.
 */
import type { MetricsQuery, RunsQuery } from '@tai42/api-client';
import type { DateRangeValue, PageProps } from '@tai42/studio-sdk';

/** The full observability route search state (tab + drill-in trace + filters). */
export type ObservabilitySearch = PageProps<'observability'>['search'];

export type TabId = 'dashboard' | 'runs';

/** A run outcome the runs index filters on. */
export type RunOutcome = NonNullable<ObservabilitySearch['outcome']>;

/** Time-series bucket size. Not a URL filter — a dashboard-local view control. */
export type Granularity = 'hour' | 'day' | 'week';

/** A relative range token: a count of hours, days or weeks back from now. */
const RELATIVE_TOKEN = /^(\d+)([hdw])$/;

/** The relative token the picker shows when no window is set (the metrics backend's default). */
const DEFAULT_RELATIVE_TOKEN = '30d';

export function activeTab(search: ObservabilitySearch): TabId {
  return search.tab ?? 'dashboard';
}

/** The dashboard metrics window. `granularity` is a dashboard-local view choice. */
export function metricsParams(
  search: ObservabilitySearch,
  granularity: Granularity | undefined,
): MetricsQuery {
  return { from: search.from, to: search.to, granularity };
}

/**
 * The runs-table filter set as the URL holds it: the window as written (a relative
 * token or an instant) and the index's filters. An absent `from` is the window the
 * picker shows for it.
 */
export interface RunsFilter {
  readonly from: string;
  readonly to?: string;
  readonly principal?: string;
  readonly preset?: string;
  readonly session?: string;
  readonly outcome?: RunOutcome;
}

/** A filter's text, an empty one being no filter. */
export function filterText(value: string | undefined): string | undefined {
  return value === '' ? undefined : value;
}

export function runsFilter(search: ObservabilitySearch): RunsFilter {
  return {
    from: filterText(search.from) ?? DEFAULT_RELATIVE_TOKEN,
    to: filterText(search.to),
    principal: filterText(search.principal),
    preset: filterText(search.preset),
    session: filterText(search.session),
    outcome: search.outcome,
  };
}

/**
 * The runs-index query of a filter at `now`. The index reads instants only, so a
 * relative token resolves against `now`, and one that reaches back past year 1 raises;
 * an instant (or a malformed hand-edited value, which the server refuses loudly) passes
 * through. An open upper end stays open.
 */
export function runsQuery(filter: RunsFilter, now: Date): RunsQuery {
  return {
    from: windowInstant(filter.from, now),
    to: filter.to === undefined ? undefined : windowInstant(filter.to, now),
    principal: filter.principal,
    preset: filter.preset,
    session: filter.session,
    outcome: filter.outcome,
  };
}

/** The length of each relative token's unit. */
const UNIT_MS = { h: 3_600_000, d: 86_400_000, w: 604_800_000 } as const;

function windowInstant(value: string, now: Date): string {
  const match = RELATIVE_TOKEN.exec(value);
  if (match === null) return value;
  const count = Number(match[1]);
  const unit = match[2] as keyof typeof UNIT_MS;
  const instant = new Date(now.getTime() - count * UNIT_MS[unit]);
  // Past the range of `Date` the year is `NaN`, which is no year from 1 on either.
  if (!(instant.getUTCFullYear() >= 1)) {
    throw new Error(`The time range "${value}" starts before year 1.`);
  }
  return instant.toISOString();
}

/** Merge a partial edit into the current search, dropping keys set to `undefined`. */
export function mergeSearch(
  current: ObservabilitySearch,
  patch: Partial<ObservabilitySearch>,
): ObservabilitySearch {
  const merged: Record<string, unknown> = { ...current, ...patch };
  const next: Record<string, unknown> = {};
  for (const key of Object.keys(merged)) {
    if (merged[key] !== undefined) next[key] = merged[key];
  }
  return next;
}

// -- date range ⇄ search window ----------------------------------------------

/** Whether a string parses to a real instant (the picker renders it via Intl). */
function isValidInstant(value: string): boolean {
  return !Number.isNaN(new Date(value).getTime());
}

/**
 * Project the URL window (`from`/`to`) onto the picker's value. An absent `from`
 * mirrors the backend's own `30d` default as a relative preset; a `from` that is a
 * relative token stays relative; a valid ISO `from` is an absolute window. An
 * absolute `from` with no (or a relative) `to` is shown against `now`, which the
 * picker needs as a concrete second end.
 *
 * A `from` that is NEITHER a relative token NOR a parseable instant can only come
 * from a hand-edited URL; the picker cannot represent it and would throw formatting
 * it, so the control falls back to the default window. The raw value is untouched
 * in the search itself and still reaches the backend, which rejects it loudly.
 */
export function searchToRange(
  search: ObservabilitySearch,
  now: () => Date = () => new Date(),
): DateRangeValue {
  const from = search.from;
  if (from === undefined || from === '') {
    return { kind: 'relative', token: DEFAULT_RELATIVE_TOKEN };
  }
  if (RELATIVE_TOKEN.test(from)) {
    return { kind: 'relative', token: from };
  }
  if (!isValidInstant(from)) {
    return { kind: 'relative', token: DEFAULT_RELATIVE_TOKEN };
  }
  const to = search.to;
  const absoluteTo =
    to !== undefined && to !== '' && !RELATIVE_TOKEN.test(to) && isValidInstant(to)
      ? to
      : now().toISOString();
  return { kind: 'absolute', from, to: absoluteTo };
}

/**
 * Project a picker value back onto a search patch. A relative window carries its
 * token in `from` and drops `to` (an absent `to` is an open upper end); an absolute
 * window sets both instants.
 */
export function rangeToPatch(value: DateRangeValue): Partial<ObservabilitySearch> {
  if (value.kind === 'relative') {
    return { from: value.token, to: undefined };
  }
  return { from: value.from, to: value.to };
}
