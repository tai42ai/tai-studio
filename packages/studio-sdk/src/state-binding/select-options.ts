/** The options of the editor's selects over a stored value. */
import type { SelectOption } from '../components/select';
import type { ResolvedTemplateJq } from './catalog';

/**
 * `options`, with a stored `value` that is none of them first, as its own option marked
 * `(not listed)`. An empty value is no choice yet and adds none.
 */
export function withStoredOption(
  options: readonly SelectOption[],
  value: string,
  label: string,
): readonly SelectOption[] {
  if (value === '' || options.some((option) => option.value === value)) return options;
  return [{ value, label: `${label} (not listed)` }, ...options];
}

function programLabel(entry: ResolvedTemplateJq): string {
  return entry.description !== undefined && entry.description !== ''
    ? `${entry.ref} — ${entry.description}`
    : entry.ref;
}

/** The template jq a program select offers, over the `stored` name (`null` while none is). */
export function programOptions(
  programs: readonly ResolvedTemplateJq[],
  stored: string | null,
): readonly SelectOption[] {
  const options = programs.map((entry) => ({ value: entry.ref, label: programLabel(entry) }));
  return withStoredOption(options, stored ?? '', stored ?? '');
}
